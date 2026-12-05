import Link from "next/link";
import { login } from "../actions";

const ERRORS: Record<string, string> = {
  notfound: "No account with that email.",
  exists: "That email already has an account — log in instead.",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <main>
      <h1>Log in</h1>
      {error && <p role="alert">{ERRORS[error] ?? "Something went wrong."}</p>}
      <form action={login}>
        <p>
          <label>Email<br /><input type="email" name="email" required /></label>
        </p>
        <button type="submit">Log in</button>
      </form>
      <p>New here? <Link href="/signup">Start your free trial</Link></p>
    </main>
  );
}
