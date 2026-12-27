BEGIN;
CREATE TABLE creator_ecosystems (
  creator_id uuid PRIMARY KEY REFERENCES creators(id) ON DELETE CASCADE,
  revision integer NOT NULL DEFAULT 1,
  listed boolean NOT NULL DEFAULT false,
  pitch text NOT NULL DEFAULT '',
  show_stats boolean NOT NULL DEFAULT false,
  show_channels boolean NOT NULL DEFAULT false,
  package_ids uuid[] NOT NULL DEFAULT '{}',
  challenge_goal integer NOT NULL DEFAULT 0 CHECK (challenge_goal BETWEEN 0 AND 1000000),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE episode_progress (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  episode_id uuid NOT NULL REFERENCES creator_episodes(id) ON DELETE CASCADE,
  guide text NOT NULL,
  revision integer NOT NULL DEFAULT 1,
  done integer[] NOT NULL DEFAULT '{}',
  servings integer NOT NULL CHECK (servings BETWEEN 1 AND 50),
  planned_on text,
  note text NOT NULL DEFAULT '',
  completed_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, episode_id)
);
CREATE INDEX episode_progress_episode_id_guide_completed_at_idx ON episode_progress(episode_id,guide,completed_at);
CREATE INDEX episode_progress_user_id_updated_at_idx ON episode_progress(user_id,updated_at);
CREATE TABLE creator_apps (
  id uuid PRIMARY KEY DEFAULT uuid_v7(),
  creator_id uuid NOT NULL REFERENCES creators(id) ON DELETE CASCADE,
  name text NOT NULL,
  scopes text[] NOT NULL,
  token_hash bytea UNIQUE NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz
);
CREATE INDEX creator_apps_creator_id_idx ON creator_apps(creator_id);
ALTER TABLE posts ADD COLUMN sponsor_name text;
COMMIT;
