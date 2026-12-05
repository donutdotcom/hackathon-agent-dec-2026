import { query } from "./db";

// Server → Keiki: a "notice" starts an agent turn in an existing conversation (it's how we push).
// The text is written for the agent, not sent as is. Docs: onkeiki.com/blog/human-in-the-loop-imessage-agent.md
const KEIKI_BASE = "https://onkeiki.com";

export async function sendNotice(identity: string, text: string) {
  const key = process.env.KEIKI_API_KEY;
  const agentId = process.env.KEIKI_AGENT_ID;
  if (!key || !agentId) return { ok: false, error: "KEIKI_API_KEY or KEIKI_AGENT_ID not set" };
  const res = await fetch(`${KEIKI_BASE}/api/v1/developer/agents/${agentId}/notice`, {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({ text, phone: identity }),
  });
  const body = await res.text();
  return { ok: res.ok, status: res.status, body: body.slice(0, 300) };
}

/** The notice that makes the agent fetch and send whatever EventBoost has queued for this person. */
export function deliverUpdatesNotice(eventCode: string, why: string) {
  return (
    `EventBoost update (${why}). Call check_updates with event_code ${eventCode}. ` +
    `Send each message it returns as its own text, exactly as written, and nothing else. ` +
    `If it returns no messages, send nothing at all.`
  );
}

/** Push to every attendee of an event who can be texted. Returns per-attendee results (logged, never thrown). */
export async function noticeEventAttendees(eventId: string, eventCode: string, why: string) {
  const rows = await query<{ identity: string }>(
    `SELECT DISTINCT ON (ea.attendee_id) i.kind || ':' || i.value AS identity
     FROM event_attendees ea JOIN attendee_identities i ON i.attendee_id = ea.attendee_id
     WHERE ea.event_id = $1 AND i.kind = 'phone'
     ORDER BY ea.attendee_id, i.created_at`,
    [eventId],
  );
  const results = [];
  for (const r of rows) {
    const phone = r.identity.replace(/^phone:/, "");
    try {
      results.push({ phone, ...(await sendNotice(phone, deliverUpdatesNotice(eventCode, why))) });
    } catch (e) {
      results.push({ phone, ok: false, error: (e as Error).message });
    }
  }
  console.log(`[keiki notices] ${why} for ${eventCode}:`, results.map((r) => `${r.phone}=${r.ok ? "ok" : "fail"}`).join(", "));
  return results;
}
