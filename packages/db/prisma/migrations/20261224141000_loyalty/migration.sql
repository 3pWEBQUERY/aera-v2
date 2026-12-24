-- Treue-Belohnungen: Regeln «nach N Monaten» und wer sie schon bekommen hat. [B-5]
create table loyalty_rules (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null references creators,
  months smallint not null check (months between 1 and 120),
  reward text not null check (reward in ('post', 'product', 'badge', 'discount')),
  post_id uuid,
  product_id uuid,
  badge text check (char_length(badge) between 1 and 40),
  percent_off bps check (percent_off between 100 and 5000),
  duration_months smallint check (duration_months between 1 and 12),
  message text check (char_length(message) between 1 and 2000),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (creator_id, post_id) references posts (creator_id, id),
  foreign key (creator_id, product_id) references products (creator_id, id),
  check ((reward = 'post') = (post_id is not null)),
  check ((reward = 'product') = (product_id is not null)),
  check ((reward = 'badge') = (badge is not null)),
  check ((reward = 'discount') = (percent_off is not null and duration_months is not null))
);
comment on table loyalty_rules is 'Belohnung nach so vielen Monaten ununterbrochener Mitgliedschaft, Pausen zählen nicht. message geht dazu ins Postfach. [B-5]';
create index on loyalty_rules (creator_id) where archived_at is null;

create table loyalty_grants (
  id uuid primary key default uuid_v7(),
  rule_id uuid not null references loyalty_rules on delete cascade,
  user_id uuid not null references users,
  creator_id uuid not null references creators,
  granted_at timestamptz not null default now(),
  unique (rule_id, user_id)
);
comment on table loyalty_grants is 'Jede Regel belohnt eine Person einmal. [B-5]';
create index on loyalty_grants (creator_id, user_id);
create index on loyalty_grants (user_id);

do $$
declare list text;
begin
  select pg_get_constraintdef(oid) into strict list from pg_constraint
    where conname = 'offers_kind_check' and conrelid = 'offers'::regclass;
  if list not like '%''loyalty''%' then
    alter table offers drop constraint offers_kind_check;
    execute 'alter table offers add constraint offers_kind_check '
      || replace(list, '''retention''::text', '''retention''::text, ''loyalty''::text');
  end if;
end $$;
