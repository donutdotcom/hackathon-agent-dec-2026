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

  const maxInterest = Math.max(1, ...interests.map((t) => t.count));
  const stats: { label: string; value: string | number; sub?: string }[] = [
    { label: "Attendees who joined", value: metrics.attendees },
    { label: "Complete profiles", value: metrics.profiles_complete, sub: pct(metrics.profiles_complete) },
    { label: "Got matches", value: metrics.attendees_matched, sub: pct(metrics.attendees_matched) },
    { label: "Introductions made", value: metrics.matches_made },
    { label: "Avg match quality", value: metrics.avg_match_score ?? "—", sub: "0 to 1" },
    event.post_event_cta
      ? { label: "After-event answers", value: metrics.cta_answers, sub: pct(metrics.cta_answers) }
      : { label: "After-event answers", value: "—", sub: "No question set" },
    { label: "Messages", value: `${metrics.messages_from_attendees} / ${metrics.messages_from_agent}`, sub: "attendees / agent" },
    { label: "First / last join", value: metrics.first_join ?? "—", sub: metrics.last_join ? `last ${metrics.last_join}` : undefined },
  ];

  return (
    <main className="container page">
      <Link href={`/events/${id}`} className="back">← {event.name}</Link>
      <div className="page-head">
        <h1>Report and insights</h1>
        <p className="lead">{event.name} · {event.event_date}</p>
      </div>

      <div className="stats">
        {stats.map((s) => (
          <div key={s.label} className="stat">
            <div className="stat-label">{s.label}</div>
            <div className="stat-value" style={typeof s.value === "string" && s.value.length > 8 ? { fontSize: "1.1rem", paddingTop: 8 } : undefined}>{s.value}</div>
            {s.sub && <div className="stat-sub">{s.sub}</div>}
          </div>
        ))}
      </div>

      <div className="section" style={{ display: "grid", gap: 24, gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))" }}>
        <section className="card">
          <h2 style={{ marginBottom: 18 }}>What attendees are interested in</h2>
          {interests.length === 0 ? (
            <p className="muted">Nothing yet.</p>
          ) : (
            <div className="bar-list">
              {interests.map((t) => (
                <div key={t.label} className="bar-item">
                  <span>{t.label}</span>
                  <div className="bar-track"><div className="bar-fill" style={{ width: `${(t.count / maxInterest) * 100}%` }} /></div>
                  <span className="num muted">{t.count}</span>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="card">
          <h2 style={{ marginBottom: 18 }}>Who they came to meet</h2>
          {lookingFor.length === 0 ? (
            <p className="muted">Nothing yet.</p>
          ) : (
            <ul className="list-plain">
              {lookingFor.map((l, i) => (
                <li key={i}>
                  <strong>{l.name ?? "Someone"}</strong>{l.headline ? <span className="muted"> · {l.headline}</span> : null}
                  <div>{l.looking_for}</div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {event.post_event_cta && (
        <section className="section">
          <h2>After-event answers</h2>
          <div className="card stack">
            <p className="muted">Question: <em>{event.post_event_cta}</em></p>
            {ctaAnswers.length === 0 ? (
              <p className="faint">No answers yet.</p>
            ) : (
              <ul className="list-plain">
                {ctaAnswers.map((a, i) => (
                  <li key={i}><strong>{a.name ?? "Someone"}</strong>: {a.answer}</li>
                ))}
              </ul>
            )}
          </div>
        </section>
      )}

      <section className="section">
        <div className="section-head">
          <h2>AI insights</h2>
          <form action={generateEventReport.bind(null, id)}>
            <button type="submit" className="btn btn-primary">{reports.length ? "Generate a new report" : "Generate report"}</button>
          </form>
        </div>
        <p className="muted" style={{ marginBottom: 16 }}>
          Claude reads everything attendees told the agent and writes a summary with themes, unmet needs and next steps.
          It takes about half a minute. Every report is saved.
        </p>
        {error && <p role="alert" className="alert" style={{ marginBottom: 16 }}>Report generation failed. Check the server logs and try again.</p>}

        {shown ? (
          <article className="card prose">
            <div className="row" style={{ justifyContent: "space-between" }}>
              <h3>Report from {shown.created_at}</h3>
              <span className="faint">Generated by {shown.model}</span>
            </div>
            <p style={{ fontSize: "1.05rem" }}>{shown.insights.summary}</p>

            <h4>Themes</h4>
            <ol>
              {shown.insights.themes.map((t, i) => (
                <li key={i}>
                  <strong>{t.theme}</strong> <span className="muted">({t.attendees} attendee{t.attendees === 1 ? "" : "s"})</span>: {t.detail}
                  {t.quotes.length > 0 && (
                    <div className="stack" style={{ gap: 6, marginTop: 8 }}>{t.quotes.map((q, j) => <p key={j} className="quote">&ldquo;{q}&rdquo;</p>)}</div>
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
              <p className="muted">None spotted.</p>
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
                <div className="stack" style={{ gap: 10 }}>
                  {shown.insights.notable_quotes.map((q, i) => (
                    <p key={i} className="quote">&ldquo;{q.quote}&rdquo; <span style={{ fontStyle: "normal" }}>· {q.who}</span></p>
                  ))}
                </div>
              </>
            )}
          </article>
        ) : (
          <div className="card empty">
            <h3>No report yet</h3>
            <p>Generate one once a few attendees have chatted with the agent.</p>
          </div>
        )}

        {reports.length > 1 && (
          <div style={{ marginTop: 24 }}>
            <h3 style={{ marginBottom: 10 }}>Earlier reports</h3>
            <div className="chips">
              {reports.map((r) =>
                r.id === shown?.id ? (
                  <span key={r.id} className="pill is-active">{r.created_at}</span>
                ) : (
                  <Link key={r.id} href={`/events/${id}/report?report=${r.id}`} className="pill">{r.created_at}</Link>
                ),
              )}
            </div>
          </div>
        )}
      </section>
    </main>
  );
}
