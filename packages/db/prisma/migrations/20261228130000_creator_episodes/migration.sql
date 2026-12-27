CREATE TABLE creator_episodes (
 id uuid PRIMARY KEY DEFAULT uuid_v7(),
 creator_id uuid NOT NULL REFERENCES creators(id) ON DELETE CASCADE,
 content jsonb NOT NULL,
 version integer NOT NULL DEFAULT 1,
 published_at timestamptz,
 started_at timestamptz,
 ended_at timestamptz,
 moments jsonb NOT NULL DEFAULT '[]',
 active_until timestamptz,
 sale_id uuid,
 updated_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY (creator_id, sale_id) REFERENCES promo_codes(creator_id,id),
 CHECK (ended_at IS NULL OR started_at IS NOT NULL)
);
CREATE UNIQUE INDEX one_live_episode ON creator_episodes(creator_id) WHERE started_at IS NOT NULL AND ended_at IS NULL;
CREATE INDEX creator_episodes_creator_id_published_at_idx ON creator_episodes(creator_id, published_at);
CREATE TABLE episode_votes (
 episode_id uuid NOT NULL REFERENCES creator_episodes(id) ON DELETE CASCADE,
 user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 choice integer NOT NULL CHECK(choice BETWEEN 0 AND 5),
 PRIMARY KEY(episode_id,user_id)
);
CREATE INDEX episode_votes_user_id_idx ON episode_votes(user_id);
