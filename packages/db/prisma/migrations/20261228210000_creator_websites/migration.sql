-- Bestehende Seiten bleiben vollständig in pages, page_sections und themes.
-- Erst eine explizite Veröffentlichung setzt live. NULL verwendet wieder die bisherige Seite.
CREATE TABLE creator_websites (
  creator_id uuid PRIMARY KEY REFERENCES creators(id) ON DELETE CASCADE,
  revision integer NOT NULL DEFAULT 0,
  draft jsonb,
  live jsonb,
  history jsonb NOT NULL DEFAULT '[]',
  templates jsonb NOT NULL DEFAULT '[]',
  aliases jsonb NOT NULL DEFAULT '{}',
  updated_at timestamptz NOT NULL DEFAULT now()
);
