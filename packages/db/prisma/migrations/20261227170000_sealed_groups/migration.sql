-- Ein aktives Schlüsselpaar je Konto. Alte öffentliche Schlüssel bleiben zur Signaturprüfung verfügbar.
create table inbox_keys (
  kid text primary key,
  user_id uuid not null references users(id) on delete cascade,
  enc text not null unique,
  sign text not null unique,
  retired_at timestamptz
);
create unique index inbox_keys_active on inbox_keys(user_id) where retired_at is null;
alter table inbox_posts
  add column seal text,
  add column revision int not null default 0,
  add column key_id text references inbox_keys(kid) on delete set null,
  add constraint inbox_no_cleartext check (seal is null or body is null);
alter table inbox_emojis
  add column seal text,
  add column key_id text references inbox_keys(kid) on delete set null,
  add constraint inbox_no_clear_emoji check (seal is null or emoji = '');
-- Abgebrochene Uploads und nach dem Löschen verwaiste Objekte werden vom Worker aufgeräumt.
create table inbox_blobs (
  id uuid primary key default uuid_v7(),
  group_id uuid references inbox_groups(id) on delete set null,
  user_id uuid references users(id) on delete set null,
  post_id uuid references inbox_posts(id) on delete set null,
  bytes integer not null,
  created_at timestamptz not null default now(),
  used boolean not null default false
);
create index inbox_blobs_post_id_idx on inbox_blobs(post_id);
create index inbox_blobs_pending on inbox_blobs(created_at) where post_id is null;
