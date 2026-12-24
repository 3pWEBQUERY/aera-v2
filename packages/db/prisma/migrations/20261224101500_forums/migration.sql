-- Community-Forum (FO-1 bis FO-17, M-13) und die Moderation, die es sich mit den Kanälen teilt (C-3).

create table forums (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null references creators,
  name text not null,
  slug text not null,
  description text,
  icon text,
  cover_media_id uuid,
  rules text,
  position integer not null default 0,
  titles_public boolean not null default true,
  show_ranking boolean not null default false,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (creator_id, id),
  foreign key (creator_id, cover_media_id) references media_assets (creator_id, id)
);
create unique index forums_slug on forums (creator_id, slug) where deleted_at is null;
comment on table forums is 'Foren einer Creator-Seite. titles_public: Wer nicht lesen darf, sieht trotzdem die Titel. [FO-1, FO-10, FO-17, M-13]';

create table forum_access_rules (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null,
  forum_id uuid not null,
  action text not null check (action in ('read', 'thread', 'comment')),
  kind text not null check (kind in ('public', 'follower', 'tier')),
  tier_id uuid,
  foreign key (creator_id, forum_id) references forums (creator_id, id) on delete cascade,
  foreign key (creator_id, tier_id) references tiers (creator_id, id),
  check ((kind = 'tier') = (tier_id is not null))
);
create unique index forum_access_rules_unique on forum_access_rules (forum_id, action, kind, coalesce(tier_id, '00000000-0000-0000-0000-000000000000'));
comment on table forum_access_rules is 'Wer lesen, Themen erstellen und antworten darf; mehrere Regeln je Handlung gelten als «oder». «public» heisst beim Schreiben: jedes Konto. [FO-2]';

create table forum_auto_rules (
  forum_id uuid primary key,
  creator_id uuid not null,
  approve_first smallint not null default 0 check (approve_first between 0 and 20),
  min_account_days smallint not null default 0 check (min_account_days between 0 and 365),
  min_reputation integer not null default 0 check (min_reputation between 0 and 10000),
  links text not null default 'held' check (links in ('allowed', 'held', 'blocked')),
  seconds_between integer not null default 10 check (seconds_between between 0 and 86400),
  foreign key (creator_id, forum_id) references forums (creator_id, id) on delete cascade,
  unique (creator_id, forum_id)
);
comment on table forum_auto_rules is 'Automatische Regeln je Forum. links gilt für Mitglieder ohne freigegebenen Beitrag. [FO-15]';

create table forum_flairs (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null,
  forum_id uuid not null,
  kind text not null check (kind in ('thread', 'member')),
  label text not null,
  color text not null check (color ~ '^#[0-9a-f]{6}$'),
  position integer not null default 0,
  foreign key (creator_id, forum_id) references forums (creator_id, id) on delete cascade
);
create index on forum_flairs (forum_id, position);
comment on table forum_flairs is 'Kennzeichen für Themen und für Mitglieder. [FO-7]';

create table forum_members (
  forum_id uuid not null,
  user_id uuid not null references users,
  creator_id uuid not null,
  reputation integer not null default 0,
  flair_id uuid,
  approved_count integer not null default 0,
  created_at timestamptz not null default now(),
  primary key (forum_id, user_id),
  foreign key (creator_id, forum_id) references forums (creator_id, id) on delete cascade,
  foreign key (flair_id) references forum_flairs on delete set null
);
create index on forum_members (forum_id, reputation desc);
create index on forum_members (user_id);
comment on table forum_members is 'Ansehen und Kennzeichen je Mitglied und Forum. approved_count zählt sichtbar gewordene Einträge. [FO-7, FO-10, FO-15]';

create table forum_moderators (
  creator_id uuid not null references creators,
  user_id uuid not null references users,
  created_at timestamptz not null default now(),
  primary key (creator_id, user_id)
);
create index on forum_moderators (user_id);
comment on table forum_moderators is 'Moderatoren einer Community. Sie gelten für alle Foren und Kanäle des Creators. [C-3, FO-14]';

create table community_bans (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null references creators,
  user_id uuid not null references users,
  kind text not null check (kind in ('mute', 'ban')),
  reason text not null,
  ends_at timestamptz,
  lifted_at timestamptz,
  created_by uuid not null references users,
  created_at timestamptz not null default now()
);
create index on community_bans (creator_id, user_id) where lifted_at is null;
create index on community_bans (user_id);
comment on table community_bans is 'Stummgeschaltete lesen weiter, Gesperrte sehen nur, was allen offen steht. Ohne ends_at gilt es, bis jemand es aufhebt. [C-3, FO-14]';

