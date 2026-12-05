import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { query, one } from "./db";

const anthropic = new Anthropic(); // ANTHROPIC_API_KEY or an `ant auth login` profile
const MODEL = process.env.CLAUDE_MODEL || "claude-opus-5-5";
const MIN_SCORE = 0.3; // don't text people weak matches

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
};

/** Ask Claude for the best people in the room for one attendee, save and return them. */
export async function findMatches(eventId: string, attendeeId: string, limit = 3) {
  const event = await one<{ name: string; company_goal: string | null; venue: string; event_date: string }>(
    "SELECT name, company_goal, venue, event_date::text FROM events WHERE id = $1",
    [eventId],
  );
  if (!event) throw new Error("event not found");

  const people = await query<Row>(
    `SELECT a.id, a.name, a.headline, a.bio, a.interests, a.looking_for, ea.goals
     FROM event_attendees ea JOIN attendees a ON a.id = ea.attendee_id
     WHERE ea.event_id = $1`,
    [eventId],
  );
  const me = people.find((p) => p.id === attendeeId);
  if (!me) throw new Error("attendee is not part of this event");
  const others = people.filter((p) => p.id !== attendeeId);
  if (others.length === 0) return [];

  const response = await anthropic.beta.messages.parse({
    model: MODEL,
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "low", format: zodOutputFormat(MatchSchema) },
    system:
      "You are a networking matchmaker at a live event. Pick the people the requester would get the most value from meeting, " +
      "considering both sides' goals, complementary needs (e.g. hiring vs job seeking, investor vs founder) and shared interests. " +
      "Only use attendee_id values from the list. Write reasons and icebreakers short enough for a text message.",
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
      `INSERT INTO matches (event_id, attendee_id, matched_attendee_id, score, reason, icebreaker)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [eventId, attendeeId, m.attendee_id, m.score, m.reason, m.icebreaker],
    );
  }

  return picks.map((m) => {
    const p = byId.get(m.attendee_id)!;
    return { ...m, name: p.name, headline: p.headline };
  });
}
