-- Overlays und bezahlte Nachrichten im Stream. [SW-2, SW-3]
create table overlay_widgets (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null references creators,
  kind text not null check (kind in ('recent', 'top')),
  name text not null,
  token_hash bytea not null unique,
  design jsonb not null default '{}',
  item_count integer not null default 5 check (item_count between 1 and 10),
  period text not null default 'month' check (period in ('day', 'week', 'month', 'all')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on overlay_widgets (creator_id);
comment on table overlay_widgets is 'Dauerhafte Einblendung im Stream: letzte Unterstützer oder Bestenliste. Der geheime Link enthält das Token. [SW-2]';

create table stream_message_settings (
  creator_id uuid primary key references creators,
  approval boolean not null default false,
  read_aloud boolean not null default false,
  min_amounts jsonb not null default '{}',
  moderator_token_hash bytea unique,
  updated_at timestamptz not null default now()
);
comment on table stream_message_settings is 'Nachrichten zum Trinkgeld im Stream: Freigabe, Vorlesen und Mindestbetrag je Währung. Wer den Link mit dem Token hat, darf freigeben. [SW-3]';

create table stream_messages (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null references creators,
  alert_event_id uuid not null unique references alert_events on delete cascade,
  status text not null check (status in ('pending', 'approved', 'rejected')),
  read_aloud boolean not null,
  decided_by text check (decided_by in ('creator', 'moderator')),
  decided_at timestamptz,
  created_at timestamptz not null default now()
);
create index on stream_messages (creator_id, id) where status = 'pending';
comment on table stream_messages is 'Bezahlte Nachricht im Stream mit Freigabe. Text, Name und Betrag stehen im Alert. [SW-3]';

-- Leer, solange die Nachricht auf eine Freigabe wartet. Alte Alerts gelten ab ihrem Eintreffen als frei.
alter table alert_events add column released_at timestamptz;
update alert_events set released_at = created_at;
alter table alert_events alter column released_at set default now();
