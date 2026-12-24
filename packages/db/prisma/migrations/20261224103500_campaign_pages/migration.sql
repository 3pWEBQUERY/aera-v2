-- Aktionsseiten mit Countdown und Warteliste. [W-6]
create table campaign_pages (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null references creators,
  slug citext not null,
  title text not null,
  text text not null default '',
  image_media_id uuid,
  tier_id uuid,
  product_id uuid,
  post_id uuid,
  starts_at timestamptz not null,
  ends_at timestamptz,
  status text not null default 'draft' check (status in ('draft', 'published')),
  notified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (creator_id, id),
  foreign key (creator_id, image_media_id) references media_assets (creator_id, id),
  foreign key (creator_id, tier_id) references tiers (creator_id, id),
  foreign key (creator_id, product_id) references products (creator_id, id),
  foreign key (creator_id, post_id) references posts (creator_id, id),
  check (num_nonnulls(tier_id, product_id, post_id) = 1),
  check (ends_at > starts_at)
);
create unique index campaign_pages_slug on campaign_pages (creator_id, slug) where deleted_at is null;
create index on campaign_pages (starts_at) where status = 'published' and notified_at is null and deleted_at is null;
comment on table campaign_pages is 'Aktionsseite unter /aktion/<slug> zu einem Angebot: vorher Countdown und Warteliste, danach der Kauf. [W-6]';
comment on column campaign_pages.notified_at is 'Die Warteliste ist angeschrieben. Das geschieht einmal, sobald das Angebot zu kaufen ist.';

create table waitlist_entries (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null references creators,
  campaign_page_id uuid not null,
  email citext not null,
  user_id uuid references users,
  locale text not null default 'de' check (locale in ('de', 'en')),
  confirm_token_hash bytea unique,
  confirmed_at timestamptz,
  notified_at timestamptz,
  created_at timestamptz not null default now(),
  unique (campaign_page_id, email),
  foreign key (creator_id, campaign_page_id) references campaign_pages (creator_id, id)
);
create index on waitlist_entries (email);
create index on waitlist_entries (user_id) where user_id is not null;
comment on table waitlist_entries is 'Wer beim Start einer Aktion eine E-Mail will. Ohne Anmeldung zählt der Eintrag erst nach der Bestätigung. [W-6]';

do $$
declare def text := (select pg_get_constraintdef(oid) from pg_constraint where conname = 'email_messages_kind_check');
begin
  alter table email_messages drop constraint email_messages_kind_check;
  execute 'alter table email_messages add constraint email_messages_kind_check '
    || replace(def, 'ARRAY[', 'ARRAY[''waitlist''::text, ''waitlist_open''::text, ');
end $$;
