-- Separate Finanzierungswünsche. Der Creator bestellt selbst, es gibt keinen Versand.
create table wishlist_settings (
  creator_id uuid primary key references creators(id) on delete cascade,
  enabled boolean not null default false,
  suggestions boolean not null default false,
  birthday text check (birthday ~ '^[0-9]{2}-[0-9]{2}$'),
  thanks text not null default '',
  stream boolean not null default false
);
create table wishes (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null references creators(id) on delete cascade,
  title text not null,
  description text not null default '',
  url text,
  media_id uuid references media_assets(id) on delete set null,
  currency text not null check (currency in ('CHF','EUR','USD')),
  target_minor int not null check (target_minor between 1000 and 90000),
  collective boolean not null default false,
  birthday boolean not null default false,
  position int not null default 0,
  archived boolean not null default false,
  created_at timestamptz not null default now()
);
create index wishes_creator_id_position_idx on wishes(creator_id, position);
create table wish_suggestions (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null references creators(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  title text not null,
  url text,
  created_at timestamptz not null default now()
);
create index wish_suggestions_creator_id_idx on wish_suggestions(creator_id);
create table wish_contributions (
  order_id uuid primary key references orders(id) on delete cascade,
  wish_id uuid not null references wishes(id),
  title text not null,
  amount_minor int not null check (amount_minor between 1000 and 90000),
  fee_minor int not null check (fee_minor = round(amount_minor * 0.08)),
  anonymous boolean not null default true,
  message text not null default '',
  thanks text not null default ''
);
create index wish_contributions_wish_id_idx on wish_contributions(wish_id);

-- Bestehende Arten bleiben erhalten, auch bei parallelen Erweiterungen.
do $$
declare old_check text;
begin
  select pg_get_expr(conbin,conrelid) into strict old_check from pg_constraint
    where conrelid='order_items'::regclass and conname='order_items_kind_check';
  alter table order_items drop constraint order_items_kind_check;
  execute format('alter table order_items add constraint order_items_kind_check check ((%s) or kind = ''wish'')',old_check);
end $$;
-- Nur bei Wunschzahlungen darf Ovateo die Differenz zu den effektiven Kosten tragen.
alter table payments add column wish_cost_minor bigint not null default 0 check (wish_cost_minor >= 0);
alter table payments drop constraint payments_check2,
  add constraint payments_check2 check (status in ('processing','failed') or
    gross_minor + wish_cost_minor = tax_minor + processing_fee_minor + platform_fee_minor + creator_net_minor);
