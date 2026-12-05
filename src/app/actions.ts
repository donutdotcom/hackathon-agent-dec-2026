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

export async function createEvent(formData: FormData) {
  const org = await requireOrganizer();
  const name = String(formData.get("name") ?? "").trim();
  const date = String(formData.get("event_date") ?? "");
  const goal = String(formData.get("company_goal") ?? "").trim().slice(0, 500);
  const venue = String(formData.get("venue") ?? "").trim();
  if (!name || !date || !venue) redirect("/events/new?error=missing");

  // Retry on the (unlikely) join-code collision.
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const ev = await one<{ id: string }>(
        `INSERT INTO events (organizer_id, name, event_date, company_goal, venue, join_code)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
        [org.id, name, date, goal || null, venue, newJoinCode()],
      );
      redirect(`/events/${ev!.id}`);
    } catch (e) {
      if ((e as { code?: string }).code !== "23505") throw e;
    }
  }
  throw new Error("could not allocate a join code");
}
