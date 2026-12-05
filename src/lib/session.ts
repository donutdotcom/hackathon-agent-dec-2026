import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { one } from "./db";

// Loose hackathon auth: signed cookie holding the organizer id. No passwords yet.
const COOKIE = "eo_session";

function sign(value: string) {
  const secret = process.env.SESSION_SECRET;
  if (!secret) throw new Error("SESSION_SECRET is not set");
  return createHmac("sha256", secret).update(value).digest("hex");
}

export async function setSession(organizerId: string) {
  (await cookies()).set(COOKIE, `${organizerId}.${sign(organizerId)}`, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
}

export async function clearSession() {
  (await cookies()).delete(COOKIE);
}

export async function getOrganizerId(): Promise<string | null> {
  const raw = (await cookies()).get(COOKIE)?.value;
  if (!raw) return null;
  const [id, sig] = raw.split(".");
  if (!id || !sig) return null;
  const expected = Buffer.from(sign(id));
  const given = Buffer.from(sig);
  return expected.length === given.length && timingSafeEqual(expected, given) ? id : null;
}

export type Organizer = { id: string; email: string; company_name: string; plan: string; has_logo: boolean };

export async function requireOrganizer(): Promise<Organizer> {
  const id = await getOrganizerId();
  const org = id
    ? await one<Organizer>(
        "SELECT id, email, company_name, plan, logo IS NOT NULL AS has_logo FROM organizers WHERE id = $1",
        [id],
      )
    : null;
  if (!org) redirect("/login");
  return org;
}
