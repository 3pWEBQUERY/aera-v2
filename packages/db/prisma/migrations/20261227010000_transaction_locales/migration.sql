-- Gäste erhalten auch spätere Termin- und Kampagnenmails in der Sprache ihrer Anmeldung.
alter table link_bookings
  drop constraint link_bookings_locale_check,
  add constraint link_bookings_locale_check check (locale in ('de', 'en', 'es', 'fr', 'it', 'nl', 'pt'));
alter table waitlist_entries
  drop constraint waitlist_entries_locale_check,
  add constraint waitlist_entries_locale_check check (locale in ('de', 'en', 'es', 'fr', 'it', 'nl', 'pt'));
