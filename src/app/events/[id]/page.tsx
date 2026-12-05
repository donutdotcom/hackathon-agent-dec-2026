import Link from "next/link";
import { notFound } from "next/navigation";
import { requireOrganizer } from "@/lib/session";
import { one, query } from "@/lib/db";
import { agentPhone, joinMessage, qrDataUrl, smsUrl } from "@/lib/join";
import { endEventNow, resetPostEventDemo, startMorningAfterNow } from "../../actions";

type Event = { id: string; name: string; event_date: string; venue: string; company_goal: string | null; post_event_cta: string | null; join_code: string; status: string; morning_ready: boolean };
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
  const phone = agentPhone();
  const message = joinMessage(event.name, event.join_code);
  const sms = phone ? smsUrl(phone, message) : null;
  const qr = sms ? await qrDataUrl(sms) : null;

  return (
    <main>
      <p><Link href="/dashboard">← Dashboard</Link></p>
      <h1>{event.name}</h1>
      <p>
        <Link href={`/events/${event.id}/edit`}>Edit event</Link> | <Link href={`/events/${event.id}/report`}>Report and insights</Link> |{" "}
        <Link href={`/events/${event.id}/post-event`}>Preview after-event texts</Link>
      </p>
      {demo && DEMO_NOTICES[demo] && (
        <p role="status">
          {DEMO_NOTICES[demo]}
          {pushed && ` (Pushed to ${pushed} attendees' conversations. Test attendees without a real conversation are skipped.)`}
        </p>
      )}
      <fieldset>
        <legend>Demo controls</legend>
        <p>
          Status: <strong>{event.status === "ended" ? (event.morning_ready ? "ended (morning after)" : "ended") : event.status}</strong>
        </p>
        <form action={endEventNow.bind(null, event.id)}><button type="submit">End event now</button></form>
        <form action={startMorningAfterNow.bind(null, event.id)}><button type="submit">Start the morning after now</button></form>
        <form action={resetPostEventDemo.bind(null, event.id)}><button type="submit">Reset demo (event live again)</button></form>
      </fieldset>
      <dl>
        <dt>Date</dt><dd>{event.event_date}</dd>
        <dt>Venue</dt><dd>{event.venue}</dd>
        <dt>Company goal</dt><dd>{event.company_goal ?? "—"}</dd>
        <dt>After the event</dt><dd>{event.post_event_cta ?? "— (attendees get a simple thank-you)"}</dd>
        <dt>Join code</dt><dd><code>{event.join_code}</code></dd>
      </dl>
      <h2>Let attendees join</h2>
      {phone ? (
        <>
          <p>Show this QR code at the venue (screen, badge, table card) or paste the link into your event chat.</p>
          <p>
            <a href={sms!}>
              <img src={qr!} alt={`QR code: text ${phone} to join ${event.name}`} width={320} height={320} />
            </a>
          </p>
          <p>
            <a href={qr!} download={`${event.join_code}-qr.png`}>Download QR code (PNG)</a>
          </p>
          <dl>
            <dt>Agent number</dt><dd>{phone}</dd>
            <dt>Pre-filled message</dt><dd><code>{message}</code></dd>
            <dt>Link</dt><dd><code>{sms}</code></dd>
          </dl>
        </>
      ) : (
        <p role="alert">No agent phone number configured. Set KEIKI_AGENT_PHONE in .env.</p>
      )}

      <h2>What to expect</h2>
      <ol>
        <li>An attendee scans the QR code with their phone camera. Their Messages app opens with a text to the event agent already written.</li>
        <li>They tap send. They shouldn&apos;t edit the codes in the message: <code>{event.join_code}</code> ties them to this event{process.env.KEIKI_AGENT_CODE ? <>, and <code>K-{process.env.KEIKI_AGENT_CODE}</code> routes the text to your agent</> : null}.</li>
        <li>The agent replies within a few seconds, welcomes them to {event.name}, and asks a few short questions: their name, what they do, what they&apos;re into and who they&apos;d like to meet.</li>
        <li>As they answer, their profile is saved and they show up in the Attendees list below.</li>
        <li>Once the agent knows enough, it texts them up to 3 people at this event worth meeting, each with a reason and an opening line. The Matches column counts these.</li>
        <li>Matches get better as more people join, so attendees can ask the agent again later in the event.</li>
        <li>
          After the event (the day after the event date), when an attendee texts the agent, it delivers your
          after-the-event message{event.post_event_cta ? "" : " (a thank-you, since you haven't set one)"}. If it&apos;s a question, their answer appears
          in the &quot;After-event reply&quot; column below. For now this only happens when the attendee texts first.
          Sending it to everyone automatically needs a dedicated Keiki phone line.
        </li>
      </ol>
      <p>
        Notes: phone numbers are never shared between attendees; introductions use names only. The number is an iMessage line, so iPhone works best. Attendees without a camera can text the message above to {phone ?? "the agent number"}.
      </p>

      <h2>Attendees ({attendees.length})</h2>
      {attendees.length === 0 ? (
        <p>No one has joined yet.</p>
      ) : (
        <table>
          <thead>
            <tr><th>Name</th><th>Headline</th><th>Interests</th><th>Looking for</th><th>Matches</th><th>After-event reply</th></tr>
          </thead>
          <tbody>
            {attendees.map((a) => (
              <tr key={a.id}>
                <td>{a.name ?? "(unknown)"}</td>
                <td>{a.headline ?? ""}</td>
                <td>{a.interests.join(", ")}</td>
                <td>{a.looking_for ?? ""}</td>
                <td>{a.matches}</td>
                <td>{a.cta_response ?? ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </main>
  );
}
