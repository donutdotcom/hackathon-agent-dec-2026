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
