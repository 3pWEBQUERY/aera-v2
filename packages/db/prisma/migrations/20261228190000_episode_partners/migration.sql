-- One placement per paid collaboration, one partner per episode. No change to payment or delivery.
CREATE TABLE episode_partners (
  proposal_id uuid PRIMARY KEY REFERENCES brand_proposals(id) ON DELETE CASCADE,
  episode_id uuid NOT NULL UNIQUE REFERENCES creator_episodes(id) ON DELETE CASCADE,
  proposed_at timestamptz NOT NULL DEFAULT now(),
  approved_at timestamptz
);
