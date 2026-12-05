import { after } from "next/server";
import { z } from "zod";
import { one } from "@/lib/db";
import { findAttendeeByIdentity } from "@/lib/attendees";
import { findMatches, findWhoBenefits } from "@/lib/matching";
import { logActivity } from "@/lib/activity";
import { keikiAuthorized, unauthorized } from "@/lib/keiki-auth";

const Body = z.object({ identity: z.string(), event_code: z.string(), limit: z.number().int().min(1).max(10).optional() });

// POST /api/keiki/matches — Claude picks the best people in the room for this attendee.
export async function POST(req: Request) {
  if (!keikiAuthorized(req)) return unauthorized();
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: parsed.error.flatten() }, { status: 400 });

  const attendee = await findAttendeeByIdentity(parsed.data.identity);
  if (!attendee) return Response.json({ error: "attendee_not_found" }, { status: 404 });
  const event = await one<{ id: string }>("SELECT id FROM events WHERE upper(join_code) = upper($1)", [
    parsed.data.event_code.trim(),
  ]);
  if (!event) return Response.json({ error: "event_not_found" }, { status: 404 });

  const log = { action: "find_matches" as const, identity: parsed.data.identity, attendeeId: attendee.id, eventId: event.id, input: parsed.data };
  try {
    const matches = await findMatches(event.id, attendee.id, parsed.data.limit);
    await logActivity({ ...log, result: { matches: matches.map((m) => ({ id: m.attendee_id, score: m.score })) } });
    // After replying: queue this person as a match for anyone already here who'd want to meet them.
    after(() => findWhoBenefits(event.id, attendee.id).catch((e) => console.error("findWhoBenefits failed", e)));
    return Response.json({ matches });
  } catch (e) {
    await logActivity({ ...log, result: { error: (e as Error).message } });
    return Response.json({ error: (e as Error).message }, { status: 422 });
  }
}
