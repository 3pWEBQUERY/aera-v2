-- Die Link-Seite besteht neu aus Bausteinen, je einer Zeile. So hat jeder Link eine Kennung, unter der Klicks zählen. [S-5]
alter table pages add column settings jsonb not null default '{}';
comment on column pages.settings is 'Aussehen und Umleitung der Link-Seite (packages/core/src/link-page.ts). [S-5]';

alter table page_sections drop constraint page_sections_kind_check;

-- Eigene Links standen gesammelt im Abschnitt «links». Jeder wird zu einem Baustein an derselben Stelle.
insert into page_sections (creator_id, page_id, kind, position, is_visible, content)
select s.creator_id, s.page_id, 'link', s.position * 1000 + item.n::integer, s.is_visible, item.content
from page_sections s
join pages p on p.id = s.page_id and p.kind = 'links'
cross join jsonb_array_elements(coalesce(s.content -> 'items', '[]')) with ordinality as item (content, n)
where s.kind = 'links';

update page_sections s set position = s.position * 1000
from pages p
where p.id = s.page_id and p.kind = 'links' and s.kind not in ('links', 'link');

delete from page_sections where kind = 'links';

update page_sections s set position = sorted.position
from (
  select s.id, row_number() over (partition by s.page_id order by s.position) - 1 as position
  from page_sections s join pages p on p.id = s.page_id and p.kind = 'links'
) sorted
where sorted.id = s.id;

-- Die Eindeutigkeit der Reihenfolge wird sonst erst am Schluss geprüft, und so lange lässt sich die Tabelle nicht ändern.
set constraints all immediate;
alter table page_sections add constraint page_sections_kind_check check (kind in (
  'header', 'about', 'offers', 'posts', 'courses', 'events', 'faq',
  'link', 'heading', 'text', 'socials', 'embed', 'pictures', 'follow', 'dates', 'countdown', 'code', 'contact'
));
