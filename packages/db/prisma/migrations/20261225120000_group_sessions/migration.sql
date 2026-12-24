-- Gruppen-Sessions mit Platzlimit (D-8). Anders als bei Calls legt der Creator die Zeit fest, und Fans kaufen einen Platz.
create table group_sessions (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null references creators,
  title text not null,
  description text,
  seats smallint not null check (seats > 1),
  starts_at timestamptz not null,
  ends_at timestamptz not null check (ends_at > starts_at),
  cancel_hours smallint not null check (cancel_hours between 1 and 720),
  status text not null default 'draft' check (status in ('draft', 'published', 'completed', 'missed', 'canceled')),
  note text,
  creator_joined_at timestamptz,
  reminded_day_at timestamptz,
  reminded_soon_at timestamptz,
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (creator_id, id)
);
create index on group_sessions (creator_id, starts_at);
create index on group_sessions (ends_at) where status = 'published';
comment on table group_sessions is 'Video-Runde eines Creators mit festem Termin und begrenzten Plätzen. [D-8]';
comment on column group_sessions.note is 'Nachricht des Creators zur Absage.';

create table group_session_prices (
  creator_id uuid not null,
  session_id uuid not null,
  currency currency_code not null,
  amount_minor bigint not null check (amount_minor > 0),
  primary key (session_id, currency),
  foreign key (creator_id, session_id) references group_sessions (creator_id, id) on delete cascade
);
comment on table group_session_prices is 'Preis eines Platzes je Währung. [D-8, E-7]';

create table group_seats (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null references creators,
  session_id uuid not null,
  user_id uuid not null references users,
  order_id uuid not null unique,
  cancel_hours smallint not null,
  status text not null default 'awaiting_payment' check (status in (
    'awaiting_payment', 'booked', 'taken', 'completed', 'missed', 'canceled', 'refunded')),
  canceled_by text check (canceled_by in ('creator', 'fan')),
  booked_at timestamptz,
  joined_at timestamptz,
  removed_at timestamptz,
  reminded_day_at timestamptz,
  reminded_soon_at timestamptz,
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (creator_id, order_id) references orders (creator_id, id),
  foreign key (creator_id, session_id) references group_sessions (creator_id, id)
);
create index on group_seats (creator_id, session_id);
create unique index on group_seats (creator_id, order_id);
create index on group_seats (user_id, id);
create unique index group_seats_one_each on group_seats (session_id, user_id) where status = 'booked';
comment on table group_seats is 'Bezahlter Platz in einer Gruppen-Session. Der Transfer folgt nach der Session, sonst wird erstattet. [D-8]';
comment on column group_seats.status is '«taken»: Die Zahlung kam, als kein Platz mehr frei oder die Session abgesagt war. Der Worker erstattet sie.';
comment on column group_seats.removed_at is 'Der Creator hat die Person aus dem Video-Raum entfernt.';

-- Die neuen Werte kommen zu den bestehenden dazu, damit Werte anderer Migrationen bleiben.
do $do$
declare
  change record;
begin
  for change in
    select v.name, v.added, c.conrelid::regclass as target, pg_get_constraintdef(c.oid) as known
    from (values
      ('order_items_kind_check', array['group_session']),
      ('fee_rules_item_kind_check', array['group_session']),
      ('refunds_reason_check', array['session_canceled', 'session_missed'])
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

-- Dieselbe Gebühr wie für Video-Calls, auch wo sie für einen Tarif oder Creator schon geändert wurde.
insert into fee_rules (plan_code, creator_id, item_kind, fee_bps, valid_from, valid_until)
select plan_code, creator_id, 'group_session', fee_bps, valid_from, valid_until from fee_rules where item_kind = 'booking';
