import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { query, one } from "./db";
import { loadPrompt } from "./prompts";

const anthropic = new Anthropic(); // ANTHROPIC_API_KEY or an `ant auth login` profile
const MODEL = process.env.CLAUDE_MODEL || "claude-opus-5-5";
const MIN_SCORE = 0.3; // safety net; prompts/matchmaker.md also tells Claude to skip weak matches

const MatchSchema = z.object({
  matches: z.array(
    z.object({
      attendee_id: z.string(),
      score: z.number().describe("0-1, how valuable this connection is for the requester"),
      reason: z.string().describe("One or two sentences, addressed to the requester"),
      icebreaker: z.string().describe("A natural opening line the requester could use"),
    }),
  ),
});

type Row = {
  id: string;
  name: string | null;
  headline: string | null;
  bio: string | null;
  interests: string[];
  looking_for: string | null;
  goals: string | null;
  profile: Record<string, unknown>; // offers, intents, based_in, markets, challenge...
};

async function eventPeople(eventId: string) {
  return query<Row>(
    `SELECT a.id, a.name, a.headline, a.bio, a.interests, a.looking_for, ea.goals, a.profile
     FROM event_attendees ea JOIN attendees a ON a.id = ea.attendee_id
     WHERE ea.event_id = $1`,
    [eventId],
  );
}

async function eventInfo(eventId: string) {
  return one<{ name: string; company_goal: string | null; venue: string; event_date: string }>(
    "SELECT name, company_goal, venue, event_date::text FROM events WHERE id = $1",
    [eventId],
  );
}

/** Ask Claude for the best people in the room for one attendee, save and return them. */
export async function findMatches(eventId: string, attendeeId: string, limit = 3) {
  const event = await eventInfo(eventId);
  if (!event) throw new Error("event not found");

  const people = await eventPeople(eventId);
  const me = people.find((p) => p.id === attendeeId);
  if (!me) throw new Error("attendee is not part of this event");
  // Skip people this attendee has already been introduced to, so "who else?" brings someone new.
  const already = new Set(
    (
      await query<{ matched_attendee_id: string }>(
        "SELECT matched_attendee_id FROM matches WHERE event_id = $1 AND attendee_id = $2 AND delivered_at IS NOT NULL",
        [eventId, attendeeId],
      )
    ).map((r) => r.matched_attendee_id),
  );
  const others = people.filter((p) => p.id !== attendeeId && !already.has(p.id));
  if (others.length === 0) return [];

  const response = await anthropic.beta.messages.parse({
    model: MODEL,
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "low", format: zodOutputFormat(MatchSchema) },
    system: loadPrompt("matchmaker.md"),
    messages: [
      {
        role: "user",
        content: JSON.stringify({
          event,
          requester: me,
          attendees: others,
          return_at_most: limit,
        }),
      },
    ],
  });

  if (response.stop_reason === "refusal" || !response.parsed_output) {
    throw new Error(`matching failed: stop_reason=${response.stop_reason}`);
  }

  const byId = new Map(others.map((p) => [p.id, p]));
  const picks = response.parsed_output.matches
    .filter((m) => byId.has(m.attendee_id) && m.score >= MIN_SCORE)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);

  for (const m of picks) {
    await query(
      `INSERT INTO matches (event_id, attendee_id, matched_attendee_id, score, reason, icebreaker, source, delivered_at)
       VALUES ($1, $2, $3, $4, $5, $6, 'requested', now())`,
      [eventId, attendeeId, m.attendee_id, m.score, m.reason, m.icebreaker],
    );
  }

  return picks.map((m) => {
    const p = byId.get(m.attendee_id)!;
    return { ...m, name: p.name, headline: p.headline };
  });
}

const REVERSE_MIN_SCORE = 0.6; // these are texted unprompted, so the bar is higher

/**
 * Someone new joined (or completed their profile): find attendees already at the event who would want to
 * meet them, and queue those matches for delivery (matches.source = 'reverse', delivered_at = null).
 */
export async function findWhoBenefits(eventId: string, newcomerId: string): Promise<string[]> {
  const event = await eventInfo(eventId);
  if (!event) return [];
  const people = await eventPeople(eventId);
  const newcomer = people.find((p) => p.id === newcomerId);
  if (!newcomer?.name || !newcomer.looking_for) return []; // profile not ready yet
  const existing = new Set(
    (
      await query<{ attendee_id: string }>(
        "SELECT attendee_id FROM matches WHERE event_id = $1 AND matched_attendee_id = $2",
        [eventId, newcomerId],
      )
    ).map((r) => r.attendee_id),
  );
  const candidates = people.filter((p) => p.id !== newcomerId && !existing.has(p.id) && p.name);
  if (candidates.length === 0) return [];

  const response = await anthropic.beta.messages.parse({
    model: MODEL,
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "low", format: zodOutputFormat(MatchSchema) },
    system: loadPrompt("matchmaker-reverse.md"),
    messages: [{ role: "user", content: JSON.stringify({ event, newcomer, attendees: candidates }) }],
  });
  if (response.stop_reason === "refusal" || !response.parsed_output) return [];

  const byId = new Map(candidates.map((p) => [p.id, p]));
  const picks = response.parsed_output.matches.filter((m) => byId.has(m.attendee_id) && m.score >= REVERSE_MIN_SCORE);
  for (const m of picks) {
    await query(
      `INSERT INTO matches (event_id, attendee_id, matched_attendee_id, score, reason, icebreaker, source)
       VALUES ($1, $2, $3, $4, $5, $6, 'reverse')`,
      [eventId, m.attendee_id, newcomerId, m.score, m.reason, m.icebreaker],
    );
  }
  return picks.map((m) => m.attendee_id); // attendees who now have a new match waiting
}
