-- Highlights: kurze Clips im Hochformat aus einem langen Video.
alter table plans add column highlight_minutes_per_month int not null default 0;
comment on column plans.highlight_minutes_per_month is 'So viele Minuten Video darf ein Creator je Monat nach Highlights absuchen lassen. 0 = nicht dabei.';
update plans set highlight_minutes_per_month = case code
  when 'pro' then 300 when 'premium' then 900 when 'business' then 1800 else 0 end;

create table highlight_runs (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null references creators,
  media_id uuid not null references media_assets,
  created_by uuid references users,
  status text not null default 'queued' check (status in ('queued', 'transcribing', 'choosing', 'ready', 'failed')),
  error text check (error in ('no_speech', 'no_highlights', 'interrupted')),
  source_ms bigint not null check (source_ms > 0),
  words jsonb,
  created_at timestamptz not null default now(),
  finished_at timestamptz,
  deleted_at timestamptz
);
create index on highlight_runs (creator_id, id desc);
create index on highlight_runs (media_id);
comment on table highlight_runs is 'Suche nach Highlights in einem Video. Gelöschte bleiben ohne Inhalt stehen, weil ihre Länge zum Verbrauch des Monats zählt.';
comment on column highlight_runs.words is 'Gesprochene Wörter mit Beginn und Ende in Millisekunden.';

create table highlight_clips (
  id uuid primary key default uuid_v7(),
  run_id uuid not null references highlight_runs on delete cascade,
  creator_id uuid not null references creators,
  position int not null,
  title text not null check (title <> ''),
  reason text not null default '',
  post_text text not null default '',
  starts_at_ms int not null check (starts_at_ms >= 0),
  ends_at_ms int not null,
  words jsonb not null default '[]',
  framing text not null default 'fill' check (framing in ('fill', 'fit')),
  focus int not null default 50 check (focus between 0 and 100),
  show_captions boolean not null default true,
  show_link boolean not null default true,
  status text not null default 'queued' check (status in ('queued', 'ready', 'failed')),
  revision int not null default 1,
  storage_key text,
  size_bytes bigint,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at_ms > starts_at_ms),
  unique (run_id, position)
);
create index on highlight_clips (creator_id);
comment on table highlight_clips is 'Ein Clip aus einem Video. Jede Änderung am Bild erhöht revision; der Worker verwirft, was er für eine ältere geschnitten hat.';
comment on column highlight_clips.focus is 'Welcher Teil eines breiten Bildes zu sehen ist: 0 ganz links, 100 ganz rechts.';
