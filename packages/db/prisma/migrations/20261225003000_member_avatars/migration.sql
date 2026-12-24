-- Mitglieder laden im Konto ein Profilbild hoch. Es gehört der Person, keinem Creator.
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
    || replace(known, 'ARRAY[', 'ARRAY[''avatar''::text, ');
end
$do$;

-- Der Zugriff auf ein Bild und das Aufräumen fragen, wer es gerade trägt.
create index on users (avatar_media_id) where avatar_media_id is not null;
