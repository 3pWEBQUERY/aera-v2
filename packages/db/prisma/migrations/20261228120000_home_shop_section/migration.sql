-- Der Shop gehörte bisher zur Startseiten-Rubrik «Angebote». Link-Seiten haben eigene Bausteine.
begin;

alter table page_sections drop constraint page_sections_kind_check;
alter table page_sections add constraint page_sections_kind_check check (kind in (
  'header', 'about', 'offers', 'shop', 'posts', 'courses', 'events', 'faq',
  'link', 'heading', 'text', 'socials', 'embed', 'pictures', 'follow', 'dates', 'countdown', 'code', 'contact', 'form', 'booking',
  'spotlight', 'folder', 'quotes', 'compare'
));

-- Nur dort ergänzen, wo der Shop vorher erscheinen konnte. Entfernte Abschnitte bleiben entfernt.
-- Die Eindeutigkeit der Positionen wird am Transaktionsende geprüft.
with shops as (
  select s.creator_id, s.page_id, s.position, s.is_visible, s.content
  from page_sections s
  join pages p on p.id = s.page_id and p.kind = 'home'
  join creator_features f on f.creator_id = s.creator_id and f.feature = 'shop' and f.enabled
  where s.kind = 'offers'
), moved as (
  update page_sections s set position = s.position + 1
  from shops sh where sh.page_id = s.page_id and s.position > sh.position
), added as (
  insert into page_sections (creator_id, page_id, kind, position, is_visible, content)
  select sh.creator_id, sh.page_id, 'shop', sh.position + 1, sh.is_visible,
    -- Ein allein stehender Shop trug bisher den eigenen Titel der Angebote.
    case when sh.content ? 'title'
      and not exists (select from creator_features where creator_id = sh.creator_id and enabled and feature = 'tips')
      and not exists (select from tiers where creator_id = sh.creator_id and status = 'published')
      and not exists (select from passes where creator_id = sh.creator_id and status = 'published')
      and not exists (select from request_types where creator_id = sh.creator_id and status = 'published')
      and not exists (select from booking_types where creator_id = sh.creator_id and status = 'published')
      and not exists (select from group_sessions where creator_id = sh.creator_id and status = 'published' and starts_at > now())
    then sh.content else '{}'::jsonb end
  from shops sh
  returning page_id
)
-- Offene Editoren mit altem Stand dürfen die neue Reihenfolge nicht überschreiben.
update pages set updated_at = now() where id in (select page_id from added);

commit;
