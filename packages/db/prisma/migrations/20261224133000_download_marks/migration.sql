-- Persönliches Wasserzeichen in PDF- und Bild-Downloads (I-10).
alter table creators add column watermark_downloads boolean not null default false;
comment on column creators.watermark_downloads is 'PDF und Bilder zum Herunterladen tragen Name und Code der Person.';
create table download_marks (
  id uuid primary key default uuid_v7(),
  code text not null unique check (code ~ '^[0-9A-HJKMNP-TV-Z]{8}$'),
  creator_id uuid not null references creators (id) on delete cascade,
  media_id uuid not null references media_assets (id) on delete cascade,
  user_id uuid not null references users (id) on delete cascade,
  storage_key text unique,
  prepared_at timestamptz,
  failed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (media_id, user_id)
);
create index on download_marks (user_id);
create index on download_marks (creator_id);
create index on download_marks (prepared_at) where storage_key is not null;
comment on table download_marks is 'Wer welche Datei mit welchem Code geladen hat. Die gezeichnete Kopie selbst liegt nur einen Tag im Bucket.';
comment on column download_marks.failed_at is 'Diese Datei liess sich nicht zeichnen, etwa ein verschlüsseltes PDF. Dann gilt das Original.';
