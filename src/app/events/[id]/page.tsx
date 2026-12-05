import Link from "next/link";
import { notFound } from "next/navigation";
import { requireOrganizer } from "@/lib/session";
import { one, query } from "@/lib/db";

type Event = { id: string; name: string; event_date: string; venue: string; company_goal: string | null; join_code: string };
type AttendeeRow = { id: string; name: string | null; headline: string | null; interests: string[]; looking_for: string | null; matches: number };

const UUID = /^[0-9a-f-]{36}$/i;

export default async function EventPage({ params }: { params: Promise<{ id: string }> }) {
  const org = await requireOrganizer();
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const event = await one<Event>(
    "SELECT id, name, event_date::text, venue, company_goal, join_code FROM events WHERE id = $1 AND organizer_id = $2",
    [id, org.id],
  );
  if (!event) notFound();
  const attendees = await query<AttendeeRow>(
    `SELECT a.id, a.name, a.headline, a.interests, a.looking_for,
            (SELECT count(*)::int FROM matches m WHERE m.event_id = $1 AND m.attendee_id = a.id) AS matches
     FROM event_attendees ea JOIN attendees a ON a.id = ea.attendee_id
     WHERE ea.event_id = $1 ORDER BY ea.joined_at`,
    [id],
  );
  return (
    <main>
      <p><Link href="/dashboard">← Dashboard</Link></p>
      <h1>{event.name}</h1>
      <dl>
        <dt>Date</dt><dd>{event.event_date}</dd>
        <dt>Venue</dt><dd>{event.venue}</dd>
        <dt>Company goal</dt><dd>{event.company_goal ?? "—"}</dd>
        <dt>Join code</dt><dd><code>{event.join_code}</code></dd>
      </dl>
      <p>
        Share with attendees: <em>Text <strong>{event.join_code}</strong> to our event agent to get matched with the best people in the room.</em>
      </p>
      <h2>Attendees ({attendees.length})</h2>
      {attendees.length === 0 ? (
        <p>No one has joined yet.</p>
      ) : (
        <table>
          <thead>
            <tr><th>Name</th><th>Headline</th><th>Interests</th><th>Looking for</th><th>Matches</th></tr>
          </thead>
          <tbody>
            {attendees.map((a) => (
              <tr key={a.id}>
                <td>{a.name ?? "(unknown)"}</td>
                <td>{a.headline ?? ""}</td>
                <td>{a.interests.join(", ")}</td>
                <td>{a.looking_for ?? ""}</td>
                <td>{a.matches}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </main>
  );
}
