import Link from "next/link";
import { getOrganizerId } from "@/lib/session";
import { one } from "@/lib/db";
import { logout } from "@/app/actions";

type Org = { id: string; email: string; company_name: string; plan: string; has_logo: boolean };

export async function TopBar() {
  const id = await getOrganizerId();
  const org = id
    ? await one<Org>(
        "SELECT id, email, company_name, plan, logo IS NOT NULL AS has_logo FROM organizers WHERE id = $1",
        [id],
      )
    : null;

  return (
    <header className="topbar">
      <div className="container topbar-inner">
        <Link href={org ? "/dashboard" : "/"} className="brand">
          <span className="brand-mark" aria-hidden />
          EventBoost
        </Link>
        <nav className="nav">
          {org ? (
            <>
              <Link href="/dashboard">Events</Link>
              <details className="avatar-menu">
                <summary aria-label="Account menu">
                  <span className="avatar">
                    {org.has_logo ? (
                      <img src={`/api/organizers/${org.id}/logo`} alt="" />
                    ) : (
                      org.company_name.slice(0, 1).toUpperCase()
                    )}
                  </span>
                </summary>
                <div className="menu">
                  <div className="menu-head">
                    <strong>{org.company_name}</strong>
                    <span className="faint">{org.email}</span>
                    <div className="faint">{org.plan === "free_trial" ? "Free trial (unlimited)" : org.plan}</div>
                  </div>
                  <Link href="/events/new">New event</Link>
                  <form action={logout}>
                    <button type="submit">Log out</button>
                  </form>
                </div>
              </details>
            </>
          ) : (
            <>
              <Link href="/login">Log in</Link>
              <Link href="/signup" className="btn btn-primary btn-sm">
                Start free trial
              </Link>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}
