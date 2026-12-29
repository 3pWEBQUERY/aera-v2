BEGIN;
CREATE TABLE ai_settings (
  feature text PRIMARY KEY CHECK (feature IN ('drafts', 'highlights')),
  model text NOT NULL CHECK (length(model) BETWEEN 1 AND 128),
  enabled boolean NOT NULL,
  daily_limit integer CHECK (daily_limit BETWEEN 1 AND 1000000),
  revision integer NOT NULL CHECK (revision > 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Nur anonyme Summen. Token für Cache und Reasoning sind Teilmengen der Ein- bzw. Ausgabe.
CREATE TABLE ai_usage_daily (
  day date NOT NULL,
  feature text NOT NULL CHECK (feature IN ('drafts', 'highlights')),
  model text NOT NULL CHECK (length(model) BETWEEN 1 AND 128),
  requests integer NOT NULL DEFAULT 0,
  succeeded integer NOT NULL DEFAULT 0,
  failed integer NOT NULL DEFAULT 0,
  measured integer NOT NULL DEFAULT 0,
  input_tokens bigint NOT NULL DEFAULT 0,
  cached_tokens bigint NOT NULL DEFAULT 0,
  output_tokens bigint NOT NULL DEFAULT 0,
  reasoning_tokens bigint NOT NULL DEFAULT 0,
  PRIMARY KEY (day, feature, model),
  CHECK (succeeded + failed <= requests AND measured <= succeeded + failed)
);
COMMIT;
