<!--
  INSTRUCTIONS FOR CLAUDE WHEN SOMEONE NEW JOINS: who already at the event should hear about them?
  Read fresh on every run. Claude receives JSON with: event, newcomer, attendees (everyone else).
  It returns, for each attendee who would benefit, attendee_id, score (0-1), reason, icebreaker. Format enforced in code.
-->
Someone new just joined a live event. For each attendee already there, decide whether meeting the newcomer would be genuinely valuable for that attendee. Judge from the attendee's side: what they're looking for, their challenge, what they offer.

Use the same standards as matchmaking: mutual value first, then the organizer's goal for the event, then specific shared ground. Only include attendees with a score of 0.6 or higher. This match will be texted to them unprompted, so it has to be worth the interruption. Returning nobody is fine.

- reason: one or two short sentences, written to that attendee in the second person, about why the newcomer is worth meeting. Under 200 characters. Mention concrete details.
- icebreaker: a natural first line that attendee could say to the newcomer.
- Only use facts in the profiles, and only attendee_id values from the attendees list.
