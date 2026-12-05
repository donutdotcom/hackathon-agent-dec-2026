import { pool, one } from "./db";
import { parseIdentity } from "./identity";

export type AttendeeInput = {
  identity: string; // phone / email / tg:123, as Keiki reports it
  event_code?: string;
  name?: string;
  headline?: string;
  bio?: string;
  interests?: string[];
  looking_for?: string;
  goals?: string; // goals for this event
  extra?: Record<string, unknown>;
};

export type Attendee = {
  id: string;
  name: string | null;
  headline: string | null;
  bio: string | null;
  interests: string[];
  looking_for: string | null;
  profile: Record<string, unknown>;
};

export async function findAttendeeByIdentity(raw: string) {
  const { kind, value } = parseIdentity(raw);
  return one<Attendee>(
    `SELECT a.* FROM attendees a JOIN attendee_identities i ON i.attendee_id = a.id
     WHERE i.kind = $1 AND i.value = $2`,
    [kind, value],
  );
}

/** Create or update an attendee by identity; optionally join them to an event by its code. */
export async function upsertAttendee(input: AttendeeInput) {
  const { kind, value } = parseIdentity(input.identity);
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    const existing = await c.query<{ attendee_id: string }>(
      "SELECT attendee_id FROM attendee_identities WHERE kind = $1 AND value = $2",
      [kind, value],
    );
    let attendeeId = existing.rows[0]?.attendee_id;
    if (!attendeeId) {
      const created = await c.query<{ id: string }>("INSERT INTO attendees DEFAULT VALUES RETURNING id");
      attendeeId = created.rows[0].id;
      await c.query("INSERT INTO attendee_identities (attendee_id, kind, value) VALUES ($1, $2, $3)", [
        attendeeId,
        kind,
        value,
      ]);
    }
    // Only overwrite fields the agent actually sent.
    await c.query(
      `UPDATE attendees SET
         name        = COALESCE($2, name),
         headline    = COALESCE($3, headline),
         bio         = COALESCE($4, bio),
         interests   = COALESCE($5, interests),
         looking_for = COALESCE($6, looking_for),
         profile     = profile || $7::jsonb,
         updated_at  = now()
       WHERE id = $1`,
      [
        attendeeId,
        input.name ?? null,
        input.headline ?? null,
        input.bio ?? null,
        input.interests ?? null,
        input.looking_for ?? null,
        JSON.stringify(input.extra ?? {}),
      ],
    );

    let event: { id: string; name: string } | null = null;
    if (input.event_code) {
      const ev = await c.query<{ id: string; name: string }>(
        "SELECT id, name FROM events WHERE upper(join_code) = upper($1)",
        [input.event_code.trim()],
      );
      event = ev.rows[0] ?? null;
      if (event) {
        await c.query(
          `INSERT INTO event_attendees (event_id, attendee_id, goals) VALUES ($1, $2, $3)
           ON CONFLICT (event_id, attendee_id) DO UPDATE SET goals = COALESCE(EXCLUDED.goals, event_attendees.goals)`,
          [event.id, attendeeId, input.goals ?? null],
        );
      }
    }
    await c.query("COMMIT");
    return { attendeeId, event, eventCodeNotFound: Boolean(input.event_code && !event) };
  } catch (e) {
    await c.query("ROLLBACK");
    throw e;
  } finally {
    c.release();
  }
}
