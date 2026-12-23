-- Jede fertig eingerichtete Seite bekommt ihre Link-Seite. Neue entstehen im Onboarding. [S-5]
with made as (
  insert into pages (creator_id, kind)
  select creator_id, 'links' from pages where kind = 'home'
  on conflict (creator_id, kind) do nothing
  returning id, creator_id
)
insert into page_sections (creator_id, page_id, kind, position)
select made.creator_id, made.id, s.kind, s.position
from made cross join (values ('header', 0), ('links', 1), ('offers', 2), ('posts', 3)) as s (kind, position);
