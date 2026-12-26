-- Gruppen bleiben von Direktnachrichten, Käufen und öffentlichen Kanälen getrennt.
create table inbox_groups (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null references creators(id) on delete cascade,
  name text not null,
  description text not null default '',
  icon text not null default '💬',
  only_admins boolean not null default false,
  last_seq integer not null default 0,
  creator_read integer not null default 0,
  updated_at timestamptz not null default now()
);
create index inbox_groups_creator_id_idx on inbox_groups(creator_id);

-- Der Eintritt setzt die Untergrenze der sichtbaren Nachrichten, auch nach einem Wiedereintritt.
create table inbox_participants (
  group_id uuid not null references inbox_groups(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  start_seq integer,
  read_seq integer not null default 0,
  muted boolean not null default false,
  primary key (group_id, user_id)
);
create index inbox_participants_user_id_idx on inbox_participants(user_id);
create table inbox_posts (
  id uuid primary key default uuid_v7(),
  group_id uuid not null references inbox_groups(id) on delete cascade,
  seq integer not null,
  author_id uuid not null references users(id) on delete cascade,
  from_creator boolean not null,
  body text,
  reply_seq integer,
  created_at timestamptz not null default clock_timestamp(),
  edited_at timestamptz,
  deleted boolean not null default false,
  unique(group_id,seq),
  check (reply_seq is null or reply_seq < seq)
);
create index inbox_posts_author_id_idx on inbox_posts(author_id);
create table inbox_files (
  post_id uuid not null references inbox_posts(id) on delete cascade,
  media_id uuid not null references media_assets(id) on delete cascade,
  position integer not null,
  primary key(post_id, media_id)
);
create index inbox_files_media_id_idx on inbox_files(media_id);
create table inbox_emojis (
  post_id uuid not null references inbox_posts(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  emoji text not null,
  primary key(post_id,user_id)
);
create index inbox_emojis_user_id_idx on inbox_emojis(user_id);
