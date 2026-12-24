-- Gemeinsame Bundles: mehrere Creator verkaufen Produkte zusammen zu einem Preis. [P-2]
create table bundle_partners (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null,
  bundle_id uuid not null,
  partner_id uuid not null references creators,
  share_bps int not null check (share_bps between 100 and 9000),
  status text not null default 'invited' check (status in ('invited', 'active', 'declined', 'ended')),
  invited_by uuid not null references users,
  invited_at timestamptz not null default now(),
  accepted_at timestamptz,
  ended_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (creator_id, bundle_id) references bundles (creator_id, id),
  check (partner_id <> creator_id),
  check (status <> 'active' or accepted_at is not null),
  check ((status in ('declined', 'ended')) = (ended_at is not null))
);
create unique index bundle_partners_open on bundle_partners (bundle_id, partner_id) where status in ('invited', 'active');
create index on bundle_partners (partner_id);
create index on bundle_partners (creator_id);
comment on table bundle_partners is 'Wer bei einem gemeinsamen Bundle mitmacht und welchen Anteil er bekommt. Das Bundle gehört creator_id. Es ruht, solange jemand noch nicht zugesagt hat. [P-2]';
comment on column bundle_partners.invited_at is 'Wann die Bedingungen zuletzt vorgelegt wurden. Ändert sich der Preis, ist eine neue Zusage nötig.';
comment on column bundle_partners.accepted_at is 'Letzte Zusage. Zusammen mit status invited heisst das: Der Preis hat sich seither geändert.';

-- Ein Produkt im Bundle kann jetzt einer anderen Seite gehören als das Bundle.
alter table bundle_items add column product_creator_id uuid;
update bundle_items set product_creator_id = creator_id;
alter table bundle_items
  alter column product_creator_id set not null,
  drop constraint bundle_items_creator_id_product_id_fkey,
  add foreign key (product_creator_id, product_id) references products (creator_id, id);
comment on column bundle_items.product_creator_id is 'Seite, der das Produkt gehört: der Creator des Bundles oder jemand aus bundle_partners. [P-2]';

alter table order_items
  add column bundle_shares jsonb,
  add constraint order_items_bundle_shares_check check (bundle_shares is null or kind = 'bundle');
comment on column order_items.bundle_shares is 'Bei einem gemeinsamen Bundle der Anteil jedes Partners in Basispunkten, nach Kennung der Seite, wie er beim Kauf galt. [P-2]';
