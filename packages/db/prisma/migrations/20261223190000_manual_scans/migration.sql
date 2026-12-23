-- Bis ein Prüfdienst angebunden ist, schaut die Moderation jeden Upload an (A-2). Was schon da ist, kommt zuerst.
insert into content_scans (media_id, kind)
select id, 'manual_sample' from media_assets
where status in ('processing', 'ready') and deleted_at is null and purpose in ('content', 'public_image', 'product')
order by created_at;

-- Je Datei und Art nur eine offene Prüfung.
create unique index content_scans_pending_key on content_scans (media_id, kind) where result = 'pending';
