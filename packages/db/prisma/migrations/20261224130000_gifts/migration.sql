-- Geschenk-Mitgliedschaften: einmal bezahlt, mit einem Code einlösbar. [E-10]
alter table tiers add column giftable boolean not null default true;
comment on column tiers.giftable is 'Fans können diese Stufe verschenken. Stufen mit begrenzten Plätzen gehen nie als Geschenk. [E-10]';

create table gifts (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null references creators,
  order_item_id uuid not null unique references order_items on delete cascade,
  tier_id uuid not null,
  months smallint not null check (months between 1 and 12),
  code text not null unique,
  sender_name text check (char_length(sender_name) <= 80),
  recipient_email citext,
  message text check (char_length(message) <= 300),
  redeemed_by uuid references users,
  redeemed_at timestamptz,
  -- Wann die E-Mail an die beschenkte Person hinausging.
  emailed_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (creator_id, tier_id) references tiers (creator_id, id),
  check ((redeemed_by is null) = (redeemed_at is null))
);
create index on gifts (creator_id);
create index on gifts (redeemed_by) where redeemed_by is not null;
comment on table gifts is 'Verschenkte Mitgliedschaften. Eingelöst wird daraus ein Zugriffsrecht mit source_type gift und Enddatum. [E-10]';

alter table order_items
  drop constraint order_items_kind_check,
  add constraint order_items_kind_check
    check (kind in ('post', 'product', 'tip', 'paid_message', 'message_unlock', 'gift'));

-- Ein Geschenk kostet dieselbe Gebühr wie eine Mitgliedschaft.
alter table fee_rules
  drop constraint fee_rules_item_kind_check,
  add constraint fee_rules_item_kind_check
    check (item_kind in ('subscription', 'post', 'product', 'tip', 'paid_message', 'message_unlock', 'gift'));
insert into fee_rules (plan_code, item_kind, fee_bps, creator_id, valid_from)
select plan_code, 'gift', fee_bps, creator_id, valid_from from fee_rules
where item_kind = 'subscription' and valid_until is null;
create index on gifts (created_at) where recipient_email is not null and emailed_at is null;
