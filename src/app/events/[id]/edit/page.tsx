import Link from "next/link";
import { notFound } from "next/navigation";
import { requireOrganizer } from "@/lib/session";
import { one } from "@/lib/db";
import { EventForm, type EventFormValues } from "@/components/EventForm";
import { updateEvent } from "../../../actions";

const UUID = /^[0-9a-f-]{36}$/i;

export default async function EditEventPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const org = await requireOrganizer();
  const { id } = await params;
  const { error } = await searchParams;
  if (!UUID.test(id)) notFound();
  const event = await one<EventFormValues>(
    "SELECT name, event_date::text, venue, company_goal, post_event_cta FROM events WHERE id = $1 AND organizer_id = $2",
    [id, org.id],
  );
  if (!event) notFound();
  return (
    <main className="container page page-narrow">
      <Link href={`/events/${id}`} className="back">← {event.name}</Link>
      <div className="page-head">
        <h1>Edit event</h1>
      </div>
      {error && <p role="alert" className="alert" style={{ marginBottom: 20 }}>Name, date and venue are required.</p>}
      <EventForm action={updateEvent.bind(null, id)} values={event} submitLabel="Save changes" cancelHref={`/events/${id}`} />
    </main>
  );
}
