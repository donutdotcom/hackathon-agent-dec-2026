import Link from "next/link";
import { notFound } from "next/navigation";
import { requireOrganizer } from "@/lib/session";
import { one, query } from "@/lib/db";
import { agentPhone, joinMessage, qrDataUrl, smsUrl } from "@/lib/join";
import { endEventNow, resetPostEventDemo, startMorningAfterNow } from "../../actions";

type Event = { id: string; name: string; event_date: string; date_label: string; status: "upcoming" | "today" | "ended"; morning_ready: boolean; venue: string; company_goal: string | null; post_event_cta: string | null; join_code: string };
type AttendeeRow = { id: string; name: string | null; headline: string | null; interests: string[]; looking_for: string | null; matches: number; cta_response: string | null };

const UUID = /^[0-9a-f-]{36}$/i;

const DEMO_NOTICES: Record<string, string> = {
  ended: "Event ended. The agent is texting each attendee the thank-you and your after-event question now.",
  morning: "It's now \"the morning after\". The agent is texting each attendee the recap of who they met and the contact-swap offer now.",
  reset: "Demo reset: the event is live again and the post-event messages can be sent again.",
};

export default async function EventPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ demo?: string; pushed?: string }>;
}) {
  const org = await requireOrganizer();
  const { id } = await params;
  const { demo, pushed } = await searchParams;
  if (!UUID.test(id)) notFound();
  const event = await one<Event>(
    `SELECT id, name, event_date::text, venue, company_goal, post_event_cta, join_code,
            to_char(event_date, 'Dy FMDD Mon YYYY') AS date_label,
            event_status(event_date, ended_at) AS status, morning_after_ready(event_date, morning_after_at) AS morning_ready
     FROM events WHERE id = $1 AND organizer_id = $2`,
    [id, org.id],
  );
  if (!event) notFound();
  const attendees = await query<AttendeeRow>(
    `SELECT a.id, a.name, a.headline, a.interests, a.looking_for, ea.cta_response,
            (SELECT count(*)::int FROM matches m WHERE m.event_id = $1 AND m.attendee_id = a.id) AS matches
     FROM event_attendees ea JOIN attendees a ON a.id = ea.attendee_id
     WHERE ea.event_id = $1 ORDER BY ea.joined_at`,
    [id],
  );
  const totalMatches = attendees.reduce((n, a) => n + a.matches, 0);
  const phone = agentPhone();
  const message = joinMessage(event.name, event.join_code);
  const sms = phone ? smsUrl(phone, message) : null;
  const qr = sms ? await qrDataUrl(sms) : null;

  const statusBadge =
    event.status === "today" ? <span className="badge badge-live">Live now · {attendees.length} in, {totalMatches} intros</span>
    : event.status === "ended" ? <span className="badge">Ended · {attendees.length} joined</span>
    : event.company_goal ? <span className="badge badge-ready">Ready · goal set</span>
    : <span className="badge">Draft · finish setup</span>;

  return (
    <main className="container page">
      <Link href="/dashboard" className="back">← Your events</Link>
      <div className="event-head">
        <div>
          <h1>{event.name}</h1>
          <div className="row">
            <span className="muted">{event.date_label} · {event.venue}</span>
            {statusBadge}
          </div>
        </div>
        <div className="row">
          <Link href={`/events/${event.id}/edit`} className="btn">Edit event</Link>
          <Link href={`/events/${event.id}/post-event`} className="btn">Preview after-event texts</Link>
          <Link href={`/events/${event.id}/report`} className="btn btn-primary">Report and insights</Link>
        </div>
      </div>

      {demo && DEMO_NOTICES[demo] && (
        <p role="status" className="note" style={{ marginBottom: 24 }}>
          {DEMO_NOTICES[demo]}
          {pushed && ` (Pushed to ${pushed} attendees' conversations. Test attendees without a real conversation are skipped.)`}
        </p>
      )}

      <div className="card card-tight demo-controls">
        <div>
          <strong>Demo controls</strong>
          <div className="faint">
            Status: {event.status === "ended" ? (event.morning_ready ? "ended (morning after)" : "ended") : event.status === "today" ? "live" : event.status}
          </div>
        </div>
        <div className="row">
          <form action={endEventNow.bind(null, event.id)}><button type="submit" className="btn btn-sm">End event now</button></form>
          <form action={startMorningAfterNow.bind(null, event.id)}><button type="submit" className="btn btn-sm">Start the morning after now</button></form>
          <form action={resetPostEventDemo.bind(null, event.id)}><button type="submit" className="btn btn-sm">Reset demo (event live again)</button></form>
        </div>
      </div>

      <div className="stats">
        <div className="stat"><div className="stat-label">Attendees</div><div className="stat-value">{attendees.length}</div></div>
        <div className="stat"><div className="stat-label">Intros made</div><div className="stat-value">{totalMatches}</div></div>
        <div className="stat"><div className="stat-label">After-event replies</div><div className="stat-value">{attendees.filter((a) => a.cta_response).length}</div></div>
        <div className="stat"><div className="stat-label">Join code</div><div className="stat-value" style={{ fontSize: "1.35rem", paddingTop: 6 }}>{event.join_code}</div></div>
      </div>

      <section className="section">
        <h2>Details</h2>
        <div className="card">
          <dl className="details">
            <dt>Company goal</dt><dd>{event.company_goal ?? <span className="faint">Not set yet. The agent picks better intros with one.</span>}</dd>
            <dt>After the event</dt><dd>{event.post_event_cta ?? <span className="faint">Attendees get a simple thank-you.</span>}</dd>
          </dl>
        </div>
      </section>

      <section className="section">
        <h2>Let attendees join</h2>
        <div className="card">
          {phone ? (
            <div className="join-grid">
              <div className="stack">
                <a href={sms!} className="qr">
                  <img src={qr!} alt={`QR code: text ${phone} to join ${event.name}`} width={320} height={320} />
                </a>
                <a href={qr!} download={`${event.join_code}-qr.png`} className="btn btn-block">Download QR code (PNG)</a>
              </div>
              <div className="stack">
                <p>Show this QR code at the venue (screen, badge, table card) or paste the link into your event chat.</p>
                <dl className="details">
                  <dt>Agent number</dt><dd>{phone}</dd>
                  <dt>Pre-filled message</dt><dd><code>{message}</code></dd>
                  <dt>Link</dt><dd><code>{sms}</code></dd>
                </dl>
                <p className="note">
                  Phone numbers are never shared between attendees; introductions use names only. The number is an
                  iMessage line, so iPhone works best. Attendees without a camera can text the message above to {phone}.
                </p>
              </div>
            </div>
          ) : (
            <p role="alert" className="alert">No agent phone number configured. Set KEIKI_AGENT_PHONE in .env.</p>
          )}
        </div>
      </section>

      <section className="section">
        <h2>What to expect</h2>
        <div className="card">
          <ol className="timeline">
            <li><span>An attendee scans the QR code with their phone camera. Their Messages app opens with a text to the event agent already written.</span></li>
            <li><span>They tap send. They shouldn&apos;t edit the codes in the message: <code>{event.join_code}</code> ties them to this event{process.env.KEIKI_AGENT_CODE ? <>, and <code>K-{process.env.KEIKI_AGENT_CODE}</code> routes the text to your agent</> : null}.</span></li>
            <li><span>The agent replies within a few seconds, welcomes them to {event.name}, and asks a few short questions: their name, what they do, what they&apos;re into and who they&apos;d like to meet.</span></li>
            <li><span>As they answer, their profile is saved and they show up in the Attendees list below.</span></li>
            <li><span>Once the agent knows enough, it texts them up to 3 people at this event worth meeting, each with a reason and an opening line. The Matches column counts these.</span></li>
            <li><span>Matches get better as more people join, so attendees can ask the agent again later in the event.</span></li>
            <li>
              <span>
                After the event (the day after the event date), when an attendee texts the agent, it delivers your
                after-the-event message{event.post_event_cta ? "" : " (a thank-you, since you haven't set one)"}. If it&apos;s a question, their answer appears
                in the &quot;After-event reply&quot; column below. For now this only happens when the attendee texts first.
                Sending it to everyone automatically needs a dedicated Keiki phone line.
              </span>
            </li>
          </ol>
        </div>
      </section>

      <section className="section">
        <h2>Attendees ({attendees.length})</h2>
        {attendees.length === 0 ? (
          <div className="card empty">
            <h3>No one has joined yet</h3>
            <p>Once attendees text the agent, they&apos;ll appear here with their interests and matches.</p>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr><th>Name</th><th>Headline</th><th>Interests</th><th>Looking for</th><th className="num">Matches</th><th>After-event reply</th></tr>
              </thead>
              <tbody>
                {attendees.map((a) => (
                  <tr key={a.id}>
                    <td><strong>{a.name ?? "(unknown)"}</strong></td>
                    <td>{a.headline ?? ""}</td>
                    <td>
                      <div className="chips">{a.interests.map((t) => <span key={t} className="chip">{t}</span>)}</div>
                    </td>
                    <td>{a.looking_for ?? ""}</td>
                    <td className="num">{a.matches}</td>
                    <td>{a.cta_response ?? ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}
