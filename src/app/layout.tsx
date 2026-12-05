import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "EventBoost",
  description: "An agent that connects your attendees with the best people in the room.",
};

// Plain HTML on purpose — design comes later.
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
