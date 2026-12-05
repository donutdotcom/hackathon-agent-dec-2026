import Link from "next/link";
import { requireOrganizer } from "@/lib/session";

export default async function WelcomePage() {
  const org = await requireOrganizer();
  return (
    <main>
      {org.has_logo && <img src={`/api/organizers/${org.id}/logo`} alt={`${org.company_name} logo`} height={64} />}
      <h1>Welcome, {org.company_name}!</h1>
      <p>Your free trial is active. During the trial you can create unlimited events.</p>
      <p><Link href="/events/new">Create your first event</Link></p>
      <p><Link href="/dashboard">Go to dashboard</Link></p>
    </main>
  );
}
