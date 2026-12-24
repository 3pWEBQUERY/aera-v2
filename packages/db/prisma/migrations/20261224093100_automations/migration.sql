-- Automationen: Ein Auslöser plant je Person Schritte, der Worker führt sie aus. [B-8, ST-8]
create table automations (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null references creators,
  kind text not null check (kind in ('welcome', 'custom')),
  name text not null,
  trigger text not null,
  conditions jsonb not null default '{}',
  actions jsonb not null default '[]' check (jsonb_typeof(actions) = 'array'),
  enabled boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (creator_id, id)
);
create index on automations (creator_id, trigger) where enabled;
create unique index automations_one_welcome on automations (creator_id, kind) where kind = 'welcome';
comment on table automations is 'Wenn-dann-Regeln eines Creators. Der Willkommensablauf ist eine davon (kind = welcome). Schritte stehen in actions als Liste aus {type, delay_hours, …}. [B-8, ST-8]';
comment on column automations.trigger is 'Auslöser, siehe packages/db/src/automations.ts. Ohne feste Liste, damit neue keine Migration brauchen.';

create table automation_runs (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null,
  automation_id uuid not null,
  user_id uuid not null references users,
  source_key text not null,
  step smallint not null check (step >= 0),
  due_at timestamptz not null,
  status text not null default 'waiting' check (status in ('waiting', 'done', 'skipped', 'failed')),
  error text,
  created_at timestamptz not null default now(),
  finished_at timestamptz,
  foreign key (creator_id, automation_id) references automations (creator_id, id) on delete cascade,
  unique (automation_id, user_id, source_key, step),
  check ((status = 'waiting') = (finished_at is null))
);
create index on automation_runs (due_at) where status = 'waiting';
create index on automation_runs (user_id);
comment on table automation_runs is 'Ein geplanter Schritt für eine Person. source_key nennt den Anlass, etwa die Mitgliedschaft; so wirkt derselbe Anlass nie zweimal. [B-8, ST-8]';

alter table messages add column automatic boolean not null default false;
comment on column messages.automatic is 'Von einer Automation verschickt. Zählt nicht als Antwort des Creators. [B-8]';
