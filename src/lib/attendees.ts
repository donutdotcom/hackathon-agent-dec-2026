import { pool, one, query } from "./db";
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
  cta_response?: string; // answer to the organizer's post-event question (needs event_code)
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

export type EventInfo = {
  id: string;
  name: string;
  code: string;
  date: string;
  venue: string;
  company_goal: string | null;
  organizer: string;
  status: "upcoming" | "today" | "ended";
  post_event_cta: string | null;
  cta_response: string | null; // this attendee's answer, if any
};

// What the agent sees about an event (with this attendee's CTA answer). Expects $1 = attendee id.
const EVENT_FOR_ATTENDEE_SQL = `
  SELECT e.id, e.name, e.join_code AS code, e.event_date::text AS date, e.venue, e.company_goal,
         o.company_name AS organizer,
         CASE WHEN e.event_date > current_date THEN 'upcoming'
              WHEN e.event_date = current_date THEN 'today' ELSE 'ended' END AS status,
         e.post_event_cta, ea.cta_response
  FROM event_attendees ea
  JOIN events e ON e.id = ea.event_id
  JOIN organizers o ON o.id = e.organizer_id
  WHERE ea.attendee_id = $1`;

const ATTENDEE_FIELDS = "id, name, headline, bio, interests, looking_for, profile";

export async function findAttendeeByIdentity(raw: string) {
  const { kind, value } = parseIdentity(raw);
  return one<Attendee>(
    `SELECT ${ATTENDEE_FIELDS.split(", ").map((f) => `a.${f}`).join(", ")}
     FROM attendees a JOIN attendee_identities i ON i.attendee_id = a.id
     WHERE i.kind = $1 AND i.value = $2`,
    [kind, value],
  );
}

/** Events an attendee has joined, newest first. */
export async function eventsForAttendee(attendeeId: string) {
  return query<EventInfo>(`${EVENT_FOR_ATTENDEE_SQL} ORDER BY e.event_date DESC`, [attendeeId]);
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

    let eventId: string | null = null;
    if (input.event_code) {
      const ev = await c.query<{ id: string }>("SELECT id FROM events WHERE upper(join_code) = upper($1)", [
        input.event_code.trim(),
      ]);
      eventId = ev.rows[0]?.id ?? null;
      if (eventId) {
        await c.query(
          `INSERT INTO event_attendees (event_id, attendee_id, goals) VALUES ($1, $2, $3)
           ON CONFLICT (event_id, attendee_id) DO UPDATE SET goals = COALESCE(EXCLUDED.goals, event_attendees.goals)`,
          [eventId, attendeeId, input.goals ?? null],
        );
        if (input.cta_response) {
          await c.query(
            "UPDATE event_attendees SET cta_response = $3, cta_responded_at = now() WHERE event_id = $1 AND attendee_id = $2",
            [eventId, attendeeId, input.cta_response],
          );
        }
      }
    }
    await c.query("COMMIT");
    const attendee = await one<Attendee>(`SELECT ${ATTENDEE_FIELDS} FROM attendees WHERE id = $1`, [attendeeId]);
    const event = eventId
      ? await one<EventInfo>(`${EVENT_FOR_ATTENDEE_SQL} AND e.id = $2`, [attendeeId, eventId])
      : null;
    return { attendee, event, eventCodeNotFound: Boolean(input.event_code && !event) };
  } catch (e) {
    await c.query("ROLLBACK");
    throw e;
  } finally {
    c.release();
  }
}
