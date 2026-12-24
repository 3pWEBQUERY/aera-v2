-- Wunsch-Anfragen mit Preis, Lieferfrist und Formular (D-6). Die Lieferung ist eine Nachricht im Gespräch.
create table request_types (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null references creators,
  kind text not null check (kind in ('video', 'feedback', 'greeting', 'other')),
  title text not null,
  description text,
  delivery_days smallint not null default 7 check (delivery_days between 1 and 30),
  fields jsonb not null default '[]',
  status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (creator_id, id)
);
comment on table request_types is 'Angebot für Wunsch-Anfragen samt Fragen an den Fan. [D-6]';

create table request_type_prices (
  creator_id uuid not null,
  request_type_id uuid not null,
  currency currency_code not null,
  amount_minor bigint not null check (amount_minor > 0),
  primary key (request_type_id, currency),
  foreign key (creator_id, request_type_id) references request_types (creator_id, id) on delete cascade
);
comment on table request_type_prices is 'Preis eines Angebots für Wunsch-Anfragen je Währung. [D-6, E-7]';

create table requests (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null references creators,
  user_id uuid not null references users,
  order_id uuid not null unique,
  request_type_id uuid not null,
  conversation_id uuid not null references conversations,
  kind text not null,
  title text not null,
  answers jsonb not null default '[]',
  delivery_days smallint not null,
  status text not null default 'awaiting_payment' check (status in (
    'awaiting_payment', 'open', 'accepted', 'delivering', 'delivered', 'declined', 'canceled', 'expired', 'refunded')),
  decide_by timestamptz,
  due_at timestamptz,
  note text,
  delivered_message_id uuid unique references messages on delete set null,
  reminded_at timestamptz,
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (creator_id, order_id) references orders (creator_id, id),
  foreign key (creator_id, request_type_id) references request_types (creator_id, id),
  check (status = 'awaiting_payment' or (decide_by is not null and due_at is not null))
);
create index on requests (creator_id, id);
create unique index on requests (creator_id, order_id);
create index on requests (user_id, id);
create index on requests (conversation_id);
create index requests_due on requests (due_at) where status in ('open', 'accepted', 'delivering');
comment on table requests is 'Bezahlte Wunsch-Anfrage. Der Transfer folgt nach der Lieferung, sonst wird automatisch erstattet. [D-6]';

-- Die neuen Werte kommen zu den bestehenden dazu, damit Werte anderer Migrationen bleiben.
do $do$
declare
  change record;
begin
  for change in
    select v.name, v.added, c.conrelid::regclass as target, pg_get_constraintdef(c.oid) as known
    from (values
      ('order_items_kind_check', array['request']),
      ('fee_rules_item_kind_check', array['request']),
      ('refunds_reason_check', array['request_declined', 'request_canceled', 'request_expired'])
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

-- Dieselbe Gebühr wie für bezahlte Nachrichten, auch wo sie für einen Tarif oder Creator schon geändert wurde.
insert into fee_rules (plan_code, creator_id, item_kind, fee_bps, valid_from, valid_until)
select plan_code, creator_id, 'request', fee_bps, valid_from, valid_until from fee_rules where item_kind = 'paid_message';

