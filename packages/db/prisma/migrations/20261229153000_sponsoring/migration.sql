BEGIN;
ALTER TABLE creator_ecosystems ADD COLUMN show_audience boolean NOT NULL DEFAULT false;
ALTER TABLE brand_campaigns
  ADD COLUMN months integer NOT NULL DEFAULT 1 CHECK (months BETWEEN 1 AND 12),
  ADD COLUMN exclusive boolean NOT NULL DEFAULT false,
  ADD COLUMN destination text CHECK (length(destination) <= 500 AND destination LIKE 'https://%');
CREATE TABLE brand_followups (
  proposal_id uuid NOT NULL REFERENCES brand_proposals(id) ON DELETE CASCADE,
  period integer NOT NULL CHECK (period BETWEEN 2 AND 12),
  request_id uuid NOT NULL UNIQUE REFERENCES requests(id) ON DELETE RESTRICT,
  PRIMARY KEY (proposal_id,period)
);
ALTER TABLE episode_partners
  ADD COLUMN impressions integer NOT NULL DEFAULT 0,
  ADD COLUMN clicks integer NOT NULL DEFAULT 0;
COMMIT;
