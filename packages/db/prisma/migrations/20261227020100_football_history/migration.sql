-- Preserve expired checkout references so a late payment can never claim a newer reservation.
alter table fm_seats drop constraint fm_seats_round_id_player_user_id_key;
create unique index fm_current_seat on fm_seats(round_id,player,user_id)
 where status in ('active','reserved','wait','application');
create index fm_personal_seats on fm_seats(user_id,created_at);
create index fm_sponsor_product on fm_rounds((rules->>'product')) where kind='sponsor';
-- Do not store fan names or votes in the immutable record of a correction.
create table fm_results (
 id uuid primary key default uuid_v7(), round_id uuid not null references fm_rounds(id) on delete cascade,
 start_id uuid not null references fm_snapshots(id), end_id uuid not null references fm_snapshots(id),
 result jsonb not null, recorded_at timestamptz not null default now(), unique(round_id,start_id,end_id)
);
create table fm_previews (
 book_id uuid not null references fm_books(id) on delete cascade,
 user_id uuid not null references users(id) on delete cascade,
 episode int not null, created_at timestamptz not null default now(), primary key(book_id,user_id,episode)
);
create table fm_sales (
 book_id uuid not null references fm_books(id), episode int not null, order_id uuid primary key references orders(id)
);
