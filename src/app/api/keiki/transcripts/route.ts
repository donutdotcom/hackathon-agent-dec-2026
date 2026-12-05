import { z } from "zod";
import { query } from "@/lib/db";
import { findAttendeeByIdentity } from "@/lib/attendees";
import { keikiAuthorized, unauthorized } from "@/lib/keiki-auth";

// Messages as Keiki's conversation API returns them (agents.get_conversations_by_phone).
const Body = z.object({
  identity: z.string().min(3),
  messages: z.array(
    z.object({
      id: z.union([z.string(), z.number()]).transform(String),
      direction: z.enum(["inbound", "outbound"]),
      content: z.string().nullable().transform((s) => s ?? ""),
      createdAt: z.string(),
    }),
  ),
});

// POST /api/keiki/transcripts — store a conversation's messages. Idempotent: known message ids are skipped.
export async function POST(req: Request) {
  if (!keikiAuthorized(req)) return unauthorized();
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: parsed.error.flatten() }, { status: 400 });
  const { identity, messages } = parsed.data;
  const attendee = await findAttendeeByIdentity(identity);

  let inserted = 0;
  for (const m of messages) {
    const rows = await query(
      `INSERT INTO conversation_messages (keiki_message_id, identity, attendee_id, direction, content, sent_at)
       VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (keiki_message_id) DO NOTHING RETURNING id`,
      [m.id, identity, attendee?.id ?? null, m.direction, m.content, m.createdAt],
    );
    inserted += rows.length;
  }
  return Response.json({ received: messages.length, inserted, attendeeFound: Boolean(attendee) });
}
