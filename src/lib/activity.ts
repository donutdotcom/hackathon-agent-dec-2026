import { query } from "./db";

/** Append-only log of everything the Keiki agent sends us. Never throws: logging must not break the agent. */
export async function logActivity(entry: {
  action: "save_profile" | "find_matches" | "get_profile" | "check_updates" | "swap_contacts";
  identity: string;
  attendeeId?: string | null;
  eventId?: string | null;
  input: unknown;
  result?: unknown;
}) {
  try {
    await query(
      `INSERT INTO agent_activity (action, identity, attendee_id, event_id, input, result)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        entry.action,
        entry.identity,
        entry.attendeeId ?? null,
        entry.eventId ?? null,
        JSON.stringify(entry.input ?? {}),
        entry.result === undefined ? null : JSON.stringify(entry.result),
      ],
    );
  } catch (e) {
    console.error("logActivity failed", e);
  }
}
