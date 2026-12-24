-- Zweite Sprache einer Creator-Seite (S-8). creators.locale ist die Sprache, in der die Seite geschrieben ist.
create table page_translations (
  creator_id uuid not null references creators (id) on delete cascade,
  locale text not null check (locale in ('de', 'en')),
  is_published boolean not null default false,
  texts jsonb not null default '{}',
  updated_at timestamptz not null default now(),
  primary key (creator_id, locale)
);
create trigger page_translations_touch before update on page_translations for each row execute function touch_updated_at();
comment on column page_translations.texts is 'Übersetzung je Originaltext. Ändert sich das Original, gilt es wieder selbst, bis es neu übersetzt ist.';
