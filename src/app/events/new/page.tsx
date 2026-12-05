import Link from "next/link";
import { requireOrganizer } from "@/lib/session";
import { EventForm } from "@/components/EventForm";
import { createEvent } from "../../actions";

export default async function NewEventPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  await requireOrganizer();
  const { error } = await searchParams;
  return (
    <main>
      <p><Link href="/dashboard">← Dashboard</Link></p>
      <h1>New event</h1>
      {error && <p role="alert">Name, date and venue are required.</p>}
      <EventForm action={createEvent} submitLabel="Create event" />
    </main>
  );
}
