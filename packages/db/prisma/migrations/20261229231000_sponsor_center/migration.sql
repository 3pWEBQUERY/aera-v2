BEGIN;

-- Keep the revision after clearing a plan, so a stale device cannot restore deleted data.
CREATE TABLE sponsor_plans (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  plan jsonb CHECK (jsonb_typeof(plan) = 'object'),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE sponsor_milestones (
  id uuid PRIMARY KEY DEFAULT uuid_v7(),
  proposal_id uuid NOT NULL REFERENCES brand_proposals(id) ON DELETE CASCADE,
  creator_side boolean NOT NULL,
  day date NOT NULL,
  title text NOT NULL CHECK (length(title) BETWEEN 1 AND 120),
  done boolean NOT NULL DEFAULT false,
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0)
);
CREATE INDEX sponsor_milestones_proposal_id_day_idx ON sponsor_milestones(proposal_id, day);

-- An explicit checkout intent. Only a paid request can become the actual order.
CREATE TABLE sponsor_bookings (
  request_id uuid PRIMARY KEY REFERENCES requests(id) ON DELETE CASCADE,
  proposal_id uuid NOT NULL REFERENCES brand_proposals(id) ON DELETE CASCADE,
  period integer NOT NULL CHECK (period BETWEEN 1 AND 12)
);
CREATE INDEX sponsor_bookings_proposal_id_period_idx ON sponsor_bookings(proposal_id, period);

-- Existing placements never disclose revenue to a brand without the creator's consent.
ALTER TABLE episode_partners ADD COLUMN share_sales boolean NOT NULL DEFAULT false;

COMMIT;
