-- Ein Creator kann mehrere Link-Seiten haben, etwa je Kampagne eine. [S-5]
alter table pages add column slug text not null default '';
alter table pages add column name text;
alter table pages add constraint pages_slug_check check (
  slug = '' or (kind = 'links' and name is not null and slug ~ '^[a-z0-9]([a-z0-9-]{0,38}[a-z0-9])?$'));
alter table pages drop constraint pages_creator_id_kind_key;
alter table pages add constraint pages_creator_id_kind_slug_key unique (creator_id, kind, slug);
comment on column pages.slug is 'Teil der Adresse einer weiteren Link-Seite; leer bei der Hauptseite und der ersten Link-Seite.';
comment on column pages.name is 'Name einer weiteren Link-Seite, nur im Studio zu sehen.';
