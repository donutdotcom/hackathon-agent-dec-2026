import Link from "next/link";
import { getOrganizerId } from "@/lib/session";

const STEPS = [
  { title: "Create your event", body: "Add the date, the venue and what you want people to get out of it." },
  { title: "Put one code on screen", body: "Attendees scan a QR code and text the event agent. No app to install." },
  { title: "The agent makes the intros", body: "It learns who each person is and connects them with the best people in the room." },
];

export default async function Home() {
  const signedIn = Boolean(await getOrganizerId());
  return (
    <main className="container">
      <section className="hero">
        <h1>Help every attendee meet the right people.</h1>
        <p className="lead">
          EventBoost gives your attendees an agent they text with. It learns who they are and introduces them to the
          people at your event most worth meeting.
        </p>
        <div className="row">
          {signedIn ? (
            <Link href="/dashboard" className="btn btn-primary">Go to your events</Link>
          ) : (
            <>
              <Link href="/signup" className="btn btn-primary">Start your free trial</Link>
              <Link href="/login" className="btn">Log in</Link>
            </>
          )}
        </div>
      </section>
      <section className="steps">
        {STEPS.map((s, i) => (
          <div key={s.title} className="card step">
            <div className="step-num">{i + 1}</div>
            <h3>{s.title}</h3>
            <p className="muted">{s.body}</p>
          </div>
        ))}
      </section>
    </main>
  );
}
