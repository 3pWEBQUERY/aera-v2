-- Opt-in per creator. Switching off keeps sales, version history and reader state.
insert into feature_flags (key, description, enabled) values ('football', 'Football Manager und Vereinshefte', true);
create table fm_studios (
  creator_id uuid primary key references creators(id) on delete cascade,
  enabled boolean not null default false,
  token_hash bytea unique,
  overlay jsonb not null default '{}',
  paused boolean not null default false,
  next_at timestamptz not null default now()
);
create table fm_books (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null references fm_studios(creator_id) on delete cascade,
  slug text not null, title text not null, description text not null default '',
  color text not null, cover uuid references media_assets(id) on delete set null,
  mode text not null check(mode in ('career','simulation')),
  featured boolean not null default false, archived boolean not null default false,
  guest_lineup boolean not null default false, founders boolean not null default false,
  created_at timestamptz not null default now(), unique(creator_id,slug)
);
create unique index fm_featured on fm_books(creator_id) where featured;
-- An alternative timeline has a separate book with its own address, votes and sales.
create table fm_snapshots (
  id uuid primary key default uuid_v7(), book_id uuid not null references fm_books(id) on delete cascade,
  lineage uuid not null default uuid_v7(), revision int not null default 1 check(revision>0),
  digest text not null, world text not null, episode int not null check(episode>0),
  season text not null, game_day date not null, imported_at timestamptz not null default now(),
  release_at timestamptz, withdrawn_at timestamptz,
  content jsonb not null, editorial jsonb not null,
  unique(book_id, digest), unique(book_id,lineage,revision), unique(book_id,id)
);
create index fm_read on fm_snapshots(book_id,episode,game_day) where withdrawn_at is null;
create table fm_rules (
  id uuid primary key default uuid_v7(), book_id uuid not null references fm_books(id) on delete cascade,
  section text not null, season text not null default '', episode int not null default 0,
  audience text not null, tier_id uuid references tiers(id), product_id uuid references products(id),
  pass_id uuid references passes(id), terms text not null default '', created_at timestamptz not null default now(),
  unique(book_id,section,season,episode)
);
create table fm_readers (
  book_id uuid not null references fm_books(id) on delete cascade, user_id uuid not null references users(id) on delete cascade,
  episode int not null, saved text[] not null default '{}', topics text[] not null default '{}',
  favorite boolean not null default false, visits int not null default 1, blocked boolean not null default false,
  arrived_at timestamptz not null default now(), primary key(book_id,user_id)
);
create index fm_library on fm_readers(user_id);
create table fm_private (
  user_id uuid primary key references users(id) on delete cascade, content jsonb not null, updated_at timestamptz not null default now()
);
create table fm_rounds (
  id uuid primary key default uuid_v7(), book_id uuid not null references fm_books(id) on delete cascade,
  snapshot_id uuid not null, kind text not null, rules jsonb not null, closes_at timestamptz not null,
  created_at timestamptz not null default now(), result jsonb, resolved_id uuid, published_at timestamptz,
  unique(book_id,id), foreign key(book_id,snapshot_id) references fm_snapshots(book_id,id),
  foreign key(book_id,resolved_id) references fm_snapshots(book_id,id)
);
create table fm_eligible (
  round_id uuid not null references fm_rounds(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade, primary key(round_id,user_id)
);
create table fm_entries (
  id uuid primary key default uuid_v7(), book_id uuid not null references fm_books(id) on delete cascade,
  snapshot_id uuid not null, round_id uuid, user_id uuid not null references users(id) on delete cascade,
  kind text not null, body jsonb not null, state text not null default 'pending',
  parent_id uuid references fm_entries(id) on delete cascade, approval boolean not null default false,
  share_hash bytea unique, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  foreign key(book_id,snapshot_id) references fm_snapshots(book_id,id),
  foreign key(book_id,round_id) references fm_rounds(book_id,id)
);
create unique index fm_one_answer on fm_entries(round_id,user_id) where kind='answer';
create unique index fm_support on fm_entries(parent_id,user_id) where kind='support';
create index fm_contributions on fm_entries(book_id,snapshot_id,kind);
create index fm_user_entries on fm_entries(user_id);
create table fm_seats (
  id uuid primary key default uuid_v7(), round_id uuid not null references fm_rounds(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade, player text not null, status text not null,
  order_id uuid unique references orders(id), created_at timestamptz not null default now(),
  until_at timestamptz not null, slot int, unique(round_id,player,user_id)
);
create unique index fm_seat_taken on fm_seats(round_id,player,slot) where slot is not null;
create table fm_stream (
  id uuid primary key default uuid_v7(), creator_id uuid not null references fm_studios(creator_id) on delete cascade,
  event_key text not null, snapshot_id uuid references fm_snapshots(id) on delete cascade,
  entry_id uuid references fm_entries(id) on delete cascade, payload jsonb not null,
  created_at timestamptz not null default now(), shown_at timestamptz, unique(creator_id,event_key)
);
create table fm_notices (
  id uuid primary key default uuid_v7(), user_id uuid not null references users(id) on delete cascade,
  book_id uuid not null references fm_books(id) on delete cascade, event_key text not null,
  kind text not null, created_at timestamptz not null default now(), read_at timestamptz, unique(user_id,book_id,event_key)
);
create table fm_challenges (
  id uuid primary key default uuid_v7(), host_id uuid not null references fm_books(id) on delete cascade,
  guest_id uuid not null references fm_books(id) on delete cascade, rules jsonb not null,
  status text not null default 'invited', created_at timestamptz not null default now(), check(host_id<>guest_id)
);
