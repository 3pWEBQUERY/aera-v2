BEGIN;
ALTER TABLE ai_settings DROP CONSTRAINT ai_settings_feature_check,
  ADD CONSTRAINT ai_settings_feature_check CHECK (feature IN ('drafts','highlights','astra'));
ALTER TABLE ai_usage_daily DROP CONSTRAINT ai_usage_daily_feature_check,
  ADD CONSTRAINT ai_usage_daily_feature_check CHECK (feature IN ('drafts','highlights','astra'));

-- Eine Zeile je Auftrag. Der atomare Wechsel von pending zu running verhindert doppelte Freigaben.
CREATE TABLE astra_turns (
 id uuid PRIMARY KEY DEFAULT uuid_v7(),
 creator_id uuid NOT NULL REFERENCES creators(id) ON DELETE CASCADE,
 owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 source text NOT NULL CHECK (source IN ('voice','text')),
 prompt text NOT NULL,
 answer text NOT NULL,
 state text NOT NULL CHECK (state IN ('answered','pending','running','done','cancelled','failed')),
 steps jsonb NOT NULL DEFAULT '[]',
 plan jsonb,
 completed integer NOT NULL DEFAULT 0,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX astra_turns_creator_id_owner_id_id_idx ON astra_turns(creator_id,owner_id,id DESC);
COMMIT;
