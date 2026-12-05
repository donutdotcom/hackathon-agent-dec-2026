import Link from "next/link";
import { signup } from "../actions";

const ERRORS: Record<string, string> = {
  missing: "Email and company name are required.",
  logo: "Logo must be an image under 2 MB.",
};

export default async function SignupPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <main className="auth">
      <div className="auth-card">
        <div className="card stack">
          <div>
            <h1>Start your free trial</h1>
            <p className="muted">Unlimited events while you try it out.</p>
          </div>
          {error && <p role="alert" className="alert">{ERRORS[error] ?? "Something went wrong."}</p>}
          <form action={signup} className="form">
            <label className="field">
              <span className="field-label">Email</span>
              <input type="email" name="email" required autoComplete="email" />
            </label>
            <label className="field">
              <span className="field-label">Company name</span>
              <input type="text" name="company_name" required autoComplete="organization" />
            </label>
            <label className="field">
              <span className="field-label">Logo <span className="faint">(optional)</span></span>
              <input type="file" name="logo" accept="image/*" />
              <span className="field-hint">Shown on your events. PNG or SVG under 2 MB works best.</span>
            </label>
            <button type="submit" className="btn btn-primary btn-block">Create account</button>
          </form>
        </div>
        <p className="auth-foot">Already have an account? <Link href="/login">Log in</Link></p>
      </div>
    </main>
  );
}
