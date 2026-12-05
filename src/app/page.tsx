import Link from "next/link";
import { getOrganizerId } from "@/lib/session";

export default async function Home() {
  const signedIn = Boolean(await getOrganizerId());
  return (
    <main>
      <h1>EventBoost</h1>
      <p>Give your attendees an agent that connects them with the best people in the room.</p>
      {signedIn ? (
        <p><Link href="/dashboard">Go to your dashboard</Link></p>
      ) : (
        <ul>
          <li><Link href="/signup">Start your free trial</Link></li>
          <li><Link href="/login">Log in</Link></li>
        </ul>
      )}
    </main>
  );
}
