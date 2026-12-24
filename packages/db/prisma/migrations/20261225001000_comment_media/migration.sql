-- Gespräche unter Beiträgen (I-7): Bilder und Videos am Kommentar, und auf wen jemand innerhalb eines Gesprächs antwortet.

create table comment_media (
  creator_id uuid not null references creators,
  comment_id uuid not null references comments on delete cascade,
  media_id uuid not null references media_assets,
  position integer not null,
  primary key (comment_id, media_id)
);
create index on comment_media (media_id);
comment on table comment_media is 'Bilder und Videos an einem Kommentar. [I-7]';

alter table comments add column reply_to_id uuid references comments on delete set null;
create index on comments (reply_to_id);
create index on comments (parent_id);
comment on column comments.reply_to_id is 'Antwort im selben Gespräch, auf die sich diese bezieht. Leer, wenn sie dem Kommentar darüber gilt. [I-7]';
create index on comments (creator_id, id) where deleted_at is null;
