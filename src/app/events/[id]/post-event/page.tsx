import Link from "next/link";
import { notFound } from "next/navigation";
import { requireOrganizer } from "@/lib/session";
import { one, query } from "@/lib/db";
import { bubbles, peopleMet, renderClosing, renderMorningAfter } from "@/lib/post-event";
import { loadPrompt } from "@/lib/prompts";

const UUID = /^[0-9a-f-]{36}$/i;

// A text thread, as plain HTML: who said it, then the bubble.
function Thread({ title, lines }: { title: string; lines: { from: "agent" | "attendee"; text: string }[] }) {
  return (
    <section>
      <h4>{title}</h4>
      <ol>
        {lines.map((l, i) => (
          <li key={i}>
            <strong>{l.from === "agent" ? "Agent" : "Attendee"}:</strong>{" "}
            {l.text.split("\n").map((line, j) => (
              <span key={j}>{j > 0 && <br />}{line}</span>
            ))}
          </li>
        ))}
      </ol>
    </section>
  );
}

export default async function PostEventPreview({ params }: { params: Promise<{ id: string }> }) {
  const org = await requireOrganizer();
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const event = await one<{ name: string; post_event_cta: string | null; event_date: string }>(
    "SELECT name, post_event_cta, event_date::text FROM events WHERE id = $1 AND organizer_id = $2",
    [id, org.id],
  );
  if (!event) notFound();
  const attendees = await query<{ id: string; name: string | null }>(
    "SELECT a.id, a.name FROM event_attendees ea JOIN attendees a ON a.id = ea.attendee_id WHERE ea.event_id = $1 ORDER BY ea.joined_at",
    [id],
  );

  const previews = await Promise.all(
    attendees.map(async (a) => {
      const people = await peopleMet(id, a.id);
      const first = people[0];
      return {
        attendee: a,
        people,
        closing: renderClosing(event.name, a.name, event.post_event_cta),
        morning: renderMorningAfter(event.name, people),
        swapReply: first ? `${first.name} for sure!` : null,
        swapResult: first
          ? bubbles(loadPrompt("messages/swap-mutual.txt", { name: first.name, contact_name: first.contact_name || first.name, contact: first.contact }))
          : [],
      };
    }),
  );

  return (
    <main>
      <p><Link href={`/events/${id}`}>← Back to event</Link></p>
      <h1>After the event: what attendees receive</h1>
      <p>
        A preview of the texts each attendee gets after {event.name}. Wording comes from the files in{" "}
        <code>prompts/messages/</code>, and the after-event question from your event settings.
        People marked &quot;sample&quot; are demo stand-ins, shown when an attendee had no real matches.
      </p>
      <ol>
        <li><strong>Right after it ends</strong> (or when you press &quot;End event now&quot;): a thank-you and your after-event question.</li>
        <li><strong>The morning after</strong> at 09:00 (or when you press &quot;Start the morning after now&quot;): who they met, and an offer to swap contacts. Contacts are only shared when both people say yes.</li>
      </ol>
      {previews.length === 0 && <p>No attendees yet.</p>}
      {previews.map((p) => (
        <article key={p.attendee.id}>
          <h2>{p.attendee.name ?? "Attendee"}</h2>
          <Thread title="1. Right after the event" lines={p.closing.map((text) => ({ from: "agent" as const, text }))} />
          {p.morning.length > 0 ? (
            <Thread
              title={`2. The morning after${p.people.some((x) => x.mock) ? " (sample people, demo)" : ""}`}
              lines={[
                ...p.morning.map((text) => ({ from: "agent" as const, text })),
                ...(p.swapReply ? [{ from: "attendee" as const, text: p.swapReply }] : []),
                ...p.swapResult.map((text) => ({ from: "agent" as const, text })),
              ]}
            />
          ) : (
            <p>2. The morning after: no recap, because they had no matches (set DEMO_MODE=true to use sample people).</p>
          )}
        </article>
      ))}
    </main>
  );
}
