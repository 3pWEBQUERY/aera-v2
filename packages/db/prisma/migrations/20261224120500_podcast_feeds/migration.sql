-- Privater Podcast-Feed je Mitglied (I-9). Die Adresse entsteht aus Kennung, Fassung und APP_SECRET und steht nirgends.
create table podcast_feeds (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null references creators (id) on delete cascade,
  user_id uuid not null references users (id) on delete cascade,
  version integer not null default 1,
  last_opened_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, creator_id)
);
create index on podcast_feeds (creator_id);
comment on column podcast_feeds.version is 'Eine höhere Fassung macht die bisherige Adresse ungültig.';
alter table creators add column podcast_enabled boolean not null default false;
comment on column creators.podcast_enabled is 'Fans dürfen Audio aus Beiträgen in ihrer Podcast-App hören.';
