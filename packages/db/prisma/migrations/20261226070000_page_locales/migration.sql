-- Vorhandene Konten, Originale und Übersetzungen bleiben erhalten.
alter table users
  drop constraint users_locale_check,
  add constraint users_locale_check check (locale in ('de', 'en', 'es', 'fr', 'it', 'nl', 'pt'));
alter table creators
  drop constraint creators_locale_check,
  add constraint creators_locale_check check (locale in ('de', 'en', 'es', 'fr', 'it', 'nl', 'pt'));
alter table page_translations
  drop constraint page_translations_locale_check,
  add constraint page_translations_locale_check check (locale in ('de', 'en', 'es', 'fr', 'it', 'nl', 'pt'));
