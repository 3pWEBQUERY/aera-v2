-- Finanzierungsziel mit Zielbetrag und Fortschritt, dazu das Overlay dafür. [E-11, SW-2]
create table funding_goals (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null references creators,
  title text not null check (title <> ''),
  text text not null default '',
  currency currency_code not null,
  target_minor bigint not null check (target_minor > 0),
  counts text not null default 'tips' check (counts in ('tips', 'all')),
  starts_at timestamptz not null default now(),
  ends_at timestamptz check (ends_at > starts_at),
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index on funding_goals (creator_id) where closed_at is null;
create index on funding_goals (creator_id, id desc);
comment on table funding_goals is 'Finanzierungsziel eines Creators. Der Stand ergibt sich aus den Zahlungen seit dem Start; höchstens eines ist offen. [E-11]';

alter table overlay_widgets drop constraint overlay_widgets_kind_check;
alter table overlay_widgets add constraint overlay_widgets_kind_check check (kind in ('recent', 'top', 'goal'));
comment on table overlay_widgets is 'Dauerhafte Einblendung im Stream: letzte Unterstützer, Bestenliste oder Finanzierungsziel. Der geheime Link enthält das Token. [SW-2, E-11]';
