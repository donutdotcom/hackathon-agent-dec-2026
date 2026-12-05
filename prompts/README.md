# The agent's brain

Every instruction that shapes how the agent behaves lives in this folder, as plain text.
Edit the words, save, and push the change live as described below. You don't need to touch code.

Lines between `<!--` and `-->` are notes for humans. They're stripped before the text reaches a model.

| File | What it controls | Read by | How a change goes live |
|---|---|---|---|
| `agent.md` | The texting agent's personality, conversation flow and rules | Keiki agent (system prompt) | Sync to Keiki (see below) |
| `tools/*.md` | When and why the agent uses each tool | Keiki agent | Sync to Keiki |
| `matchmaker.md` | How Claude picks the best people to meet and writes the intros | Claude API, from our server | Instantly: it's read on every match |
| `join-message.txt` | The text pre-filled when someone scans the event QR code | Event page | Instantly: refresh the page |
| `matchmaker-reverse.md` | Who already at the event should hear about a newcomer (two-way matching) | Claude API, from our server | Instantly |
| `event-report.md` | The organizer's post-event insight report | Claude API, from our server | Instantly |
| `messages/*.txt` | Texts sent word for word in the background: match updates, closing thank-you and CTA, morning-after recap, contact swaps | Our server; the agent sends them as-is | Instantly |

Agent settings (model, reasoning effort, history length, features) are in `keiki/agent.json`.

## Syncing to Keiki

`npm run keiki:bundle` builds `keiki/.bundle.json` from these files: prompt, tool descriptions, tool code and agent settings.
For now, ask Claude Code to "sync the agent to Keiki". It pushes the bundle through the Keiki connector.
Once we have a Keiki API key, a script can do it in one command.

## Placeholders

- `join-message.txt`: `{event_name}`, `{event_code}`. Keiki's routing code `(K-XXXXXX)` is added automatically. Don't add it here.
- `agent.md` and `matchmaker.md` take no placeholders. Event details reach the agent through tool results.
