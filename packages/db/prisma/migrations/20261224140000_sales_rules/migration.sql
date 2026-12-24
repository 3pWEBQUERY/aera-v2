-- Verkaufsregeln je Beitrag: Mitgliederpreis, Zeit- und Mengenregeln, Miete und Schalter. [V-9 bis V-14]
alter table posts add column sales_rules jsonb not null default '{}'
  check (jsonb_typeof(sales_rules) = 'object');
comment on column posts.sales_rules is 'Regeln zum Einzelkauf, Aufbau in packages/core/src/sales-rules.ts. Was fehlt, ist nicht eingeschaltet. [V-9 bis V-14]';
create index on posts (published_at) where sales_rules->'later_price' <> 'null'::jsonb;

-- Bei einer Miete steht hier, wie lange der Zugang ab der Zahlung reicht. Spätere Änderungen am Beitrag ändern das nicht.
alter table order_items add column access_hours int check (access_hours > 0);
comment on column order_items.access_hours is 'Miete in Stunden; leer heisst dauerhaft. [V-12]';

-- Auch Beiträge lassen sich verschenken.
alter table gifts
  alter column tier_id drop not null,
  alter column months drop not null,
  add column post_id uuid,
  add foreign key (creator_id, post_id) references posts (creator_id, id),
  add constraint gifts_target_check
    check ((post_id is null) = (tier_id is not null) and (tier_id is null) = (months is null));
comment on table gifts is 'Verschenkte Mitgliedschaften und Beiträge. Eingelöst wird daraus ein Zugriffsrecht mit source_type gift. [E-10, V-14]';
