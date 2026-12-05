import { one, query } from "./db";
import { loadPrompt } from "./prompts";
import { DEMO_MODE, MOCK_PEOPLE } from "./demo";

// Keiki allows few unprompted texts before a contact replies: at most this many background
// messages (match updates, closing, recap) in a row without hearing back.
export const MAX_UNANSWERED_UPDATES = 2;

/** Splits a rendered template into text bubbles (blank line = new bubble). */
export function bubbles(text: string) {
  return text.split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
}

const firstName = (name: string | null) => (name ?? "").trim().split(/\s+/)[0] || "there";

type Person = { id: string; name: string; headline: string; contact_name: string; contact: string; mock: boolean };

/** People this attendee was introduced to at the event (either direction). Falls back to samples in demo mode. */
export async function peopleMet(eventId: string, attendeeId: string): Promise<Person[]> {
  const real = await query<Person>(
    `SELECT id, name, headline, contact_name, contact, mock FROM (
       SELECT DISTINCT ON (other.id) other.id, COALESCE(other.name, 'Someone') AS name, COALESCE(other.headline, '') AS headline,
              COALESCE(other.name, '') AS contact_name, COALESCE(i.value, '') AS contact, false AS mock, m.score
       FROM matches m
       JOIN attendees other ON other.id = CASE WHEN m.attendee_id = $2 THEN m.matched_attendee_id ELSE m.attendee_id END
       LEFT JOIN attendee_identities i ON i.attendee_id = other.id
       WHERE m.event_id = $1 AND (m.attendee_id = $2 OR m.matched_attendee_id = $2)
         AND m.delivered_at IS NOT NULL AND m.score >= 0.3
       ORDER BY other.id, m.score DESC, i.created_at
     ) best ORDER BY score DESC LIMIT 3`,
    [eventId, attendeeId],
  );
  if (real.length > 0 || !DEMO_MODE) return real;
  return MOCK_PEOPLE.map((p) => ({ ...p, mock: true }));
}

export function renderClosing(eventName: string, name: string | null, cta: string | null) {
  return bubbles(
    cta
      ? loadPrompt("messages/closing.txt", { event_name: eventName, first_name: firstName(name), cta })
      : loadPrompt("messages/closing-no-cta.txt", { event_name: eventName, first_name: firstName(name) }),
  );
}

export function renderMorningAfter(eventName: string, people: Person[]) {
  if (people.length === 0) return [];
  const lines = people.map((p, i) => `${i + 1} ${p.name}${p.headline ? `, ${p.headline}` : ""}`);
  const options = people.map((_, i) => String(i + 1));
  if (people.length > 1) {
    lines.push(`${people.length + 1} ${people.length === 2 ? "Both" : "All of them"}`);
    options.push(String(people.length + 1));
  }
  const replyOptions = options.length > 1 ? `${options.slice(0, -1).join(", ")} or ${options.at(-1)}` : options[0];
  return bubbles(
    loadPrompt("messages/morning-after.txt", { event_name: eventName, people_list: lines.join("\n"), reply_options: replyOptions }),
  );
}

export function renderMatchUpdate(eventName: string, m: { name: string | null; headline: string | null; reason: string; icebreaker: string | null }) {
  return bubbles(
    loadPrompt("messages/match-update.txt", {
      event_name: eventName,
      name: m.name ?? "Someone",
      headline: m.headline ?? "",
      reason: m.reason,
      icebreaker: m.icebreaker ?? "",
    }),
  );
}

type EventRow = { id: string; name: string; post_event_cta: string | null; status: string; morning_ready: boolean };

async function eventByCode(code: string) {
  return one<EventRow>(
    `SELECT id, name, post_event_cta, event_status(event_date, ended_at) AS status,
            morning_after_ready(event_date, morning_after_at) AS morning_ready
     FROM events WHERE upper(join_code) = upper($1)`,
    [code.trim()],
  );
}

async function unansweredUpdates(attendeeId: string) {
  // Background sends since the attendee last spoke (any of their own turns: saves, matches, swaps,
  // or a check the agent ran because they just texted).
  const r = await one<{ n: number }>(
    `SELECT count(*)::int AS n FROM agent_activity
     WHERE attendee_id = $1 AND action = 'check_updates' AND (result->>'sent')::int > 0
       AND COALESCE(result->>'user_texted', 'false') <> 'true'
       AND created_at > COALESCE((SELECT max(created_at) FROM agent_activity
                                  WHERE attendee_id = $1 AND (action IN ('save_profile', 'find_matches', 'swap_contacts')
                                     OR (action = 'check_updates' AND result->>'user_texted' = 'true'))), 'epoch')`,
    [attendeeId],
  );
  return r?.n ?? 0;
}

export type Update = { messages: string[]; keep_checking: boolean; kind: string };

/**
 * What the agent's background check should send right now, as ready-to-send text bubbles.
 * Phases: during the event → new match intros; once ended → closing (thanks + CTA);
 * the morning after → recap with a contact-swap offer; then mutual swaps as they happen.
 */
