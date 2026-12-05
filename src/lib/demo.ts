// Hackathon demo helpers. DEMO_MODE=true lets the morning-after recap fall back to sample people
// when an attendee had no real matches, so the post-event flow can be shown end to end.
export const DEMO_MODE = process.env.DEMO_MODE === "true";

export type MockPerson = { mock: true; id: string; name: string; headline: string; contact_name: string; contact: string };

export const MOCK_PEOPLE: MockPerson[] = [
  { mock: true, id: "mock-priya", name: "Priya", headline: "product lead in Toronto (AI at work)", contact_name: "Priya S.", contact: "(604) 555-0142" },
  { mock: true, id: "mock-marco", name: "Marco", headline: "founder of a remote-first studio", contact_name: "Marco D.", contact: "(604) 555-0178" },
];
