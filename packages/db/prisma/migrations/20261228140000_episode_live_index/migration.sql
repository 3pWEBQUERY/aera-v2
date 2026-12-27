-- Ein partieller Index nur auf creator_id lässt Prisma bei db pull fälschlich
-- 1:1-Beziehungen zu Creator und Rabattcode ableiten. Für laufende Folgen ist
-- ended_at immer NULL. NULLS NOT DISTINCT erhält die Eindeutigkeit je Creator.
BEGIN;
CREATE UNIQUE INDEX one_live_episode_new
  ON creator_episodes (creator_id, ended_at) NULLS NOT DISTINCT
  WHERE started_at IS NOT NULL AND ended_at IS NULL;
DROP INDEX one_live_episode;
ALTER INDEX one_live_episode_new RENAME TO one_live_episode;
COMMIT;
