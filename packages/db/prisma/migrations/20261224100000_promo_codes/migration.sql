-- Rabattcodes. [E-10]
create table promo_codes (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null references creators,
  code citext not null check (code ~ '^[A-Za-z0-9][A-Za-z0-9-]{2,29}$'),
  percent_off bps not null check (percent_off between 500 and 9000),
  duration_months smallint not null default 1 check (duration_months between 1 and 12),
  applies_to text not null default 'all' check (applies_to in ('all', 'tier', 'post', 'product')),
  tier_id uuid,
  post_id uuid,
  product_id uuid,
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  max_redemptions integer check (max_redemptions > 0),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  unique (creator_id, id),
  foreign key (creator_id, tier_id) references tiers (creator_id, id),
  foreign key (creator_id, post_id) references posts (creator_id, id) on delete cascade,
  foreign key (creator_id, product_id) references products (creator_id, id),
  check (tier_id is null or applies_to = 'tier'),
  check (post_id is null or applies_to = 'post'),
  check (product_id is null or applies_to = 'product'),
  check (ends_at is null or ends_at > starts_at)
);
create unique index promo_codes_active on promo_codes (creator_id, code) where archived_at is null;
create index on promo_codes (post_id) where post_id is not null;
comment on table promo_codes is 'Rabattcodes eines Creators, je Person einmal einlösbar. percent_off in Basispunkten; duration_months gilt nur für Monatspreise, bei Jahrespreisen zählt der Code für das erste Jahr. Ohne tier_id, post_id und product_id gilt er für alles seiner Art. [E-10]';

alter table orders
  add column promo_code_id uuid,
  add column discount_minor bigint not null default 0 check (discount_minor >= 0),
  add foreign key (creator_id, promo_code_id) references promo_codes (creator_id, id) on delete set null (promo_code_id);
create index on orders (promo_code_id) where promo_code_id is not null;
comment on column orders.discount_minor is 'So viel war der Kauf günstiger; total_minor ist der Betrag nach dem Rabatt. [E-10]';

-- Bei Mitgliedschaften wird aus einem Code ein Rabatt auf die ersten Monate, wie beim Wechsel von Patreon.
alter table offers
  add column promo_code_id uuid,
  add foreign key (creator_id, promo_code_id) references promo_codes (creator_id, id),
  drop constraint offers_kind_check,
  add constraint offers_kind_check check (kind in ('retention', 'switch_from_patreon', 'promo')),
  add constraint offers_promo_check check ((kind = 'promo') = (promo_code_id is not null));
create index on offers (promo_code_id) where promo_code_id is not null;
