BEGIN;

-- USD in Milliardsteln. Jede neue Anfrage wird vor dem Addieren bepreist.
ALTER TABLE ai_usage_daily
  ADD COLUMN priced integer NOT NULL DEFAULT 0,
  ADD COLUMN usd_nano bigint NOT NULL DEFAULT 0,
  ADD COLUMN cache_write_tokens bigint NOT NULL DEFAULT 0,
  ADD CONSTRAINT ai_usage_cost_check CHECK (
    priced BETWEEN 0 AND measured AND usd_nano >= 0 AND cache_write_tokens >= 0
  );

-- Historische Astra-Kurzaufrufe unterhalb der Mindestlänge für Prompt-Caching.
-- Bei grösseren alten Summen fehlen die Grenzen der Aufrufe und die Cache-Schreibwerte.
UPDATE ai_usage_daily
SET priced = measured, usd_nano = input_tokens * 8000 + output_tokens * 40000
WHERE model = 'gpt-6.3-astra' AND measured > 0 AND cached_tokens = 0
  AND input_tokens BETWEEN 0 AND 1023 AND output_tokens BETWEEN 0 AND measured::bigint * 128000;

COMMIT;
