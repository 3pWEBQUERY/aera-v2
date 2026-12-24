-- Chat-Kanäle (C-1 bis C-4). Ein Kanal ist ein Forum der Art «chat» mit genau einem Thema, das niemand sieht. Seine
-- Nachrichten sind die Antworten darin. Zugriff, Wortfilter, Sperren, Meldungen und Mitteilungen gelten so für beides.

alter table forums add column kind text not null default 'forum' check (kind in ('forum', 'chat'));
comment on column forums.kind is 'chat: Kanal in Echtzeit statt Themen mit Wertung. [C-1]';

alter table forum_threads drop constraint forum_threads_type_check;
alter table forum_threads add constraint forum_threads_type_check
  check (type in ('text', 'image', 'video', 'link', 'poll', 'post', 'chat'));
create unique index forum_threads_chat on forum_threads ((case when type = 'chat' then forum_id end));
create index on forum_comments (thread_id, id) where parent_id is null;

create table forum_comment_media (
  creator_id uuid not null references creators,
  comment_id uuid not null references forum_comments on delete cascade,
  media_id uuid not null references media_assets,
  position integer not null,
  primary key (comment_id, media_id)
);
create index on forum_comment_media (media_id);
comment on table forum_comment_media is 'Bilder an einer Nachricht im Kanal. [C-2]';

create table forum_reactions (
  comment_id uuid not null references forum_comments on delete cascade,
  user_id uuid not null references users,
  emoji text not null,
  created_at timestamptz not null default now(),
  primary key (comment_id, user_id, emoji)
);
create index on forum_reactions (user_id);
comment on table forum_reactions is 'Reaktionen auf eine Nachricht im Kanal. [C-2]';

create table chat_reads (
  forum_id uuid not null references forums on delete cascade,
  user_id uuid not null references users,
  read_at timestamptz not null default now(),
  primary key (forum_id, user_id)
);
create index on chat_reads (user_id);
comment on table chat_reads is 'Bis wann jemand einen Kanal gelesen hat, für die Zahl ungelesener Nachrichten. [C-1]';
