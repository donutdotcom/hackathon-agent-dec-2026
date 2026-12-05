import Link from "next/link";
import { login } from "../actions";

const ERRORS: Record<string, string> = {
  notfound: "No account with that email.",
  exists: "That email already has an account. Log in instead.",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <main className="auth">
      <div className="auth-card">
        <div className="card stack">
          <div>
            <h1>Log in</h1>
            <p className="muted">Welcome back. Enter the email you signed up with.</p>
          </div>
          {error && <p role="alert" className="alert">{ERRORS[error] ?? "Something went wrong."}</p>}
          <form action={login} className="form">
            <label className="field">
              <span className="field-label">Email</span>
              <input type="email" name="email" required autoComplete="email" />
            </label>
            <button type="submit" className="btn btn-primary btn-block">Log in</button>
          </form>
        </div>
        <p className="auth-foot">New here? <Link href="/signup">Start your free trial</Link></p>
      </div>
    </main>
  );
}
