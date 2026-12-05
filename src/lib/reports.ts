import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { one, query } from "./db";
import { loadPrompt } from "./prompts";

const anthropic = new Anthropic();
const MODEL = process.env.CLAUDE_MODEL || "claude-opus-5-5";

export type Metrics = {
  attendees: number;
  profiles_complete: number; // name + headline + looking_for
  attendees_matched: number;
  matches_made: number;
  avg_match_score: number | null;
  cta_answers: number;
  messages_from_attendees: number;
  messages_from_agent: number;
  agent_actions: number;
  first_join: string | null;
  last_join: string | null;
};

export type Count = { label: string; count: number };

/** Numbers for the report page. Cheap: plain SQL, computed on every page load. */
export async function eventMetrics(eventId: string): Promise<Metrics> {
  const m = await one<Metrics>(
    `SELECT
       (SELECT count(*)::int FROM event_attendees WHERE event_id = $1) AS attendees,
       (SELECT count(*)::int FROM event_attendees ea JOIN attendees a ON a.id = ea.attendee_id
          WHERE ea.event_id = $1 AND a.name IS NOT NULL AND a.headline IS NOT NULL AND a.looking_for IS NOT NULL) AS profiles_complete,
       (SELECT count(DISTINCT attendee_id)::int FROM matches WHERE event_id = $1) AS attendees_matched,
       (SELECT count(*)::int FROM matches WHERE event_id = $1) AS matches_made,
       (SELECT round(avg(score)::numeric, 2)::float FROM matches WHERE event_id = $1) AS avg_match_score,
       (SELECT count(*)::int FROM event_attendees WHERE event_id = $1 AND cta_response IS NOT NULL) AS cta_answers,
       (SELECT count(*)::int FROM conversation_messages cm JOIN event_attendees ea ON ea.attendee_id = cm.attendee_id
          WHERE ea.event_id = $1 AND cm.direction = 'inbound' AND cm.sent_at >= ea.joined_at - interval '1 hour') AS messages_from_attendees,
       (SELECT count(*)::int FROM conversation_messages cm JOIN event_attendees ea ON ea.attendee_id = cm.attendee_id
          WHERE ea.event_id = $1 AND cm.direction = 'outbound' AND cm.sent_at >= ea.joined_at - interval '1 hour') AS messages_from_agent,
       (SELECT count(*)::int FROM agent_activity WHERE event_id = $1) AS agent_actions,
       (SELECT to_char(min(joined_at), 'YYYY-MM-DD HH24:MI') FROM event_attendees WHERE event_id = $1) AS first_join,
       (SELECT to_char(max(joined_at), 'YYYY-MM-DD HH24:MI') FROM event_attendees WHERE event_id = $1) AS last_join`,
    [eventId],
  );
  return m!;
}

/** Interests from profiles plus topics the agent heard, counted by number of attendees. */
export async function topInterests(eventId: string, limit = 20): Promise<Count[]> {
  return query<Count>(
    `WITH tags AS (
       SELECT ea.attendee_id, lower(trim(t)) AS tag
       FROM event_attendees ea JOIN attendees a ON a.id = ea.attendee_id, unnest(a.interests) AS t
       WHERE ea.event_id = $1
       UNION
       SELECT aa.attendee_id, lower(trim(t)) AS tag
       FROM agent_activity aa, jsonb_array_elements_text(COALESCE(aa.input->'topics', '[]'::jsonb)) AS t
       WHERE aa.event_id = $1 AND aa.attendee_id IS NOT NULL
     )
     SELECT tag AS label, count(DISTINCT attendee_id)::int AS count
     FROM tags WHERE tag <> '' GROUP BY tag ORDER BY count DESC, tag LIMIT $2`,
    [eventId, limit],
  );
}

/** Everything we know about the event, as the input for Claude's report. */
async function reportInput(eventId: string) {
  const event = await one(
    `SELECT e.name, e.event_date::text AS date, e.venue, e.company_goal, e.post_event_cta, o.company_name AS organizer
     FROM events e JOIN organizers o ON o.id = e.organizer_id WHERE e.id = $1`,
    [eventId],
  );
  const attendees = await query(
    `SELECT a.name, a.headline, a.bio, a.interests, a.looking_for, ea.goals, a.profile,
            (SELECT count(*)::int FROM matches m WHERE m.event_id = $1 AND m.attendee_id = a.id) AS matches_received
     FROM event_attendees ea JOIN attendees a ON a.id = ea.attendee_id WHERE ea.event_id = $1`,
    [eventId],
  );
  const quotes = await query(
    `SELECT a.name, a.headline, aa.input->>'said' AS said, aa.input->'topics' AS topics, aa.created_at::text AS at
     FROM agent_activity aa LEFT JOIN attendees a ON a.id = aa.attendee_id
     WHERE aa.event_id = $1 AND aa.input ? 'said' ORDER BY aa.created_at`,
    [eventId],
  );
  const cta = await query(
    `SELECT a.name, a.headline, ea.cta_response AS answer
     FROM event_attendees ea JOIN attendees a ON a.id = ea.attendee_id
     WHERE ea.event_id = $1 AND ea.cta_response IS NOT NULL`,
    [eventId],
  );
  const transcript = await query(
    `SELECT a.name, cm.content, cm.sent_at::text AS at
     FROM conversation_messages cm JOIN event_attendees ea ON ea.attendee_id = cm.attendee_id
     JOIN attendees a ON a.id = cm.attendee_id
     WHERE ea.event_id = $1 AND cm.direction = 'inbound' AND cm.sent_at >= ea.joined_at - interval '1 hour'
     ORDER BY cm.sent_at LIMIT 2000`,
    [eventId],
  );
  return { event, attendees, quotes, cta, transcript };
}

const InsightsSchema = z.object({
  summary: z.string(),
  themes: z.array(
    z.object({ theme: z.string(), attendees: z.number(), detail: z.string(), quotes: z.array(z.string()) }),
  ),
  what_people_want: z.array(z.string()),
  unmet_needs: z.array(z.string()),
  cta_summary: z.string().nullable(),
  recommendations: z.array(z.string()),
  notable_quotes: z.array(z.object({ quote: z.string(), who: z.string() })),
});
export type Insights = z.infer<typeof InsightsSchema>;

/** Ask Claude for the organizer report and keep it (every generation is stored). */
export async function generateReport(eventId: string) {
  const [metrics, interests, data] = await Promise.all([eventMetrics(eventId), topInterests(eventId), reportInput(eventId)]);
  const response = await anthropic.beta.messages.parse({
    model: MODEL,
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "medium", format: zodOutputFormat(InsightsSchema) },
    system: loadPrompt("event-report.md"),
    messages: [{ role: "user", content: JSON.stringify({ ...data, metrics, top_interests: interests }) }],
  });
  if (response.stop_reason === "refusal" || !response.parsed_output) {
    throw new Error(`report failed: stop_reason=${response.stop_reason}`);
  }
  const row = await one<{ id: string }>(
    "INSERT INTO event_reports (event_id, metrics, insights, model) VALUES ($1, $2, $3, $4) RETURNING id",
    [eventId, JSON.stringify({ ...metrics, top_interests: interests }), JSON.stringify(response.parsed_output), response.model],
  );
  return row!.id;
}
