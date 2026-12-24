-- Mitteilungen auf dem Gerät (F-8). Sie hängen an der Sitzung: Wer sich abmeldet, bekommt dort keine mehr.
create table push_subscriptions (
  id uuid primary key default uuid_v7(),
  user_id uuid not null references users (id) on delete cascade,
  session_id uuid not null references sessions (id) on delete cascade,
  endpoint text not null unique check (length(endpoint) <= 2000),
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);
create index on push_subscriptions (user_id);
create index on push_subscriptions (session_id);

alter table notification_prefs add column push_enabled boolean not null default true;

alter table posts add column push_sent_at timestamptz;
create index on posts (published_at) where status = 'published' and push_sent_at is null;