create table word_filters (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null references creators,
  word citext not null,
  action text not null default 'hold' check (action in ('hold', 'block')),
  created_at timestamptz not null default now(),
  unique (creator_id, word)
);
comment on table word_filters is 'Wörter, bei denen ein Eintrag auf Freigabe wartet oder gar nicht angenommen wird. [C-3, FO-14]';

create table forum_threads (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null,
  forum_id uuid not null,
  user_id uuid not null references users,
  type text not null check (type in ('text', 'image', 'video', 'link', 'poll', 'post')),
  title text not null,
  slug text not null,
  blocks jsonb not null default '[]',
  search_text text not null default '',
  link_url text check (link_url ~ '^https?://'),
  link_title text,
  link_description text,
  post_id uuid,
  flair_id uuid,
  poll_multiple boolean not null default false,
  poll_closes_at timestamptz,
  status text not null default 'visible' check (status in ('visible', 'pending', 'removed', 'blocked')),
  status_reason text,
  is_announcement boolean not null default false,
  pinned_at timestamptz,
  locked_at timestamptz,
  answer_comment_id uuid,
  ups integer not null default 0,
  downs integer not null default 0,
  score integer not null generated always as (ups - downs) stored,
  hot double precision not null default 0,
  controversy double precision not null default 0,
  comment_count integer not null default 0,
  search_vector tsvector generated always as (to_tsvector('simple', title || ' ' || search_text)) stored,
  edited_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (creator_id, id),
  unique (forum_id, slug),
  foreign key (creator_id, forum_id) references forums (creator_id, id) on delete cascade,
  foreign key (creator_id, post_id) references posts (creator_id, id) on delete cascade,
  foreign key (flair_id) references forum_flairs on delete set null,
  check ((type = 'post') = (post_id is not null)),
  check (type <> 'link' or link_url is not null)
);
create unique index forum_threads_post on forum_threads (forum_id, post_id) where post_id is not null and deleted_at is null;
create index on forum_threads (forum_id, hot desc, id desc) where deleted_at is null;
create index on forum_threads (forum_id, id desc) where deleted_at is null;
create index on forum_threads (creator_id, status) where deleted_at is null and status in ('pending', 'removed');
create index on forum_threads (user_id);
create index on forum_threads (post_id);
create index on forum_threads using gin (search_vector);
comment on table forum_threads is 'Themen. Ein Thema mit post_id zeigt einen Beitrag des Creators und folgt dessen Zugang und Preis. removed setzt die Moderation des Creators, blocked nur die Plattform. [FO-3, FO-4, FO-6, FO-7, FO-8, FO-13, FO-16]';

create table forum_thread_media (
  creator_id uuid not null,
  thread_id uuid not null,
  media_id uuid not null references media_assets,
  position integer not null,
  primary key (thread_id, media_id),
  foreign key (creator_id, thread_id) references forum_threads (creator_id, id) on delete cascade
);
create index on forum_thread_media (media_id);
comment on table forum_thread_media is 'Bilder und Video eines Themas. Uploads von Fans gehören keinem Creator. [FO-3]';

create table forum_poll_options (
  id uuid primary key default uuid_v7(),
  thread_id uuid not null references forum_threads on delete cascade,
  label text not null,
  position integer not null,
  unique (thread_id, id)
);
comment on table forum_poll_options is 'Antworten einer Umfrage im Forum. [FO-3]';

create table forum_poll_votes (
  thread_id uuid not null,
  option_id uuid not null,
  user_id uuid not null references users,
  created_at timestamptz not null default now(),
  primary key (option_id, user_id),
  foreign key (thread_id, option_id) references forum_poll_options (thread_id, id) on delete cascade
);
create index on forum_poll_votes (thread_id, user_id);
create index on forum_poll_votes (user_id);
comment on table forum_poll_votes is 'Stimmen einer Umfrage im Forum. [FO-3]';

