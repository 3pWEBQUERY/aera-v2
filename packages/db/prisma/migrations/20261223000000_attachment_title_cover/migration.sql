-- Anhänge tragen im Beitrag einen eigenen Titel, Audio dazu ein Cover. Ohne Titel gilt der Dateiname. [I-1]
alter table post_media
  add column title text check (char_length(title) between 1 and 200),
  add column cover_media_id uuid,
  add foreign key (creator_id, cover_media_id) references media_assets (creator_id, id);
create index on post_media (cover_media_id) where cover_media_id is not null;
