begin;

-- Getestet wird eine feste Kombination aus Verkaufstext und existierendem Preis.
-- Beide Preiszeilen bleiben auch nach einer Preisänderung eindeutig zuordenbar.
create table offer_tests (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null references creators on delete cascade,
  live boolean not null,
  name text not null check (length(name) between 1 and 80),
  price_a uuid not null,
  title_a text not null check (length(title_a) between 1 and 120),
  text_a text not null check (length(text_a) <= 1200),
  price_b uuid not null,
  title_b text not null check (length(title_b) between 1 and 120),
  text_b text not null check (length(text_b) <= 1200),
  created_at timestamptz not null default now(),
  ended_at timestamptz,
  winner text check (winner in ('a', 'b')),
  unique (creator_id, id),
  foreign key (creator_id, price_a) references prices (creator_id, id),
  foreign key (creator_id, price_b) references prices (creator_id, id),
  check ((price_a, title_a, text_a) <> (price_b, title_b, text_b)),
  check (winner is null or ended_at is not null)
);
create index on offer_tests (creator_id, created_at desc);

-- Erst bei ausdrücklicher Teilnahme. Keine Besucherkennung über Tests hinweg.
create table offer_test_visits (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null,
  test_id uuid not null,
  token_hash bytea not null check (octet_length(token_hash) = 32),
  variant text not null check (variant in ('a', 'b')),
  consented_at timestamptz not null default now(),
  unique (test_id, token_hash),
  unique (creator_id, id),
  foreign key (creator_id, test_id) references offer_tests (creator_id, id) on delete cascade
);

-- Auch nach abgebrochenem Checkout kann derselbe Besuch erfolgreich kaufen.
-- Beim Widerruf verschwindet nur die Zuordnung, nie die Bestellung.
create table offer_test_checkouts (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null,
  visit_id uuid not null,
  order_id uuid,
  subscription_id uuid,
  unique (creator_id, order_id),
  unique (creator_id, subscription_id),
  foreign key (creator_id, visit_id) references offer_test_visits (creator_id, id) on delete cascade,
  foreign key (creator_id, order_id) references orders (creator_id, id) on delete cascade,
  foreign key (creator_id, subscription_id) references subscriptions (creator_id, id) on delete cascade,
  check (num_nonnulls(order_id, subscription_id) = 1)
);
create index on offer_test_checkouts (creator_id, visit_id);
commit;