export async function nextUpdate(
  eventCode: string,
  attendeeId: string,
  name: string | null,
  userTexted = false, // the attendee just messaged: not an unprompted send, so no cap
): Promise<Update | { error: string }> {
  const event = await eventByCode(eventCode);
  if (!event) return { error: "event_not_found" };
  const ea = await one<{ closing_sent_at: string | null; recap_sent_at: string | null }>(
    "SELECT closing_sent_at, recap_sent_at FROM event_attendees WHERE event_id = $1 AND attendee_id = $2",
    [event.id, attendeeId],
  );
  if (!ea) return { error: "not_joined" };

  if (!userTexted && (await unansweredUpdates(attendeeId)) >= MAX_UNANSWERED_UPDATES) {
    return { messages: [], keep_checking: true, kind: "waiting_for_reply" };
  }

  if (event.status !== "ended") {
    const matches = await query<{ name: string | null; headline: string | null; reason: string; icebreaker: string | null }>(
      `UPDATE matches m SET delivered_at = now() FROM attendees a
       WHERE m.id = (SELECT id FROM matches WHERE event_id = $1 AND attendee_id = $2 AND delivered_at IS NULL
                     ORDER BY score DESC LIMIT 1)
         AND a.id = m.matched_attendee_id
       RETURNING a.name, a.headline, m.reason, m.icebreaker`,
      [event.id, attendeeId],
    );
    return { messages: matches.length ? renderMatchUpdate(event.name, matches[0]) : [], keep_checking: true, kind: matches.length ? "match" : "nothing" };
  }

  if (!ea.closing_sent_at) {
    await query("UPDATE event_attendees SET closing_sent_at = now() WHERE event_id = $1 AND attendee_id = $2", [event.id, attendeeId]);
    return { messages: renderClosing(event.name, name, event.post_event_cta), keep_checking: true, kind: "closing" };
  }

  if (!ea.recap_sent_at) {
    if (!event.morning_ready) return { messages: [], keep_checking: true, kind: "nothing" };
    const people = await peopleMet(event.id, attendeeId);
    await query("UPDATE event_attendees SET recap_sent_at = now() WHERE event_id = $1 AND attendee_id = $2", [event.id, attendeeId]);
    return { messages: renderMorningAfter(event.name, people), keep_checking: people.length > 0, kind: "recap" };
  }

  // Swaps that became mutual since we last told this attendee.
  const mutual = await query<{ name: string; contact: string }>(
    `UPDATE contact_swaps s SET notified_at = now()
     FROM attendees t, attendee_identities i
     WHERE s.event_id = $1 AND s.requester_id = $2 AND s.notified_at IS NULL
       AND EXISTS (SELECT 1 FROM contact_swaps r WHERE r.event_id = s.event_id AND r.requester_id = s.target_id AND r.target_id = s.requester_id)
       AND t.id = s.target_id AND i.attendee_id = t.id
     RETURNING COALESCE(t.name, 'They') AS name, i.value AS contact`,
    [event.id, attendeeId],
  );
  const pending = await one<{ n: number }>(
    "SELECT count(*)::int AS n FROM contact_swaps WHERE event_id = $1 AND requester_id = $2 AND notified_at IS NULL",
    [event.id, attendeeId],
  );
  return {
    messages: mutual.flatMap((m) => bubbles(loadPrompt("messages/swap-mutual.txt", { name: m.name, contact_name: m.name, contact: m.contact }))),
    keep_checking: (pending?.n ?? 0) > 0,
    kind: mutual.length ? "swap" : "nothing",
  };
}

/** The attendee said who they want to swap contacts with (names from the recap). */
export async function swapContacts(eventCode: string, attendeeId: string, names: string[]) {
  const event = await eventByCode(eventCode);
  if (!event) return { error: "event_not_found" };
  const people = await peopleMet(event.id, attendeeId);
  const wanted = names.map((n) => n.trim().toLowerCase()).filter(Boolean);
  // Accept list numbers from the recap ("1", "2", and the last number = everyone) as well as names.
  const all = wanted.some((n) => ["all", "both", "everyone", "all of them"].includes(n) || (people.length > 1 && n === String(people.length + 1)));
  const picked = people.filter(
    (p, i) => all || wanted.some((n) => n === String(i + 1) || p.name.toLowerCase().startsWith(n) || n.startsWith(p.name.toLowerCase())),
  );

  const messages: string[] = [];
  for (const p of picked) {
    if (p.mock) {
      // Demo: sample people always say yes.
      messages.push(...bubbles(loadPrompt("messages/swap-mutual.txt", { name: p.name, contact_name: p.contact_name, contact: p.contact })));
      continue;
    }
    await query(
      `INSERT INTO contact_swaps (event_id, requester_id, target_id) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
      [event.id, attendeeId, p.id],
    );
    const theyAsked = await one("SELECT 1 FROM contact_swaps WHERE event_id = $1 AND requester_id = $2 AND target_id = $3", [
      event.id,
      p.id,
      attendeeId,
    ]);
    if (theyAsked) {
      await query("UPDATE contact_swaps SET notified_at = now() WHERE event_id = $1 AND requester_id = $2 AND target_id = $3", [
        event.id,
        attendeeId,
        p.id,
      ]);
      messages.push(...bubbles(loadPrompt("messages/swap-mutual.txt", { name: p.name, contact_name: p.contact_name || p.name, contact: p.contact })));
    } else {
      messages.push(...bubbles(loadPrompt("messages/swap-pending.txt", { name: p.name })));
    }
  }
  return { messages, matched: picked.map((p) => p.name), not_found: picked.length === 0 ? names : [] };
}
