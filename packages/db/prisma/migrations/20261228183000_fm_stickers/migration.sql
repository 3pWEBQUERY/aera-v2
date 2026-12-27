-- One idempotent membership per card. A revision keeps its lineage and album.
create table fm_stickers (
  user_id uuid not null references users(id) on delete cascade,
  book_id uuid not null references fm_books(id) on delete cascade,
  club text not null,
  season text not null,
  player text not null,
  lineage uuid not null,
  collected_at timestamptz not null default now(),
  primary key (user_id, book_id, club, season, player)
);
create index fm_stickers_book on fm_stickers(book_id);
