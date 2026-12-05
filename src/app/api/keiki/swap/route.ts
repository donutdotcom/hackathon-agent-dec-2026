import { z } from "zod";
import { findAttendeeByIdentity } from "@/lib/attendees";
import { logActivity } from "@/lib/activity";
import { swapContacts } from "@/lib/post-event";
import { keikiAuthorized, unauthorized } from "@/lib/keiki-auth";

const Body = z.object({ identity: z.string(), event_code: z.string(), people: z.array(z.string()).min(1) });

// POST /api/keiki/swap — the attendee picked who to swap contacts with after the morning-after recap.
export async function POST(req: Request) {
  if (!keikiAuthorized(req)) return unauthorized();
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: parsed.error.flatten() }, { status: 400 });
  const attendee = await findAttendeeByIdentity(parsed.data.identity);
  if (!attendee) return Response.json({ error: "attendee_not_found" }, { status: 404 });

  const result = await swapContacts(parsed.data.event_code, attendee.id, parsed.data.people);
  await logActivity({ action: "swap_contacts", identity: parsed.data.identity, attendeeId: attendee.id, input: parsed.data, result });
  if ("error" in result) return Response.json(result, { status: 404 });
  return Response.json({
    ...result,
    instructions: result.messages.length
      ? "Send each message in messages as its own text, exactly as written."
      : "Nobody matched those names. Ask them which person they meant, using the numbered list you sent.",
  });
}