create table forum_comments (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null,
  forum_id uuid not null,
  thread_id uuid not null,
  user_id uuid not null references users,
  parent_id uuid references forum_comments on delete cascade,
  path uuid[] not null,
  blocks jsonb not null default '[]',
  search_text text not null default '',
  status text not null default 'visible' check (status in ('visible', 'pending', 'removed', 'blocked')),
  status_reason text,
  ups integer not null default 0,
  downs integer not null default 0,
  score integer not null generated always as (ups - downs) stored,
  best double precision not null default 0,
  search_vector tsvector generated always as (to_tsvector('simple', search_text)) stored,
  edited_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (creator_id, thread_id) references forum_threads (creator_id, id) on delete cascade,
  foreign key (creator_id, forum_id) references forums (creator_id, id) on delete cascade,
  check (cardinality(path) between 1 and 100 and path[cardinality(path)] = id)
);
create index on forum_comments (thread_id, parent_id);
create index on forum_comments (parent_id);
create index on forum_comments using gin (path);
create index on forum_comments (creator_id, status) where deleted_at is null and status in ('pending', 'removed');
create index on forum_comments (user_id, forum_id);
create index on forum_comments using gin (search_vector);
comment on table forum_comments is 'Antworten als Baum. path nennt alle Antworten darüber und die eigene, damit ein Ast ohne den ganzen Baum lädt. [FO-5, FO-6, FO-13]';

alter table forum_threads add foreign key (answer_comment_id) references forum_comments on delete set null;

create table forum_votes (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null references creators,
  user_id uuid not null references users,
  thread_id uuid references forum_threads on delete cascade,
  comment_id uuid references forum_comments on delete cascade,
  value smallint not null check (value in (-1, 1)),
  created_at timestamptz not null default now(),
  check (num_nonnulls(thread_id, comment_id) = 1)
);
create unique index forum_votes_thread on forum_votes (thread_id, user_id) where thread_id is not null;
create unique index forum_votes_comment on forum_votes (comment_id, user_id) where comment_id is not null;
create index on forum_votes (user_id);
comment on table forum_votes is 'Eine Stimme je Person und Eintrag, änderbar. [FO-4]';

create table forum_thread_follows (
  thread_id uuid not null references forum_threads on delete cascade,
  user_id uuid not null references users,
  creator_id uuid not null references creators,
  saved_at timestamptz,
  followed_at timestamptz,
  primary key (thread_id, user_id)
);
create index on forum_thread_follows (user_id);
comment on table forum_thread_follows is 'Gespeicherte und verfolgte Themen. [FO-12]';

