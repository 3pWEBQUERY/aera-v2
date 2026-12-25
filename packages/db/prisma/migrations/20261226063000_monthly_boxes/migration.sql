create table shop_boxes (
 user_id uuid not null references users(id) on delete cascade,
 product_id uuid not null references products(id) on delete cascade,
 subscription_id uuid not null references subscriptions(id) on delete cascade,
 tier_id uuid not null references tiers(id),
 variant uuid not null,
 rate uuid not null,
 destination jsonb,
 next_at timestamptz not null default now(),
 primary key(user_id,product_id)
);
create index shop_boxes_next_at_idx on shop_boxes(next_at);
