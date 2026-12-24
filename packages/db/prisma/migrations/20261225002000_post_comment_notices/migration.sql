-- Der Creator erfährt von neuen Kommentaren zu seinen Beiträgen: an der Glocke und auf seinen Geräten, ohne E-Mail. [I-7]
alter table community_notices add column post_comment_id uuid references comments on delete cascade;
create index on community_notices (post_comment_id) where post_comment_id is not null;
comment on column community_notices.post_comment_id is 'Kommentar unter einem Beitrag, bei der Art post_comment.';

-- Die neuen Werte kommen zu den bestehenden dazu, damit Werte anderer Migrationen bleiben.
do $do$
declare
  change record;
begin
  for change in
    select c.conname as name, c.conrelid::regclass as target, pg_get_constraintdef(c.oid) as known
    from pg_constraint c where c.conname in ('community_notices_kind_check', 'notification_prefs_kind_check')
  loop
    if position('ARRAY[' in change.known) = 0 then
      raise exception '% sieht anders aus als erwartet', change.name;
    end if;
    execute format('alter table %s drop constraint %I', change.target, change.name);
    execute format('alter table %s add constraint %I %s', change.target, change.name,
      replace(change.known, 'ARRAY[', 'ARRAY[''post_comment''::text, '));
  end loop;
end
$do$;
