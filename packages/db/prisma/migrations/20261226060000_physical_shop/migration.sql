alter table products drop constraint products_kind_check,
  add constraint products_kind_check check (kind in ('file','file_bundle','license_key','physical','custom')),
  add column goods jsonb,
  add constraint product_goods_kind check ((kind in ('physical','custom')) = (goods is not null));

create table shop_settings (
  creator_id uuid primary key references creators(id) on delete cascade,
  settings jsonb not null
);
create table shipments (
  order_id uuid primary key,
  creator_id uuid not null,
  details jsonb not null,
  postage int not null check(postage >= 0),
  status text not null default 'new' check(status in ('new','making','ready','sent','done','return_requested','return_approved','returned','review')),
  tracking text, tracking_url text, return_note text, label_url text, fulfillment text,
  updated_at timestamptz not null default now(),
  foreign key(creator_id,order_id) references orders(creator_id,id) on delete cascade
);
create unique index shipments_creator_id_order_id_key on shipments(creator_id,order_id);
create table shop_lines (
  order_id uuid references shipments(order_id) on delete cascade,
  product_id uuid not null references products(id),
  variant uuid not null,
  quantity int not null check(quantity>0),
  primary key(order_id,product_id,variant)
);
create index shop_lines_product_id_variant_idx on shop_lines(product_id,variant);
create table shop_watches (
  user_id uuid references users(id) on delete cascade,
  product_id uuid references products(id) on delete cascade,
  variant uuid not null,
  primary key(user_id,product_id,variant)
);
create table shop_mail (
  id uuid primary key default uuid_v7(),
  order_id uuid references shipments(order_id) on delete cascade,
  event text not null,
  attempts int not null default 0,
  next_at timestamptz not null default now(),
  unique(order_id,event)
);
create index shop_mail_next_at_idx on shop_mail(next_at);
