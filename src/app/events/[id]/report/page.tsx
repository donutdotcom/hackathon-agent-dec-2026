import Link from "next/link";
import { notFound } from "next/navigation";
import { requireOrganizer } from "@/lib/session";
import { one, query } from "@/lib/db";
import { eventMetrics, topInterests, type Insights } from "@/lib/reports";
import { generateEventReport } from "../../../actions";

const UUID = /^[0-9a-f-]{36}$/i;

type ReportRow = { id: string; insights: Insights; model: string; created_at: string };

export default async function ReportPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ report?: string; error?: string }>;
}) {
  const org = await requireOrganizer();
  const { id } = await params;
  const { report: reportId, error } = await searchParams;
  if (!UUID.test(id)) notFound();
  const event = await one<{ name: string; event_date: string; post_event_cta: string | null }>(
    "SELECT name, event_date::text, post_event_cta FROM events WHERE id = $1 AND organizer_id = $2",
    [id, org.id],
  );
  if (!event) notFound();

  const [metrics, interests, lookingFor, ctaAnswers, reports] = await Promise.all([
    eventMetrics(id),
    topInterests(id),
    query<{ name: string | null; headline: string | null; looking_for: string }>(
      `SELECT a.name, a.headline, a.looking_for FROM event_attendees ea JOIN attendees a ON a.id = ea.attendee_id
       WHERE ea.event_id = $1 AND a.looking_for IS NOT NULL ORDER BY ea.joined_at`,
      [id],
    ),
    query<{ name: string | null; answer: string }>(
      `SELECT a.name, ea.cta_response AS answer FROM event_attendees ea JOIN attendees a ON a.id = ea.attendee_id
       WHERE ea.event_id = $1 AND ea.cta_response IS NOT NULL ORDER BY ea.cta_responded_at`,
      [id],
    ),
    query<ReportRow>(
      "SELECT id, insights, model, to_char(created_at, 'YYYY-MM-DD HH24:MI') AS created_at FROM event_reports WHERE event_id = $1 ORDER BY created_at DESC",
      [id],
    ),
  ]);
  const shown = reports.find((r) => r.id === reportId) ?? reports[0];
  const pct = (n: number) => (metrics.attendees ? `${Math.round((n / metrics.attendees) * 100)}%` : "—");

  return (
    <main>
      <p><Link href={`/events/${id}`}>← Back to event</Link></p>
      <h1>Report: {event.name}</h1>
      <p>Event date: {event.event_date}</p>

      <h2>Numbers</h2>
      <table>
        <tbody>
          <tr><th scope="row">Attendees who joined</th><td>{metrics.attendees}</td></tr>
          <tr><th scope="row">Complete profiles</th><td>{metrics.profiles_complete} ({pct(metrics.profiles_complete)})</td></tr>
          <tr><th scope="row">Attendees who got matches</th><td>{metrics.attendees_matched} ({pct(metrics.attendees_matched)})</td></tr>
          <tr><th scope="row">Introductions made</th><td>{metrics.matches_made}</td></tr>
          <tr><th scope="row">Average match quality (0–1)</th><td>{metrics.avg_match_score ?? "—"}</td></tr>
          <tr><th scope="row">After-event answers</th><td>{event.post_event_cta ? `${metrics.cta_answers} (${pct(metrics.cta_answers)})` : "No after-event question set"}</td></tr>
          <tr><th scope="row">Messages from attendees / from the agent</th><td>{metrics.messages_from_attendees} / {metrics.messages_from_agent}</td></tr>
          <tr><th scope="row">First / last join</th><td>{metrics.first_join ?? "—"} / {metrics.last_join ?? "—"}</td></tr>
        </tbody>
      </table>

      <h2>What attendees are interested in</h2>
      {interests.length === 0 ? (
        <p>Nothing yet.</p>
      ) : (
        <table>
          <thead><tr><th>Topic</th><th>Attendees</th></tr></thead>
          <tbody>
            {interests.map((t) => (
              <tr key={t.label}><td>{t.label}</td><td>{t.count}</td></tr>
            ))}
          </tbody>
        </table>
      )}

      <h2>Who they came to meet</h2>
      {lookingFor.length === 0 ? (
        <p>Nothing yet.</p>
      ) : (
        <ul>
          {lookingFor.map((l, i) => (
            <li key={i}><strong>{l.name ?? "Someone"}</strong>{l.headline ? ` (${l.headline})` : ""}: {l.looking_for}</li>
          ))}
        </ul>
      )}

      {event.post_event_cta && (
        <>
          <h2>After-event answers</h2>
          <p>Question: <em>{event.post_event_cta}</em></p>
          {ctaAnswers.length === 0 ? (
            <p>No answers yet.</p>
          ) : (
            <ul>
              {ctaAnswers.map((a, i) => (
                <li key={i}><strong>{a.name ?? "Someone"}</strong>: {a.answer}</li>
              ))}
            </ul>
          )}
        </>
      )}

      <h2>AI insights</h2>
      <form action={generateEventReport.bind(null, id)}>
        <p>
          Claude reads everything attendees told the agent and writes a summary with themes, unmet needs and next steps.
          It takes about half a minute. Every report is saved.
        </p>
        <button type="submit">{reports.length ? "Generate a new report" : "Generate report"}</button>
      </form>
      {error && <p role="alert">Report generation failed. Check the server logs and try again.</p>}

      {shown && (
        <article>
          <h3>Report from {shown.created_at}</h3>
          <p>{shown.insights.summary}</p>

          <h4>Themes</h4>
          <ol>
            {shown.insights.themes.map((t, i) => (
              <li key={i}>
                <strong>{t.theme}</strong> ({t.attendees} attendee{t.attendees === 1 ? "" : "s"}): {t.detail}
                {t.quotes.length > 0 && (
                  <ul>{t.quotes.map((q, j) => <li key={j}>&ldquo;{q}&rdquo;</li>)}</ul>
                )}
              </li>
            ))}
          </ol>

          <h4>What people wanted</h4>
          <ul>{shown.insights.what_people_want.map((w, i) => <li key={i}>{w}</li>)}</ul>

          <h4>Unmet needs (your opportunities)</h4>
          {shown.insights.unmet_needs.length ? (
            <ul>{shown.insights.unmet_needs.map((w, i) => <li key={i}>{w}</li>)}</ul>
          ) : (
            <p>None spotted.</p>
          )}

          {shown.insights.cta_summary && (
            <>
              <h4>After-event answers</h4>
              <p>{shown.insights.cta_summary}</p>
            </>
          )}

          <h4>Recommended next steps</h4>
          <ol>{shown.insights.recommendations.map((r, i) => <li key={i}>{r}</li>)}</ol>

          {shown.insights.notable_quotes.length > 0 && (
            <>
              <h4>In their words</h4>
              <ul>
                {shown.insights.notable_quotes.map((q, i) => (
                  <li key={i}>&ldquo;{q.quote}&rdquo;: {q.who}</li>
                ))}
              </ul>
            </>
          )}
          <p><small>Generated by {shown.model}.</small></p>
        </article>
      )}

      {reports.length > 1 && (
        <>
          <h3>Earlier reports</h3>
          <ul>
            {reports.map((r) => (
              <li key={r.id}>
                {r.id === shown?.id ? <strong>{r.created_at} (shown)</strong> : <Link href={`/events/${id}/report?report=${r.id}`}>{r.created_at}</Link>}
              </li>
            ))}
          </ul>
        </>
      )}
    </main>
  );
}
