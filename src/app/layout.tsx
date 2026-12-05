import type { Metadata } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import { TopBar } from "@/components/TopBar";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({ subsets: ["latin"], variable: "--font-jakarta" });

export const metadata: Metadata = {
  title: "EventBoost",
  description: "An agent that connects your attendees with the best people in the room.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={jakarta.variable}>
      <body>
        <TopBar />
        {children}
      </body>
    </html>
  );
}
