-- Creatoren laden eigene Pakete mit Profilbildern für Mitglieder ohne eigenes Bild hoch.
-- Der neue Wert kommt zu den bestehenden dazu, damit Werte anderer Migrationen bleiben.
do $do$
declare
  known text;
begin
  select pg_get_constraintdef(oid) into strict known from pg_constraint where conname = 'media_assets_purpose_check';
  if position('ARRAY[' in known) = 0 then
    raise exception 'media_assets_purpose_check sieht anders aus als erwartet';
  end if;
  alter table media_assets drop constraint media_assets_purpose_check;
  execute 'alter table media_assets add constraint media_assets_purpose_check '
    || replace(known, 'ARRAY[', 'ARRAY[''avatar_pack''::text, ');
end
$do$;

create table avatar_packs (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null references creators,
  name text not null check (name <> ''),
  created_at timestamptz not null default now()
);
create index on avatar_packs (creator_id, id);

create table avatar_pack_images (
  pack_id uuid not null references avatar_packs on delete cascade,
  media_id uuid not null references media_assets on delete cascade,
  position int not null,
  primary key (pack_id, media_id)
);
-- Der Zugriff auf ein Bild und das Aufräumen fragen, ob es in einem Paket steckt.
create index on avatar_pack_images (media_id);

alter table creators add column own_avatar_pack_id uuid references avatar_packs on delete set null;
alter table creators add constraint creators_one_avatar_pack check (avatar_pack is null or own_avatar_pack_id is null);
create index on creators (own_avatar_pack_id) where own_avatar_pack_id is not null;
comment on column creators.own_avatar_pack_id is 'Selbst hochgeladenes Paket. Es gilt anstelle von avatar_pack.';
