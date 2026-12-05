import { one } from "@/lib/db";
import { keikiAuthorized, unauthorized } from "@/lib/keiki-auth";

// GET /api/keiki/event?code=EV-XXXXXX — lets the agent confirm an event code and learn about it.
export async function GET(req: Request) {
  if (!keikiAuthorized(req)) return unauthorized();
  const code = new URL(req.url).searchParams.get("code") ?? "";
  const event = await one(
    `SELECT e.name, e.event_date::text AS date, e.venue, e.company_goal, e.post_event_cta, o.company_name AS organizer,
            CASE WHEN e.event_date > current_date THEN 'upcoming' WHEN e.event_date = current_date THEN 'today' ELSE 'ended' END AS status,
            (SELECT count(*)::int FROM event_attendees ea WHERE ea.event_id = e.id) AS attendee_count
     FROM events e JOIN organizers o ON o.id = e.organizer_id WHERE upper(e.join_code) = upper($1)`,
    [code.trim()],
  );
  if (!event) return Response.json({ error: "event_not_found" }, { status: 404 });
  return Response.json({ event });
}
