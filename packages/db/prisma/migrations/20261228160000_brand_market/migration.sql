BEGIN;
CREATE TABLE brand_campaigns (
  id uuid PRIMARY KEY DEFAULT uuid_v7(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  brand text NOT NULL,
  title text NOT NULL,
  field text NOT NULL,
  brief text NOT NULL,
  deliverables text NOT NULL,
  rights text NOT NULL,
  currency text NOT NULL CHECK(currency IN ('CHF','EUR','USD')),
  budget integer NOT NULL CHECK(budget BETWEEN 1 AND 99999999),
  deadline date NOT NULL,
  state text NOT NULL DEFAULT 'draft' CHECK(state IN ('draft','open','closed','archived','hidden')),
  revision integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX brand_campaigns_user_id_updated_at_idx ON brand_campaigns(user_id,updated_at);
CREATE INDEX brand_campaigns_state_deadline_id_idx ON brand_campaigns(state,deadline,id);

CREATE TABLE brand_proposals (
  id uuid PRIMARY KEY DEFAULT uuid_v7(),
  campaign_id uuid NOT NULL REFERENCES brand_campaigns(id) ON DELETE CASCADE,
  creator_id uuid NOT NULL REFERENCES creators(id) ON DELETE CASCADE,
  package_id uuid NOT NULL,
  package_title text NOT NULL,
  days integer NOT NULL CHECK(days BETWEEN 1 AND 30),
  amount integer NOT NULL CHECK(amount BETWEEN 1 AND 99999999),
  pitch text NOT NULL,
  state text NOT NULL DEFAULT 'submitted' CHECK(state IN ('submitted','shortlisted','selected','declined','withdrawn','ordered')),
  revision integer NOT NULL DEFAULT 1,
  new_for_brand boolean NOT NULL DEFAULT true,
  new_for_creator boolean NOT NULL DEFAULT false,
  selected_at timestamptz,
  request_id uuid UNIQUE REFERENCES requests(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(campaign_id,creator_id),
  CHECK ((state='ordered')=(request_id IS NOT NULL))
);
CREATE INDEX brand_proposals_creator_id_updated_at_idx ON brand_proposals(creator_id,updated_at);
CREATE TABLE brand_notes (
  id uuid PRIMARY KEY DEFAULT uuid_v7(),
  proposal_id uuid NOT NULL REFERENCES brand_proposals(id) ON DELETE CASCADE,
  from_brand boolean NOT NULL,
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX brand_notes_proposal_id_id_idx ON brand_notes(proposal_id,id);
CREATE TABLE brand_reports (
  campaign_id uuid NOT NULL REFERENCES brand_campaigns(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  PRIMARY KEY(campaign_id,user_id)
);
COMMIT;
