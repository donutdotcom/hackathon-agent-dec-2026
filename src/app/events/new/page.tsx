import Link from "next/link";
import { requireOrganizer } from "@/lib/session";
import { EventForm } from "@/components/EventForm";
import { createEvent } from "../../actions";

export default async function NewEventPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  await requireOrganizer();
  const { error } = await searchParams;
  return (
    <main className="container page page-narrow">
      <Link href="/dashboard" className="back">← Your events</Link>
      <div className="page-head">
        <h1>Create event</h1>
        <p className="lead">You&apos;ll get a QR code for the room as soon as it&apos;s saved.</p>
      </div>
      {error && <p role="alert" className="alert" style={{ marginBottom: 20 }}>Name, date and venue are required.</p>}
      <EventForm action={createEvent} submitLabel="Create event" cancelHref="/dashboard" />
    </main>
  );
}
