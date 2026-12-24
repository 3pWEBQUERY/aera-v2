-- Kanäle bei Twitch, YouTube und Kick. [SA-1 bis SA-5]
create table integration_accounts (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null references creators,
  platform text not null check (platform in ('twitch', 'youtube', 'kick')),
  external_id text not null,
  login text not null,
  title text not null,
  access_token_encrypted bytea,
  refresh_token_encrypted bytea,
  access_token_expires_at timestamptz,
  scopes text[] not null default '{}',
  status text not null default 'active' check (status in ('active', 'disconnected')),
  show_live boolean not null default true,
  notify_fans boolean not null default true,
  chat_enabled boolean not null default false,
  chat_command text not null,
  chat_text text not null,
  live_started_at timestamptz,
  live_title text,
  live_video_id text,
  live_checked_at timestamptz,
  notified_at timestamptz,
  synced_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (platform, external_id)
);
create index on integration_accounts (creator_id);
comment on table integration_accounts is 'Verknüpfte Kanäle mit verschlüsselten Tokens. Ein Kanal gehört zu höchstens einer Seite. live_started_at ist gesetzt, solange der Kanal sendet. [SA-1 bis SA-5]';

create table integration_events (
  id uuid primary key default uuid_v7(),
  platform text not null check (platform in ('twitch', 'kick')),
  event_id text not null,
  account_id uuid not null references integration_accounts on delete cascade,
  type text not null,
  payload jsonb not null,
  processed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (platform, event_id)
);
create index on integration_events (account_id);
create index on integration_events (created_at);
comment on table integration_events is 'Meldungen der Plattformen, je Ereignis-ID einmal verarbeitet und nach 14 Tagen gelöscht. payload enthält nur, was der Alert braucht. [SA-2 bis SA-5]';

alter table alert_rules drop constraint alert_rules_event_check;
alter table alert_rules add constraint alert_rules_event_check
  check (event in ('tip', 'new_member', 'purchase', 'channel_follow', 'channel_sub', 'channel_gift', 'channel_cheer'));
alter table alert_rules add column min_count integer not null default 1 check (min_count between 1 and 1000000);

alter table alert_events drop constraint alert_events_event_check;
alter table alert_events add constraint alert_events_event_check
  check (event in ('tip', 'new_member', 'purchase', 'channel_follow', 'channel_sub', 'channel_gift', 'channel_cheer'));
alter table alert_events add column platform text check (platform in ('twitch', 'kick'));
alter table alert_events add column quantity integer;
alter table alert_events add column integration_event_id uuid unique references integration_events on delete set null;
alter table alert_events add constraint alert_events_source_check check ((platform is not null) = (event like 'channel\_%'));

-- Bestehende Quellen zeigen auch die neuen Ereignisse, sobald ein Kanal verknüpft ist.
insert into alert_rules (creator_id, widget_id, event, message_template)
select w.creator_id, w.id, t.event, case when c.locale = 'en' then t.en else t.de end
from alert_widgets w join creators c on c.id = w.creator_id
cross join (values
  ('channel_follow', '{name} folgt jetzt auf {plattform}', '{name} is now following on {platform}'),
  ('channel_sub', '{name} hat auf {plattform} abonniert', '{name} subscribed on {platform}'),
  ('channel_gift', '{name} verschenkt {anzahl} auf {plattform}', '{name} gifted {count} on {platform}'),
  ('channel_cheer', '{name} schickt {anzahl}', '{name} sent {count}')
) as t (event, de, en);

-- Eine Art kommt zu beiden Listen dazu. Die übrigen bleiben, wie sie gerade sind.
do $$
declare
  target text;
  definition text;
begin
  foreach target in array array['email_messages', 'notification_prefs'] loop
    select pg_get_constraintdef(oid) into strict definition from pg_constraint
      where conrelid = target::regclass and conname = target || '_kind_check';
    execute format('alter table %I drop constraint %I', target, target || '_kind_check');
    execute format('alter table %I add constraint %I %s', target, target || '_kind_check',
      regexp_replace(definition, 'ARRAY\[', 'ARRAY[''live''::text, '));
  end loop;
end $$;