create table community_notices (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null references creators,
  user_id uuid not null references users,
  kind text not null check (kind in ('reply', 'mention', 'approved', 'removed')),
  actor_user_id uuid references users,
  thread_id uuid references forum_threads on delete cascade,
  comment_id uuid references forum_comments on delete cascade,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index on community_notices (user_id, id desc);
create index on community_notices (actor_user_id);
comment on table community_notices is 'Mitteilungen aus der Community, im Konto und per E-Mail. [FO-12, FO-14]';

create table community_reports (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null references creators,
  user_id uuid not null references users,
  thread_id uuid references forum_threads on delete cascade,
  comment_id uuid references forum_comments on delete cascade,
  reason text,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  check (num_nonnulls(thread_id, comment_id) = 1)
);
create unique index community_reports_thread on community_reports (thread_id, user_id) where thread_id is not null and resolved_at is null;
create unique index community_reports_comment on community_reports (comment_id, user_id) where comment_id is not null and resolved_at is null;
create index on community_reports (creator_id) where resolved_at is null;
create index on community_reports (user_id);
comment on table community_reports is 'Meldungen an die Moderatoren der Community. Meldungen an die Plattform stehen in reports. [C-3, FO-14]';

create table community_log (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null references creators,
  actor_user_id uuid not null references users,
  action text not null,
  target_user_id uuid references users,
  thread_id uuid references forum_threads on delete set null,
  comment_id uuid references forum_comments on delete set null,
  reason text,
  created_at timestamptz not null default now()
);
create index on community_log (creator_id, id desc);
comment on table community_log is 'Was die Moderation der Community entschieden hat. [C-3, FO-14]';

-- Uploads für Foren und Kanäle, Benachrichtigung, E-Mail und Meldeweg. Die neuen Werte kommen zu den bestehenden dazu,
-- damit Werte anderer Migrationen bleiben.
do $do$
declare
  change record;
begin
  for change in
    select v.name, v.added, c.conrelid::regclass as target, pg_get_constraintdef(c.oid) as known
    from (values
      ('media_assets_purpose_check', array['community']),
      ('notification_prefs_kind_check', array['community']),
      ('email_messages_kind_check', array['community']),
      ('reports_target_type_check', array['forum_thread', 'forum_comment']),
      ('moderation_actions_target_type_check', array['forum_thread', 'forum_comment'])
    ) as v (name, added) join pg_constraint c on c.conname = v.name
  loop
    if position('ARRAY[' in change.known) = 0 then
      raise exception '% sieht anders aus als erwartet', change.name;
    end if;
    execute format('alter table %s drop constraint %I', change.target, change.name);
    execute format('alter table %s add constraint %I %s', change.target, change.name, replace(change.known, 'ARRAY[',
      'ARRAY[' || (select string_agg(quote_literal(value) || '::text, ', '') from unnest(change.added) as value)));
  end loop;
end
$do$;

-- ───────────────────────────── Zugriff ─────────────────────────────

-- Wer ernannt ist oder im Team der Seite moderiert (ST-9). Ohne Tarif mit Team-Rollen ruht das Zweite.
create function is_moderator(p_user uuid, p_creator uuid) returns boolean language sql stable as $$
  select exists (select 1 from creators c where c.id = p_creator and c.owner_user_id = p_user)
    or exists (select 1 from forum_moderators m where m.creator_id = p_creator and m.user_id = p_user)
    or exists (select 1 from creator_members m
      join creator_plans a on a.creator_id = m.creator_id and a.ended_at is null
      join plans l on l.code = a.plan_code and l.team_roles
      where m.creator_id = p_creator and m.user_id = p_user and 'moderation' = any(m.roles))
$$;

-- Trifft eine Regel zu? «public» gilt auch ohne Konto, «follower» schliesst alle Mitglieder ein.
create function community_rule(p_user uuid, p_creator uuid, p_kind text, p_tier uuid) returns boolean language sql stable as $$
  select case p_kind
    when 'public' then true
    when 'follower' then exists (select 1 from follows f where f.creator_id = p_creator and f.user_id = p_user and f.unfollowed_at is null)
      or exists (select 1 from entitlements e where e.creator_id = p_creator and e.user_id = p_user and e.resource_type = 'tier'
                   and e.revoked_at is null and e.starts_at <= now() and (e.ends_at is null or e.ends_at > now()))
    when 'tier' then exists (select 1 from entitlements e where e.user_id = p_user and e.resource_type = 'tier' and e.resource_id = p_tier
                   and e.revoked_at is null and e.starts_at <= now() and (e.ends_at is null or e.ends_at > now()))
    else false
  end
$$;

-- p_kind 'mute' findet beides, 'ban' nur Sperren.
create function community_banned(p_user uuid, p_creator uuid, p_kind text) returns boolean language sql stable as $$
  select exists (select 1 from community_bans b where b.creator_id = p_creator and b.user_id = p_user and b.lifted_at is null
    and (b.ends_at is null or b.ends_at > now()) and (p_kind = 'mute' or b.kind = 'ban'))
$$;

-- p_action: read, thread, comment. Wer schreibt, muss auch lesen dürfen.
create function forum_allows(p_user uuid, p_forum uuid, p_action text) returns boolean language sql stable as $$
  select exists (
    select 1 from forums f join creators c on c.id = f.creator_id
    where f.id = p_forum and f.deleted_at is null and (
      c.owner_user_id = p_user
      or (c.status = 'published'
        and exists (select 1 from creator_features x where x.creator_id = c.id and x.feature = 'forum' and x.enabled)
        and (is_moderator(p_user, c.id)
          or (exists (select 1 from forum_access_rules r where r.forum_id = f.id and r.action = 'read'
                        and (r.kind = 'public' or not community_banned(p_user, c.id, 'ban'))
                        and community_rule(p_user, c.id, r.kind, r.tier_id))
            and (p_action = 'read' or (p_user is not null and not community_banned(p_user, c.id, 'mute')
              and exists (select 1 from forum_access_rules r where r.forum_id = f.id and r.action = p_action
                            and community_rule(p_user, c.id, r.kind, r.tier_id)))))))))
$$;

-- Wartendes und Entferntes sehen noch die Moderation und wer es geschrieben hat, Gesperrtes niemand.
create function forum_thread_open(p_user uuid, p_thread uuid) returns boolean language sql stable as $$
  select exists (
    select 1 from forum_threads t
    where t.id = p_thread and t.deleted_at is null and t.status <> 'blocked'
      and forum_allows(p_user, t.forum_id, 'read')
      and (t.status = 'visible' or t.user_id = p_user or is_moderator(p_user, t.creator_id))
      and (t.post_id is null or can_access(p_user, 'post', t.post_id)))
$$;

-- can_access bleibt die eine Prüfung für alles. Die neuen Arten kommen vor «else false» dazu, damit Änderungen anderer
-- Migrationen an derselben Funktion bestehen bleiben.
do $do$
declare
  body text := pg_get_functiondef('can_access(uuid, text, uuid)'::regprocedure);
  at integer := length(body) - position(reverse('else false') in reverse(body)) - length('else false') + 2;
begin
  if substr(body, at, length('else false')) <> 'else false' then
    raise exception 'can_access sieht anders aus als erwartet';
  end if;
  execute left(body, at - 1)
    || E'when ''forum'' then forum_allows(p_user, p_id, ''read'')\n'
    || E'    when ''forum_thread'' then forum_thread_open(p_user, p_id)\n    '
    || substr(body, at);
end
$do$;

-- ───────────────────────────── Punktestand ─────────────────────────────

-- Eine Stimme zählt nur, solange das Konto weder auf der Plattform noch in der Community gesperrt ist.
create function forum_vote_counts(p_user uuid, p_creator uuid) returns boolean language sql stable as $$
  select exists (select 1 from users u where u.id = p_user and u.status = 'active') and not community_banned(p_user, p_creator, 'ban')
$$;

-- «Angesagt»: Zehnmal so viele Punkte wiegen gleich viel wie 12.5 Stunden. Der Wert hängt damit nicht von der Uhrzeit ab.
create function forum_hot(p_score integer, p_at timestamptz) returns double precision language sql immutable as $$
  select sign(p_score) * log(greatest(abs(p_score), 1)) + extract(epoch from p_at) / 45000
$$;

create function forum_recount_thread(p_thread uuid) returns void language sql as $$
  update forum_threads t set ups = v.ups, downs = v.downs, hot = forum_hot((v.ups - v.downs)::integer, t.created_at),
    controversy = case when least(v.ups, v.downs) = 0 then 0
      else (v.ups + v.downs) ^ (least(v.ups, v.downs)::double precision / greatest(v.ups, v.downs)) end
  from (select count(*) filter (where value = 1)::integer as ups, count(*) filter (where value = -1)::integer as downs
    from forum_votes where thread_id = p_thread
      and forum_vote_counts(user_id, (select creator_id from forum_threads where id = p_thread))) v
  where t.id = p_thread
$$;

-- «Beste»: untere Grenze des Anteils der Zustimmung (Wilson, 80 %). Wenige Stimmen wiegen so weniger als viele.
create function forum_recount_comment(p_comment uuid) returns void language sql as $$
  update forum_comments c set ups = v.ups, downs = v.downs,
    best = case when v.ups + v.downs = 0 then 0.2 else
      (v.ups / n + 0.8192 / n - 1.28 * sqrt((v.ups::double precision * v.downs / n + 0.4096) / n / n) ) / (1 + 1.6384 / n) end
  from (select count(*) filter (where value = 1)::integer as ups, count(*) filter (where value = -1)::integer as downs,
      greatest(count(*), 1)::double precision as n
    from forum_votes where comment_id = p_comment
      and forum_vote_counts(user_id, (select creator_id from forum_comments where id = p_comment))) v
  where c.id = p_comment
$$;

create function forum_recount_member(p_forum uuid, p_user uuid) returns void language sql as $$
  update forum_members m set reputation =
      coalesce((select sum(t.score) from forum_threads t where t.forum_id = p_forum and t.user_id = p_user and t.status = 'visible' and t.deleted_at is null), 0)
    + coalesce((select sum(c.score) from forum_comments c where c.forum_id = p_forum and c.user_id = p_user and c.status = 'visible' and c.deleted_at is null), 0)
  where m.forum_id = p_forum and m.user_id = p_user
$$;

-- Nach dem Sperren oder Freigeben einer Person: alles neu zählen, worüber sie abgestimmt hat.
create function forum_recount_votes(p_user uuid) returns void language plpgsql as $$
declare
  vote record;
  author record;
begin
  for vote in select thread_id, comment_id from forum_votes where user_id = p_user loop
    if vote.thread_id is not null then perform forum_recount_thread(vote.thread_id);
    else perform forum_recount_comment(vote.comment_id); end if;
  end loop;
  for author in
    select t.forum_id, t.user_id from forum_votes v join forum_threads t on t.id = v.thread_id where v.user_id = p_user
    union select c.forum_id, c.user_id from forum_votes v join forum_comments c on c.id = v.comment_id where v.user_id = p_user
  loop
    perform forum_recount_member(author.forum_id, author.user_id);
  end loop;
end
$$;

create function users_recount_votes() returns trigger language plpgsql as $$
begin
  perform forum_recount_votes(new.id);
  return null;
end
$$;
create trigger users_status_votes after update of status on users
  for each row when (old.status is distinct from new.status) execute function users_recount_votes();
