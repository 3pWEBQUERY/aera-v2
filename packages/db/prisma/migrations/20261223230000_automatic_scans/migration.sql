-- Automatische Prüfung der Uploads (A-2): je Datei und Dienst ein Ergebnis.
create unique index content_scans_automatic_key on content_scans (media_id, kind) where kind <> 'manual_sample';

-- Sperren nach einem Treffer verhängt der Worker, dahinter steht keine Person.
alter table moderation_actions alter column created_by drop not null;
