"use server";

import { redirect } from "next/navigation";
import { one } from "@/lib/db";
import { setSession, clearSession, requireOrganizer } from "@/lib/session";
import { newJoinCode } from "@/lib/codes";

const MAX_LOGO_BYTES = 2 * 1024 * 1024;

export async function signup(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const company = String(formData.get("company_name") ?? "").trim();
  const logo = formData.get("logo");
  if (!email.includes("@") || !company) redirect("/signup?error=missing");

  let logoBytes: Buffer | null = null;
  let logoMime: string | null = null;
  if (logo instanceof File && logo.size > 0) {
    if (logo.size > MAX_LOGO_BYTES || !logo.type.startsWith("image/")) redirect("/signup?error=logo");
    logoBytes = Buffer.from(await logo.arrayBuffer());
    logoMime = logo.type;
  }

  const existing = await one<{ id: string }>("SELECT id FROM organizers WHERE email = $1", [email]);
  if (existing) redirect("/login?error=exists");

  const org = await one<{ id: string }>(
    "INSERT INTO organizers (email, company_name, logo, logo_mime) VALUES ($1, $2, $3, $4) RETURNING id",
    [email, company, logoBytes, logoMime],
  );
  await setSession(org!.id);
  redirect("/welcome");
}

// Hackathon-loose: log in by email only. Replace with magic link / OAuth later.
export async function login(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const org = await one<{ id: string }>("SELECT id FROM organizers WHERE email = $1", [email]);
  if (!org) redirect("/login?error=notfound");
  await setSession(org.id);
  redirect("/dashboard");
}

export async function logout() {
  await clearSession();
  redirect("/");
}

function readEventForm(formData: FormData) {
  const text = (key: string, max = 500) => String(formData.get(key) ?? "").trim().slice(0, max);
  return {
    name: text("name", 200),
    date: text("event_date", 10),
    venue: text("venue", 300),
    goal: text("company_goal") || null,
    cta: text("post_event_cta") || null,
  };
}

export async function createEvent(formData: FormData) {
  const org = await requireOrganizer();
  const f = readEventForm(formData);
  if (!f.name || !f.date || !f.venue) redirect("/events/new?error=missing");

  // Retry on the (unlikely) join-code collision.
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const ev = await one<{ id: string }>(
        `INSERT INTO events (organizer_id, name, event_date, company_goal, venue, post_event_cta, join_code)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
        [org.id, f.name, f.date, f.goal, f.venue, f.cta, newJoinCode()],
      );
      redirect(`/events/${ev!.id}`);
    } catch (e) {
      if ((e as { code?: string }).code !== "23505") throw e;
    }
  }
  throw new Error("could not allocate a join code");
}

export async function updateEvent(eventId: string, formData: FormData) {
  const org = await requireOrganizer();
  const f = readEventForm(formData);
  if (!f.name || !f.date || !f.venue) redirect(`/events/${eventId}/edit?error=missing`);
  await one(
    `UPDATE events SET name = $3, event_date = $4, company_goal = $5, venue = $6, post_event_cta = $7
     WHERE id = $1 AND organizer_id = $2`,
    [eventId, org.id, f.name, f.date, f.goal, f.venue, f.cta],
  );
  redirect(`/events/${eventId}`);
}

export async function generateEventReport(eventId: string) {
  const org = await requireOrganizer();
  const owns = await one("SELECT 1 FROM events WHERE id = $1 AND organizer_id = $2", [eventId, org.id]);
  if (!owns) redirect("/dashboard");
  let reportId: string;
  try {
    const { generateReport } = await import("@/lib/reports");
    reportId = await generateReport(eventId);
  } catch (e) {
    console.error("generateEventReport failed", e);
    redirect(`/events/${eventId}/report?error=generate`);
  }
  redirect(`/events/${eventId}/report?report=${reportId}`);
}

// ---- Demo controls for the post-event flow ----

async function ownEvent(eventId: string) {
  const org = await requireOrganizer();
  const ev = await one<{ join_code: string }>("SELECT join_code FROM events WHERE id = $1 AND organizer_id = $2", [eventId, org.id]);
  if (!ev) redirect("/dashboard");
  return ev;
}

/** Push: ask Keiki to run a turn in each attendee's conversation so the agent sends what's queued. */
async function pushToAttendees(eventId: string, code: string, why: string) {
  const { noticeEventAttendees } = await import("@/lib/keiki");
  const results = await noticeEventAttendees(eventId, code, why);
  return `${results.filter((r) => r.ok).length}/${results.length}`;
}

/** Demo: end the event now. Attendees' background checks then send the closing message (thanks + CTA). */
export async function endEventNow(eventId: string) {
  const ev = await ownEvent(eventId);
  await one("UPDATE events SET ended_at = COALESCE(ended_at, now()) WHERE id = $1", [eventId]);
  const pushed = await pushToAttendees(eventId, ev.join_code, "the event just ended");
  redirect(`/events/${eventId}?demo=ended&pushed=${pushed}`);
}

/** Demo: jump to "the morning after". Background checks then send the recap with the contact-swap offer. */
export async function startMorningAfterNow(eventId: string) {
  const ev = await ownEvent(eventId);
  await one("UPDATE events SET ended_at = COALESCE(ended_at, now()), morning_after_at = now() WHERE id = $1", [eventId]);
  const pushed = await pushToAttendees(eventId, ev.join_code, "it's the morning after the event");
  redirect(`/events/${eventId}?demo=morning&pushed=${pushed}`);
}

/** Demo: put the event back to "live" so the post-event flow can be shown again. Keeps all data. */
export async function resetPostEventDemo(eventId: string) {
  await ownEvent(eventId);
  await one("UPDATE events SET ended_at = NULL, morning_after_at = NULL WHERE id = $1", [eventId]);
  await one("UPDATE event_attendees SET closing_sent_at = NULL, recap_sent_at = NULL WHERE event_id = $1", [eventId]);
  redirect(`/events/${eventId}?demo=reset`);
}
