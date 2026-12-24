-- Zeitpass: alle Beiträge für 24 Stunden oder 7 Tage. [E-8]
create table passes (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null references creators,
  hours int not null check (hours in (24, 168)),
  status text not null default 'draft' check (status in ('draft', 'published')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (creator_id, id),
  unique (creator_id, hours)
);
comment on table passes is 'Zeitpässe eines Creators, je Dauer einer. Er öffnet alle Beiträge, bei denen sales_rules.in_pass nicht ausgeschaltet ist, aber keine Produkte. [E-8, V-14]';
create trigger passes_touch before update on passes for each row execute function touch_updated_at();

-- Bundles: mehrere Produkte zu einem Preis. [E-9]
create table bundles (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null references creators,
  name text not null,
  slug text not null,
  description text,
  cover_media_id uuid,
  status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (creator_id, id),
  unique (creator_id, slug),
  foreign key (creator_id, cover_media_id) references media_assets (creator_id, id)
);
comment on table bundles is 'Mehrere Produkte zu einem gemeinsamen Preis. [E-9]';
create trigger bundles_touch before update on bundles for each row execute function touch_updated_at();

create table bundle_items (
  creator_id uuid not null,
  bundle_id uuid not null,
  product_id uuid not null,
  position integer not null,
  primary key (bundle_id, product_id),
  foreign key (creator_id, bundle_id) references bundles (creator_id, id) on delete cascade,
  foreign key (creator_id, product_id) references products (creator_id, id)
);
create index on bundle_items (product_id);

alter table prices
  add column bundle_id uuid,
  add column pass_id uuid,
  add foreign key (creator_id, bundle_id) references bundles (creator_id, id),
  add foreign key (creator_id, pass_id) references passes (creator_id, id),
  drop constraint prices_check,
  add constraint prices_target_check check (num_nonnulls(tier_id, product_id, post_id, bundle_id, pass_id) = 1);
drop index prices_one_current;
create unique index prices_one_current
  on prices (coalesce(tier_id, product_id, post_id, bundle_id, pass_id), currency, billing_interval) where valid_until is null;

alter table sales_settings_log
  drop constraint sales_settings_log_target_type_check,
  add constraint sales_settings_log_target_type_check
    check (target_type in ('post', 'product', 'tier', 'bundle', 'pass'));

alter table order_items
  add column bundle_id uuid,
  add column pass_id uuid,
  add column bundle_product_ids uuid[] not null default '{}',
  add foreign key (creator_id, bundle_id) references bundles (creator_id, id),
  add foreign key (creator_id, pass_id) references passes (creator_id, id),
  drop constraint order_items_kind_check,
  add constraint order_items_kind_check
    check (kind in ('post', 'product', 'tip', 'paid_message', 'message_unlock', 'gift', 'bundle', 'pass')),
  add constraint order_items_bundle_check
    check ((kind = 'bundle') = (bundle_id is not null) and (kind = 'bundle') = (cardinality(bundle_product_ids) > 0)),
  add constraint order_items_pass_check check ((kind = 'pass') = (pass_id is not null));
comment on column order_items.bundle_product_ids is 'Produkte im Bundle, wie es beim Kauf war. Spätere Änderungen am Bundle ändern das nicht. [E-9]';

-- Ein Bundle kann mehrere Produkte mit Schlüsseln enthalten, je Produkt gibt es einen.
alter table license_keys
  drop constraint license_keys_order_item_id_key,
  add constraint license_keys_order_item_id_product_id_key unique (order_item_id, product_id);

-- Ein Bundle kostet dieselbe Gebühr wie ein Produkt, ein Zeitpass dieselbe wie ein Beitrag.
alter table fee_rules
  drop constraint fee_rules_item_kind_check,
  add constraint fee_rules_item_kind_check
    check (item_kind in ('subscription', 'post', 'product', 'tip', 'paid_message', 'message_unlock', 'gift', 'bundle', 'pass'));
insert into fee_rules (plan_code, item_kind, fee_bps, creator_id, valid_from)
select plan_code, case item_kind when 'product' then 'bundle' else 'pass' end, fee_bps, creator_id, valid_from
from fee_rules where item_kind in ('product', 'post') and valid_until is null;

-- Neu öffnet auch ein laufender Zeitpass einen erschienenen Beitrag.
create or replace function can_access(p_user uuid, p_type text, p_id uuid) returns boolean language sql stable as $$
  select case p_type
    when 'post' then exists (
      select 1 from posts p join creators c on c.id = p.creator_id
      where p.id = p_id and (
        c.owner_user_id = p_user
        or (p.status in ('published', 'archived') and p.deleted_at is null and c.status in ('published', 'deleted') and (
          exists (select 1 from post_access_rules r where r.post_id = p.id and p.status = 'published' and c.status = 'published'
                    and (r.available_from is null or r.available_from <= now())
                    and (r.kind = 'public'
                      or (r.kind = 'follower' and (
                            exists (select 1 from follows f where f.creator_id = p.creator_id and f.user_id = p_user and f.unfollowed_at is null)
                         or exists (select 1 from entitlements e where e.creator_id = p.creator_id and e.user_id = p_user and e.resource_type = 'tier'
                                      and e.revoked_at is null and e.starts_at <= now() and (e.ends_at is null or e.ends_at > now()))))
                      or (r.kind = 'tier' and exists (
                            select 1 from entitlements e where e.user_id = p_user and e.resource_type = 'tier' and e.resource_id = r.tier_id
                              and e.revoked_at is null and e.starts_at <= now() and (e.ends_at is null or e.ends_at > now())))))
          or exists (select 1 from entitlements e where e.user_id = p_user and e.resource_type = 'post' and e.resource_id = p.id
                       and e.revoked_at is null and e.starts_at <= now() and (e.ends_at is null or e.ends_at > now()))
          or (p.status = 'published' and c.status = 'published' and p.sales_rules->'in_pass' is distinct from 'false'::jsonb
              and exists (select 1 from entitlements e where e.creator_id = p.creator_id and e.user_id = p_user and e.resource_type = 'pass'
                            and e.revoked_at is null and e.starts_at <= now() and e.ends_at > now()))))))
    when 'message_unlock' then exists (
      select 1 from message_unlocks u join messages m on m.id = u.message_id join creators c on c.id = u.creator_id
      where u.id = p_id and m.status = 'sent' and (c.owner_user_id = p_user or c.status <> 'suspended' and exists (
        select 1 from entitlements e where e.user_id = p_user and e.resource_type = 'message_unlock' and e.resource_id = u.id
          and e.revoked_at is null and e.starts_at <= now() and (e.ends_at is null or e.ends_at > now()))))
    when 'product' then exists (
      select 1 from products p join creators c on c.id = p.creator_id
      where p.id = p_id and (c.owner_user_id = p_user or (p.status <> 'blocked' and p.deleted_at is null and c.status <> 'suspended' and exists (
        select 1 from entitlements e where e.user_id = p_user and e.resource_type = 'product' and e.resource_id = p.id
          and e.revoked_at is null and e.starts_at <= now() and (e.ends_at is null or e.ends_at > now())))))
    else false
  end
$$;
