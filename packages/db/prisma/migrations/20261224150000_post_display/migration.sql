-- Anzeige der Beiträge auf der Creator-Seite. Felder und Startwerte: packages/core/src/post-display.ts. [S-4]
alter table themes add column post_display jsonb not null default '{}' check (jsonb_typeof(post_display) = 'object');
