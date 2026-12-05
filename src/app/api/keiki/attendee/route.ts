import { z } from "zod";
import { upsertAttendee, findAttendeeByIdentity, eventsForAttendee } from "@/lib/attendees";
import { keikiAuthorized, unauthorized } from "@/lib/keiki-auth";

const Body = z.object({
  identity: z.string().min(3),
  event_code: z.string().optional(),
  name: z.string().optional(),
  headline: z.string().optional(),
  bio: z.string().optional(),
  interests: z.array(z.string()).optional(),
  looking_for: z.string().optional(),
  goals: z.string().optional(),
  cta_response: z.string().max(2000).optional(),
  extra: z.record(z.string(), z.unknown()).optional(),
});

// POST /api/keiki/attendee — save what the agent learned about an attendee (and join them to an event).
export async function POST(req: Request) {
  if (!keikiAuthorized(req)) return unauthorized();
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: parsed.error.flatten() }, { status: 400 });
  const result = await upsertAttendee(parsed.data);
  return Response.json(result);
}

// GET /api/keiki/attendee?identity=+1555... — what we already know about this person, and their events.
export async function GET(req: Request) {
  if (!keikiAuthorized(req)) return unauthorized();
  const identity = new URL(req.url).searchParams.get("identity") ?? "";
  const attendee = await findAttendeeByIdentity(identity);
  const events = attendee ? await eventsForAttendee(attendee.id) : [];
  return Response.json({ attendee, events });
}
