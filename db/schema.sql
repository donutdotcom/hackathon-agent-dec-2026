-- Idempotent schema. Run with `npm run db:migrate`.
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Event organizers (EO). Free trial plan, unlimited for now.
CREATE TABLE IF NOT EXISTS organizers (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email         text NOT NULL UNIQUE,
  company_name  text NOT NULL,
  logo          bytea,              -- stored in DB so it works on Vercel (no writable disk)
  logo_mime     text,
  plan          text NOT NULL DEFAULT 'free_trial',
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS events (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organizer_id  uuid NOT NULL REFERENCES organizers(id) ON DELETE CASCADE,
  name          text NOT NULL,
  event_date    date NOT NULL,
  company_goal  varchar(500),
  venue         text NOT NULL,      -- address or software (e.g. "Zoom")
  join_code     text NOT NULL UNIQUE, -- what attendees text the Keiki agent, e.g. K-EYGVDN
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS events_organizer_idx ON events(organizer_id);

-- Attendees (AT). One person, across events.
CREATE TABLE IF NOT EXISTS attendees (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name          text,
  headline      text,               -- role / company
  bio           text,
  interests     text[] NOT NULL DEFAULT '{}',
  looking_for   text,               -- who they want to meet
  profile       jsonb NOT NULL DEFAULT '{}'::jsonb, -- anything else the agent learns
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);

-- Identifiers that point to an attendee: phone first (Keiki), email/telegram/etc later.
CREATE TABLE IF NOT EXISTS attendee_identities (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  attendee_id   uuid NOT NULL REFERENCES attendees(id) ON DELETE CASCADE,
  kind          text NOT NULL,      -- phone | email | telegram | other
  value         text NOT NULL,      -- normalized (E.164 phone, lowercase email, ...)
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (kind, value)
);
CREATE INDEX IF NOT EXISTS attendee_identities_attendee_idx ON attendee_identities(attendee_id);

CREATE TABLE IF NOT EXISTS event_attendees (
  event_id      uuid NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  attendee_id   uuid NOT NULL REFERENCES attendees(id) ON DELETE CASCADE,
  goals         text,               -- what they want out of this specific event
  joined_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (event_id, attendee_id)
);

-- Suggestions produced by Claude.
CREATE TABLE IF NOT EXISTS matches (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id             uuid NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  attendee_id          uuid NOT NULL REFERENCES attendees(id) ON DELETE CASCADE,
  matched_attendee_id  uuid NOT NULL REFERENCES attendees(id) ON DELETE CASCADE,
  score                real NOT NULL,
  reason               text NOT NULL,
  icebreaker           text,
  created_at           timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS matches_event_attendee_idx ON matches(event_id, attendee_id);

-- Event codes moved from K-XXXXXX to EV-XXXXXX so they can't be confused with Keiki's
-- own K-XXXXXX agent routing codes on the shared line.
UPDATE events SET join_code = 'EV-' || substr(join_code, 3) WHERE join_code LIKE 'K-%';

-- Post-event call to action: what the organizer wants to ask or tell attendees once the event is over
-- (e.g. a feedback question, a demo link, or just a thank-you). Optional.
ALTER TABLE events ADD COLUMN IF NOT EXISTS post_event_cta varchar(500);
-- The attendee's answer to that CTA, if it was a question.
ALTER TABLE event_attendees ADD COLUMN IF NOT EXISTS cta_response text;
ALTER TABLE event_attendees ADD COLUMN IF NOT EXISTS cta_responded_at timestamptz;

-- ---------------------------------------------------------------------------
-- Data retention for insights and reports. Nothing here is ever updated or deleted.
-- ---------------------------------------------------------------------------

-- Every call the Keiki agent makes to our API, with its full input: a permanent history of
-- what the agent learned and when (profiles are overwritten, this log is not).
CREATE TABLE IF NOT EXISTS agent_activity (
  id           bigserial PRIMARY KEY,
  action       text NOT NULL,          -- save_profile | find_matches | get_profile
  identity     text NOT NULL,          -- as Keiki sent it
  attendee_id  uuid REFERENCES attendees(id) ON DELETE SET NULL,
  event_id     uuid REFERENCES events(id) ON DELETE SET NULL,
  input        jsonb NOT NULL,
  result       jsonb,                  -- small summary of what we returned
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS agent_activity_event_idx ON agent_activity(event_id, created_at);
CREATE INDEX IF NOT EXISTS agent_activity_attendee_idx ON agent_activity(attendee_id, created_at);

-- Full conversation transcripts copied from Keiki (one row per message).
CREATE TABLE IF NOT EXISTS conversation_messages (
  id                 bigserial PRIMARY KEY,
  keiki_message_id   text NOT NULL UNIQUE,
  identity           text NOT NULL,     -- the attendee's phone / email / tg id
  attendee_id        uuid REFERENCES attendees(id) ON DELETE SET NULL,
  direction          text NOT NULL,     -- inbound (attendee) | outbound (agent)
  content            text NOT NULL,
  sent_at            timestamptz NOT NULL,
  imported_at        timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS conversation_messages_attendee_idx ON conversation_messages(attendee_id, sent_at);

-- Claude-written insight reports for organizers. Each generation is kept.
CREATE TABLE IF NOT EXISTS event_reports (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id    uuid NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  metrics     jsonb NOT NULL,   -- numbers at generation time
  insights    jsonb NOT NULL,   -- Claude's structured output
  model       text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS event_reports_event_idx ON event_reports(event_id, created_at DESC);

-- Two-way matching and proactive match texts.
-- source: 'requested' (the attendee asked) or 'reverse' (someone new joined who's a good fit for them).
ALTER TABLE matches ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'requested';
-- When the agent told the attendee about this match (null = not delivered yet).
ALTER TABLE matches ADD COLUMN IF NOT EXISTS delivered_at timestamptz;
UPDATE matches SET delivered_at = created_at WHERE source = 'requested' AND delivered_at IS NULL;

-- ---------------------------------------------------------------------------
-- Post-event flow (with demo controls)
-- ---------------------------------------------------------------------------
-- ended_at: set by "End event now" (demo) — otherwise the event ends when its date passes.
ALTER TABLE events ADD COLUMN IF NOT EXISTS ended_at timestamptz;
-- morning_after_at: set by "Start the morning after now" (demo) — otherwise 09:00 the day after the event.
ALTER TABLE events ADD COLUMN IF NOT EXISTS morning_after_at timestamptz;

-- Per attendee: when the closing message (thanks + CTA) and the morning-after recap went out.
ALTER TABLE event_attendees ADD COLUMN IF NOT EXISTS closing_sent_at timestamptz;
ALTER TABLE event_attendees ADD COLUMN IF NOT EXISTS recap_sent_at timestamptz;

-- "Want to swap contacts?" — a contact is shared only when both people said yes.
CREATE TABLE IF NOT EXISTS contact_swaps (
  event_id      uuid NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  requester_id  uuid NOT NULL REFERENCES attendees(id) ON DELETE CASCADE,
  target_id     uuid NOT NULL REFERENCES attendees(id) ON DELETE CASCADE,
  created_at    timestamptz NOT NULL DEFAULT now(),
  notified_at   timestamptz,          -- when the requester was told the swap is mutual
  PRIMARY KEY (event_id, requester_id, target_id)
);

-- One definition of an event's phase, used everywhere.
CREATE OR REPLACE FUNCTION event_status(p_event_date date, p_ended_at timestamptz) RETURNS text
LANGUAGE sql STABLE AS $$
  SELECT CASE
    WHEN p_ended_at IS NOT NULL OR p_event_date < current_date THEN 'ended'
    WHEN p_event_date = current_date THEN 'today'
    ELSE 'upcoming' END
$$;

CREATE OR REPLACE FUNCTION morning_after_ready(p_event_date date, p_morning_after_at timestamptz) RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT COALESCE(p_morning_after_at, (p_event_date + 1) + time '09:00') <= now()
$$;
