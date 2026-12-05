import Link from "next/link";
import { signup } from "../actions";

const ERRORS: Record<string, string> = {
  missing: "Email and company name are required.",
  logo: "Logo must be an image under 2 MB.",
};

export default async function SignupPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <main>
      <h1>Start your free trial</h1>
      {error && <p role="alert">{ERRORS[error] ?? "Something went wrong."}</p>}
      <form action={signup}>
        <p>
          <label>Email<br /><input type="email" name="email" required /></label>
        </p>
        <p>
          <label>Company name<br /><input type="text" name="company_name" required /></label>
        </p>
        <p>
          <label>Logo<br /><input type="file" name="logo" accept="image/*" /></label>
        </p>
        <button type="submit">Create account</button>
      </form>
      <p>Already have an account? <Link href="/login">Log in</Link></p>
    </main>
  );
}
