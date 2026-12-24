-- Buchbare Video-Calls (D-7). Die Zeiten eines Creators gelten für alle seine Angebote.
create table booking_types (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null references creators,
  title text not null,
  description text,
  minutes smallint not null check (minutes between 5 and 240),
  status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (creator_id, id)
);
comment on table booking_types is 'Angebot für einen Video-Call mit fester Dauer. [D-7]';

create table booking_type_prices (
  creator_id uuid not null,
  booking_type_id uuid not null,
  currency currency_code not null,
  amount_minor bigint not null check (amount_minor > 0),
  primary key (booking_type_id, currency),
  foreign key (creator_id, booking_type_id) references booking_types (creator_id, id) on delete cascade
);
comment on table booking_type_prices is 'Preis eines Calls je Währung. [D-7, E-7]';

create table booking_settings (
  creator_id uuid primary key references creators,
  gap_minutes smallint not null default 15 check (gap_minutes between 0 and 240),
  notice_hours smallint not null default 24 check (notice_hours between 1 and 720),
  ahead_days smallint not null default 30 check (ahead_days between 1 and 90),
  cancel_hours smallint not null default 24 check (cancel_hours between 1 and 720),
  away_from date,
  away_until date,
  feed_token_hash bytea unique,
  calendar_url text,
  calendar_checked_at timestamptz,
  calendar_synced_at timestamptz,
  updated_at timestamptz not null default now()
);
comment on table booking_settings is 'Puffer, Vorlauf und Frist für Calls, dazu der Abgleich mit dem eigenen Kalender. [D-7]';
comment on column booking_settings.feed_token_hash is 'Adresse, unter der ein Kalender die Termine abonniert.';
comment on column booking_settings.calendar_url is 'Geheime iCal-Adresse des Creators. Die API gibt nur den Server davon zurück.';
comment on column booking_settings.calendar_synced_at is 'Letzter Abgleich, der gelang.';

create table availability_rules (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null references booking_settings on delete cascade,
  weekday smallint not null check (weekday between 1 and 7),
  from_time text not null check (from_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  to_time text not null check (to_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  check (to_time > from_time)
);
create index on availability_rules (creator_id);
comment on table availability_rules is 'Zeitfenster in der Woche, in der Zeitzone des Creators. Montag ist 1. [D-7]';

create table calendar_busy (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null references booking_settings on delete cascade,
  starts_at timestamptz not null,
  ends_at timestamptz not null check (ends_at > starts_at)
);
create index on calendar_busy (creator_id, ends_at);
comment on table calendar_busy is 'Belegte Zeiten aus dem eigenen Kalender des Creators, ohne Titel. [D-7]';

create table bookings (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null references creators,
  user_id uuid not null references users,
  order_id uuid not null unique,
  booking_type_id uuid not null,
  title text not null,
  minutes smallint not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null check (ends_at > starts_at),
  cancel_hours smallint not null,
  topic text,
  status text not null default 'awaiting_payment' check (status in (
    'awaiting_payment', 'booked', 'taken', 'completed', 'missed', 'canceled', 'refunded')),
  moves smallint not null default 0,
  move_asked_at timestamptz,
  note text,
  canceled_by text check (canceled_by in ('creator', 'fan')),
  creator_joined_at timestamptz,
  fan_joined_at timestamptz,
  planned_at timestamptz,
  reminded_day_at timestamptz,
  reminded_soon_at timestamptz,
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (creator_id, order_id) references orders (creator_id, id),
  foreign key (creator_id, booking_type_id) references booking_types (creator_id, id)
);
create index on bookings (creator_id, starts_at);
create index on bookings (creator_id, id);
create unique index on bookings (creator_id, order_id);
create index on bookings (user_id, id);
create index bookings_due on bookings (ends_at) where status in ('booked', 'taken');
comment on table bookings is 'Bezahlter Video-Call. Der Transfer folgt nach dem Gespräch, sonst wird erstattet. [D-7]';
comment on column bookings.status is '«taken»: Die Zahlung kam, als die Zeit schon vergeben war. Der Worker erstattet sie.';
comment on column bookings.move_asked_at is 'Der Creator bittet um eine andere Zeit. Bis zum Beginn darf der Fan dann kostenlos absagen oder verschieben.';
comment on column bookings.planned_at is 'Seit wann die Zeit gilt, also Zahlung oder letzte Verschiebung.';

-- Die neuen Werte kommen zu den bestehenden dazu, damit Werte anderer Migrationen bleiben.
do $do$
declare
  change record;
begin
  for change in
    select v.name, v.added, c.conrelid::regclass as target, pg_get_constraintdef(c.oid) as known
    from (values
      ('order_items_kind_check', array['booking']),
      ('fee_rules_item_kind_check', array['booking']),
      ('refunds_reason_check', array['booking_canceled', 'booking_missed'])
    ) as v (name, added) join pg_constraint c on c.conname = v.name
  loop
    if position('ARRAY[' in change.known) = 0 then
      raise exception '% sieht anders aus als erwartet', change.name;
    end if;
    execute format('alter table %s drop constraint %I', change.target, change.name);
    execute format('alter table %s add constraint %I %s', change.target, change.name, replace(change.known, 'ARRAY[',
      'ARRAY[' || (select string_agg(quote_literal(value) || '::text, ', '') from unnest(change.added) as value)));
  end loop;
end;
$do$;

-- Dieselbe Gebühr wie für Wunsch-Anfragen, auch wo sie für einen Tarif oder Creator schon geändert wurde.
insert into fee_rules (plan_code, creator_id, item_kind, fee_bps, valid_from, valid_until)
select plan_code, creator_id, 'booking', fee_bps, valid_from, valid_until from fee_rules where item_kind = 'request';

