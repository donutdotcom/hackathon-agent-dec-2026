import Link from "next/link";
import { requireOrganizer } from "@/lib/session";
import { query } from "@/lib/db";

type EventRow = {
  id: string;
  name: string;
  date_label: string;
  venue: string;
  company_goal: string | null;
  status: "upcoming" | "today" | "ended";
  attendees: number;
  intros: number;
};

function statusOf(e: EventRow): { badge: string; tone: string; action: string; href: string } {
  if (e.status === "today")
    return { badge: `Live now · ${e.attendees} in, ${e.intros} intros`, tone: "badge-live", action: "Open dashboard", href: `/events/${e.id}` };
  if (e.status === "ended")
    return { badge: `Ended · ${e.attendees} joined`, tone: "", action: "View report", href: `/events/${e.id}/report` };
  if (!e.company_goal)
    return { badge: "Draft · finish setup", tone: "", action: "Continue setup", href: `/events/${e.id}/edit` };
  return { badge: "Ready · goal set", tone: "badge-ready", action: "Manage", href: `/events/${e.id}` };
}

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const org = await requireOrganizer();
  const past = (await searchParams).view === "past";
  const events = await query<EventRow>(
    `SELECT e.id, e.name, e.venue, e.company_goal,
            to_char(e.event_date, 'Dy FMDD Mon') AS date_label,
            CASE WHEN e.event_date = current_date THEN 'today'
                 WHEN e.event_date < current_date THEN 'ended' ELSE 'upcoming' END AS status,
            (SELECT count(*)::int FROM event_attendees ea WHERE ea.event_id = e.id) AS attendees,
            (SELECT count(*)::int FROM matches m WHERE m.event_id = e.id) AS intros
     FROM events e
     WHERE e.organizer_id = $1 AND ${past ? "e.event_date < current_date" : "e.event_date >= current_date"}
     ORDER BY e.event_date ${past ? "DESC" : "ASC"}, e.created_at`,
    [org.id],
  );

  return (
    <main className="container page page-wide">
      <div className="page-head">
        <h1>Your events</h1>
        <p className="lead">Create an event, put one QR code on screen, and let the agent make the intros.</p>
      </div>

      <div className="toolbar">
        <nav className="pills" aria-label="Filter events">
          <Link href="/dashboard" className={`pill${past ? "" : " is-active"}`} aria-current={past ? undefined : "page"}>
            Upcoming
          </Link>
          <Link href="/dashboard?view=past" className={`pill${past ? " is-active" : ""}`} aria-current={past ? "page" : undefined}>
            Past
          </Link>
        </nav>
        <Link href="/events/new" className="btn btn-primary">Create event</Link>
      </div>

      {events.length === 0 ? (
        <div className="card empty">
          <h2>{past ? "No past events yet" : "No upcoming events"}</h2>
          <p>{past ? "Events move here the day after they happen." : "Set up your next event and get a QR code for the room."}</p>
          {!past && <Link href="/events/new" className="btn btn-primary">Create event</Link>}
        </div>
      ) : (
        <div className="event-list">
          {events.map((e) => {
            const s = statusOf(e);
            return (
              <article key={e.id} className="card event-row">
                <div className="event-date">{e.date_label}</div>
                <div className="event-thumb">
                  {org.has_logo && <img src={`/api/organizers/${org.id}/logo`} alt="" />}
                </div>
                <div className="event-info">
                  <Link href={`/events/${e.id}`} className="event-name">{e.name}</Link>
                  <p className="event-meta">
                    {e.venue} · {e.attendees} {e.attendees === 1 ? "attendee" : "attendees"}
                  </p>
                </div>
                <span className={`badge ${s.tone}`}>{s.badge}</span>
                <Link href={s.href} className="btn">{s.action}</Link>
              </article>
            );
          })}
        </div>
      )}
    </main>
  );
}
