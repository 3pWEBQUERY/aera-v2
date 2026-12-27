-- Die Community-Quelle ist beim Start aus. Ihre Regie ist unabhängig vom Shop und von Fan-Aktionen.
ALTER TABLE creator_episodes
  ADD COLUMN live_panel text,
  ADD COLUMN panel_revision integer NOT NULL DEFAULT 0,
  ADD CONSTRAINT episode_live_panel_valid CHECK (
    live_panel IS NULL OR (live_panel IN ('episode','poll','goal')
      AND published_at IS NOT NULL AND started_at IS NOT NULL AND ended_at IS NULL)
  ),
  ADD CONSTRAINT episode_panel_revision_valid CHECK (panel_revision >= 0);
