import { z } from "zod";
import { one, query } from "@/lib/db";
import { findAttendeeByIdentity } from "@/lib/attendees";
import { logActivity } from "@/lib/activity";
import { keikiAuthorized, unauthorized } from "@/lib/keiki-auth";

// Keiki allows few unprompted texts before a contact replies. We send at most this many
// match updates in a row without hearing back from the attendee.
const MAX_UNANSWERED_UPDATES = 2;

const Body = z.object({ identity: z.string(), event_code: z.string() });

// POST /api/keiki/new-matches — called by the agent's background check (a Keiki loop).
// Returns matches not yet delivered and marks them delivered. Empty means: send nothing.
export async function POST(req: Request) {
  if (!keikiAuthorized(req)) return unauthorized();
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: parsed.error.flatten() }, { status: 400 });

  const attendee = await findAttendeeByIdentity(parsed.data.identity);
  if (!attendee) return Response.json({ error: "attendee_not_found" }, { status: 404 });
  const event = await one<{ id: string; ended: boolean }>(
    "SELECT id, event_date < current_date AS ended FROM events WHERE upper(join_code) = upper($1)",
    [parsed.data.event_code.trim()],
  );
  if (!event) return Response.json({ error: "event_not_found" }, { status: 404 });
  const log = { action: "check_new_matches" as const, identity: parsed.data.identity, attendeeId: attendee.id, eventId: event.id, input: parsed.data };

  if (event.ended) {
    await logActivity({ ...log, result: { delivered: 0, reason: "event_ended" } });
    return Response.json({ new_matches: [], keep_checking: false, reason: "The event has ended. Stop checking." });
  }

  // Updates sent since the attendee last talked to the agent (their own turns call save/find).
  const unanswered = await one<{ n: number }>(
    `SELECT count(*)::int AS n FROM agent_activity
     WHERE attendee_id = $1 AND action = 'check_new_matches' AND (result->>'delivered')::int > 0
       AND created_at > COALESCE((SELECT max(created_at) FROM agent_activity
                                  WHERE attendee_id = $1 AND action IN ('save_profile', 'find_matches')), 'epoch')`,
    [attendee.id],
  );
  if ((unanswered?.n ?? 0) >= MAX_UNANSWERED_UPDATES) {
    await logActivity({ ...log, result: { delivered: 0, reason: "waiting_for_reply" } });
    return Response.json({ new_matches: [], keep_checking: true, reason: "Waiting for them to reply. Send nothing." });
  }

  const matches = await query<{ id: string; name: string | null; headline: string | null; reason: string; icebreaker: string | null; score: number }>(
    `UPDATE matches m SET delivered_at = now()
     FROM attendees a
     WHERE m.id IN (SELECT id FROM matches WHERE event_id = $1 AND attendee_id = $2 AND delivered_at IS NULL
                    ORDER BY score DESC LIMIT 3)
       AND a.id = m.matched_attendee_id
     RETURNING m.id, a.name, a.headline, m.reason, m.icebreaker, m.score`,
    [event.id, attendee.id],
  );
  await logActivity({ ...log, result: { delivered: matches.length, matches: matches.map((m) => m.id) } });
  return Response.json({
    new_matches: matches.map(({ id: _id, ...m }) => m),
    keep_checking: true,
    reason: matches.length ? "Introduce these people." : "Nothing new. Send nothing.",
  });
}
