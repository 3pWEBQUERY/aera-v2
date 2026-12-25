-- Öffentliche Profiladressen. Zugangsdaten der Anbieter werden hier nie gespeichert.
ALTER TABLE themes ADD COLUMN social_links jsonb NOT NULL DEFAULT '[]'
  CHECK (jsonb_typeof(social_links) = 'array' AND jsonb_array_length(social_links) <= 4);
