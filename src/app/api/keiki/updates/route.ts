import { z } from "zod";
import { findAttendeeByIdentity } from "@/lib/attendees";
import { logActivity } from "@/lib/activity";
import { nextUpdate } from "@/lib/post-event";
import { keikiAuthorized, unauthorized } from "@/lib/keiki-auth";

// user_texted: true when the agent checks because the attendee just sent a message (not the background loop).
const Body = z.object({ identity: z.string(), event_code: z.string(), user_texted: z.boolean().optional() });

// POST /api/keiki/updates — the agent's background check (a Keiki loop) asks what to send now.
// Returns ready-to-send text bubbles; an empty list means send nothing.
export async function POST(req: Request) {
  if (!keikiAuthorized(req)) return unauthorized();
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: parsed.error.flatten() }, { status: 400 });
  const attendee = await findAttendeeByIdentity(parsed.data.identity);
  if (!attendee) return Response.json({ error: "attendee_not_found" }, { status: 404 });

  const userTexted = parsed.data.user_texted === true;
  const update = await nextUpdate(parsed.data.event_code, attendee.id, attendee.name, userTexted);
  if ("error" in update) return Response.json(update, { status: 404 });
  await logActivity({
    action: "check_updates",
    identity: parsed.data.identity,
    attendeeId: attendee.id,
    input: parsed.data,
    result: { sent: update.messages.length, kind: update.kind, user_texted: userTexted },
  });
  return Response.json({
    ...update,
    instructions: update.messages.length
      ? "Send each message in messages as its own text, exactly as written. Add nothing."
      : update.keep_checking
        ? "Send nothing this time."
        : "Send nothing, and stop this background check (delete the loop).",
  });
}
