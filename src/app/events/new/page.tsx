import Link from "next/link";
import { requireOrganizer } from "@/lib/session";
import { createEvent } from "../../actions";

export default async function NewEventPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  await requireOrganizer();
  const { error } = await searchParams;
  return (
    <main>
      <p><Link href="/dashboard">← Dashboard</Link></p>
      <h1>New event</h1>
      {error && <p role="alert">Name, date and venue are required.</p>}
      <form action={createEvent}>
        <p><label>Event name<br /><input type="text" name="name" required /></label></p>
        <p><label>Date<br /><input type="date" name="event_date" required /></label></p>
        <p>
          <label>Venue (address, or software like Zoom)<br /><input type="text" name="venue" required /></label>
        </p>
        <p>
          <label>
            Company goal (what you want attendees to get out of it, up to 500 characters)<br />
            <textarea name="company_goal" maxLength={500} rows={5} cols={60} />
          </label>
        </p>
        <button type="submit">Create event</button>
      </form>
    </main>
  );
}
