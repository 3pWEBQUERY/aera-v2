-- Fans empfehlen Creator weiter und erhalten dafür Guthaben oder einen Freimonat, nie Bargeld. [W-4]
create table fan_referral_programs (
  creator_id uuid primary key references creators,
  enabled boolean not null default false,
  reward_kind text not null check (reward_kind in ('free_month', 'credit')),
  credit_minor bigint check (credit_minor > 0),
  currency currency_code,
  updated_at timestamptz not null default now(),
  check ((reward_kind = 'credit') = (credit_minor is not null and currency is not null))
);
comment on table fan_referral_programs is 'Was Fans für eine Empfehlung erhalten. Ohne Zeile ist das Programm aus. [W-4]';

create table fan_referral_links (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null references creators,
  user_id uuid not null references users,
  code text not null unique,
  created_at timestamptz not null default now(),
  unique (creator_id, user_id),
  unique (creator_id, id)
);
create index on fan_referral_links (user_id);
comment on table fan_referral_links is 'Persönlicher Link eines Fans, je Creator einer. [W-4]';

alter table orders add column fan_referral_link_id uuid;
alter table orders add foreign key (creator_id, fan_referral_link_id) references fan_referral_links (creator_id, id);
alter table subscriptions add column fan_referral_link_id uuid;
alter table subscriptions add foreign key (creator_id, fan_referral_link_id) references fan_referral_links (creator_id, id);

create table fan_referral_rewards (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null references creators,
  link_id uuid not null,
  referred_user_id uuid not null references users,
  payment_id uuid not null,
  reward_kind text not null check (reward_kind in ('free_month', 'credit')),
  credit_minor bigint check (credit_minor > 0),
  currency currency_code,
  status text not null default 'pending' check (status in ('pending', 'granted', 'void', 'expired')),
  release_at timestamptz not null,
  extended_subscription_id uuid,
  extends_to timestamptz,
  granted_at timestamptz,
  created_at timestamptz not null default now(),
  unique (creator_id, referred_user_id),
  unique (creator_id, payment_id),
  foreign key (creator_id, link_id) references fan_referral_links (creator_id, id),
  foreign key (creator_id, payment_id) references payments (creator_id, id),
  foreign key (creator_id, extended_subscription_id) references subscriptions (creator_id, id),
  check ((reward_kind = 'credit') = (credit_minor is not null and currency is not null))
);
create index on fan_referral_rewards (link_id);
create index on fan_referral_rewards (release_at) where status = 'pending';
comment on table fan_referral_rewards is 'Belohnung je geworbener Person. Sie wird nach der Wartezeit frei, wenn die Zahlung noch steht. [W-4]';
comment on column fan_referral_rewards.extends_to is 'Neuer Tag der nächsten Abbuchung. Steht vor der Anfrage an Stripe fest, damit ein zweiter Anlauf nicht nochmals verschiebt.';

create table credits (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null references creators,
  user_id uuid not null references users,
  currency currency_code not null,
  amount_minor bigint not null check (amount_minor <> 0),
  reason text not null check (reason in ('referral', 'purchase', 'returned')),
  order_id uuid,
  reward_id uuid unique references fan_referral_rewards,
  created_at timestamptz not null default now(),
  foreign key (creator_id, order_id) references orders (creator_id, id),
  check ((reason in ('purchase', 'returned')) = (order_id is not null))
);
create index on credits (user_id, creator_id, currency);
create index on credits (order_id) where order_id is not null;
comment on table credits is 'Guthaben eines Fans bei einem Creator als Journal; der Stand ist die Summe. Einlösbar für Beiträge und Produkte, nicht auszahlbar. [W-4]';

alter table orders add column credit_minor bigint not null default 0 check (credit_minor >= 0);
comment on column orders.credit_minor is 'Mit Guthaben bezahlt; total_minor ist der Rest. [W-4]';

-- Neue Arten dazu, ohne jene zu verlieren, die ein anderer Zweig ergänzt hat.
do $$
declare def text := (select pg_get_constraintdef(oid) from pg_constraint where conname = 'email_messages_kind_check');
begin
  alter table email_messages drop constraint email_messages_kind_check;
  execute 'alter table email_messages add constraint email_messages_kind_check '
    || replace(def, 'ARRAY[', 'ARRAY[''referral_reward''::text, ');
end $$;
