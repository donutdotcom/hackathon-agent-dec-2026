import Link from "next/link";
import { requireOrganizer } from "@/lib/session";

export default async function WelcomePage() {
  const org = await requireOrganizer();
  return (
    <main className="auth">
      <div className="auth-card">
        <div className="card stack" style={{ textAlign: "center", alignItems: "center" }}>
          {org.has_logo && <img src={`/api/organizers/${org.id}/logo`} alt={`${org.company_name} logo`} height={64} />}
          <h1>Welcome, {org.company_name}!</h1>
          <p className="muted">Your free trial is active. You can create as many events as you like.</p>
          <Link href="/events/new" className="btn btn-primary btn-block">Create your first event</Link>
          <Link href="/dashboard">Go to your events</Link>
        </div>
      </div>
    </main>
  );
}
