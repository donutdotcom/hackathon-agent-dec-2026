# Gatsby (hackathon, formerly EventBoost)

SaaS for event organizers (EO): give attendees (AT) a Keiki agent that texts with them, learns who they are, and uses Claude to connect them with the best people in the room.

Stack: Next.js 16 (App Router, TypeScript) · Postgres (`pg`) · Claude API (`@anthropic-ai/sdk`) · Keiki agent · Vercel (later). The UI is plain HTML on purpose; design comes later.

## Run locally

```bash
npm install
cp .env.example .env        # then fill in ANTHROPIC_API_KEY (or run `ant auth login`)
npm run db:create           # createdb event_boost (Postgres.app)
npm run db:migrate          # applies db/schema.sql (idempotent)
npm run dev                 # http://localhost:3000
```

`.env` is gitignored. Never commit it.

## What's here

| Path | What |
|---|---|
| `src/app/signup`, `login`, `welcome`, `dashboard` | EO onboarding: email + company name + logo → free trial (unlimited) |
| `src/app/events/new`, `events/[id]` | Create events (name, date, company goal ≤500 chars, venue) and see who joined |
| `src/app/actions.ts` | Server actions (signup, login, logout, createEvent) |
| `src/app/api/keiki/*` | Endpoints the Keiki agent's tools call (auth: `x-keiki-secret` header) |
| `src/lib/matching.ts` | Claude matchmaking (structured output, saved to the `matches` table) |
| `src/lib/identity.ts` | Normalizes Keiki identities: phone (E.164) / email / `tg:` |
| `db/schema.sql` | organizers, events, attendees, attendee_identities, event_attendees, matches |
| `keiki/` | Draft tool sources + system prompt to install on the Keiki agent |

Auth is deliberately loose: login is by email only, with a signed session cookie. Replace it before real users arrive.

## Data model notes

- An **attendee** is one person across events. **attendee_identities** maps `(kind, value)` to an attendee, so phone works now and email/telegram can be attached later without schema changes.
- **events.join_code** (`K-XXXXXX`) is what an attendee texts the agent to join an event.
- Organizer logos are stored as `bytea` in Postgres, which works on Vercel (no writable disk). Move them to Blob/S3 later if needed.

## Keiki integration

Agent: `Event Agent` (`84d1d50e-3197-477d-9314-ca252a66c774`). Today it has no phone line, tools, webhooks or secrets, and its system prompt is a placeholder.

What the Keiki API (via MCP) lets us do:

- **Authored tools.** We write `async function run(input, ctx)` in JS; it runs in Keiki's cloud and the agent calls it mid-conversation. **This is the main hook:** tools call our `/api/keiki/*` routes to save profiles and get matches. Flow: save as draft → test → enable. Keiki can also write and test a tool for us (`build_tool`).
- **Agent config:** system prompt, model, features (memory, loops, contact cards, group chats, escalation…).
- **Outbound texts:** `POST /agents/:id/conversations` opens an iMessage thread from one of the agent's lines. It needs a line, and a contact who hasn't replied gets at most 2 messages.
- **Read conversations:** threads by identity (phone/email/`tg:`), messages, sentiment.
- **Webhooks** for message delivered/read/failed and participant joined/left.
- **Org secrets:** encrypted values the tools/sandbox can use, e.g. our base URL and shared secret.
- **API gateway:** call the agent as an OpenAI/Anthropic-compatible model. Currently off.
- **A2A:** let other agents call it. Currently off.
- **Agent groups:** agents asking each other.

Wiring plan:

1. Expose the app publicly (ngrok now, Vercel later). Keiki tools can't reach `localhost`.
2. Store `EVENTBOOST_BASE_URL` and `EVENTBOOST_TOOL_SECRET` (= our `KEIKI_TOOL_SECRET`) as Keiki secrets.
3. Install `keiki/tools/save_attendee_profile.js` and `find_matches.js` with the schemas in `keiki/tools/schemas.json`. Test them, then enable.
4. Replace the agent's system prompt with `keiki/system-prompt.md`.
5. Attach a phone line so attendees can text it.

Still unverified: what `ctx` exposes inside a tool (sender identity, secrets). The drafts guess `ctx.contact.phone` / `ctx.secrets`; check this on the first test run.
