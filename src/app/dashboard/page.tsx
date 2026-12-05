import Link from "next/link";
import { requireOrganizer } from "@/lib/session";
import { query } from "@/lib/db";
import { logout } from "../actions";

type EventRow = { id: string; name: string; event_date: string; venue: string; join_code: string; attendees: number };

export default async function Dashboard() {
  const org = await requireOrganizer();
  const events = await query<EventRow>(
    `SELECT e.id, e.name, e.event_date::text, e.venue, e.join_code,
            (SELECT count(*)::int FROM event_attendees ea WHERE ea.event_id = e.id) AS attendees
     FROM events e WHERE e.organizer_id = $1 ORDER BY e.event_date DESC`,
    [org.id],
  );
  return (
    <main>
      <header>
        {org.has_logo && <img src={`/api/organizers/${org.id}/logo`} alt="" height={40} />}
        <strong>{org.company_name}</strong> — {org.email} — plan: {org.plan === "free_trial" ? "Free trial (unlimited)" : org.plan}
        <form action={logout}><button type="submit">Log out</button></form>
      </header>
      <h1>Your events</h1>
      <p><Link href="/events/new">+ New event</Link></p>
      {events.length === 0 ? (
        <p>No events yet.</p>
      ) : (
        <table>
          <thead>
            <tr><th>Name</th><th>Date</th><th>Venue</th><th>Join code</th><th>Attendees</th></tr>
          </thead>
          <tbody>
            {events.map((e) => (
              <tr key={e.id}>
                <td><Link href={`/events/${e.id}`}>{e.name}</Link></td>
                <td>{e.event_date}</td>
                <td>{e.venue}</td>
                <td><code>{e.join_code}</code></td>
                <td>{e.attendees}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </main>
  );
}
