-- Umsatz teilen: Vereinbarungen mit anderen Creatorn und Mitwirkenden. [P-1, P-3]
create table splits (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null references creators,
  recipient_id uuid references creators,
  email citext,
  scope text not null check (scope in ('page', 'post', 'product', 'course')),
  post_id uuid,
  product_id uuid,
  course_id uuid,
  kinds text[] not null default '{}' check (kinds <@ array['memberships', 'posts', 'products', 'contact', 'tips']),
  role text,
  share_bps int not null check (share_bps between 100 and 9000),
  status text not null default 'invited' check (status in ('invited', 'active', 'declined', 'ended')),
  invited_by uuid not null references users,
  invited_at timestamptz not null default now(),
  accepted_at timestamptz,
  ended_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (creator_id, post_id) references posts (creator_id, id),
  foreign key (creator_id, product_id) references products (creator_id, id),
  foreign key (creator_id, course_id) references courses (creator_id, id),
  check (recipient_id <> creator_id),
  check (status = 'ended' or status = 'declined' or num_nonnulls(recipient_id, email) > 0),
  check (status <> 'active' or recipient_id is not null),
  check (status = 'invited' or accepted_at is not null or ended_at is not null),
  check ((status in ('declined', 'ended')) = (ended_at is not null)),
  check ((scope = 'post') = (post_id is not null)),
  check ((scope = 'product') = (product_id is not null)),
  check ((scope = 'course') = (course_id is not null)),
  check ((scope = 'page') = (cardinality(kinds) > 0))
);
create index on splits (creator_id);
create index on splits (recipient_id);
create index on splits (email) where recipient_id is null;
comment on table splits is 'Vereinbarung über einen Anteil an künftigen Zahlungen: an einem Beitrag, einem Produkt, einem Kurs oder an der ganzen Seite. Gilt vom Annehmen bis zum Beenden und wird nie geändert, nur beendet und neu angelegt. [P-1, P-3]';
comment on column splits.recipient_id is 'Seite, die den Anteil bekommt. Bei einer Einladung per E-Mail erst nach dem Annehmen gesetzt.';
comment on column splits.kinds is 'Nur bei scope page: an welchen Einnahmen der Anteil gilt.';
comment on column splits.role is 'Wofür der Anteil ist, etwa Schnitt oder Moderation. Freier Text.';

create table split_shares (
  id uuid primary key default uuid_v7(),
  payment_id uuid not null references payments,
  creator_id uuid not null references creators,
  split_id uuid references splits,
  amount_minor bigint not null check (amount_minor > 0),
  created_at timestamptz not null default now()
);
create unique index split_shares_once on split_shares (payment_id, creator_id, coalesce(split_id, '00000000-0000-0000-0000-000000000000'));
create index on split_shares (creator_id, id desc);
create index on split_shares (split_id);
comment on table split_shares is 'Was eine Zahlung wem gab, vor Erstattungen. creator_id ist die Seite, die den Anteil bekommt. [P-1, P-3]';

alter table order_items add column bundle_values jsonb;
comment on column order_items.bundle_values is 'Normaler Preis jedes Inhalts beim Kauf des Bundles, nach Kennung. Danach verteilt sich der Betrag auf die Inhalte. [P-1]';

-- Die neuen Arten kommen zu den bestehenden dazu, damit Werte anderer Migrationen bleiben.
do $do$
declare
  change record;
begin
  for change in
    select c.conname as name, c.conrelid::regclass as target, pg_get_constraintdef(c.oid) as known
    from pg_constraint c
    where c.conname in ('ledger_transactions_kind_check', 'transfers_kind_check')
  loop
    if position('ARRAY[' in change.known) = 0 then
      raise exception '% sieht anders aus als erwartet', change.name;
    end if;
    execute format('alter table %s drop constraint %I', change.target, change.name);
    execute format('alter table %s add constraint %I %s', change.target, change.name,
      replace(change.known, 'ARRAY[', 'ARRAY[''split''::text, '));
  end loop;
end
$do$;
alter table transfers add constraint transfers_split_check check (kind <> 'split' or payment_id is not null);
create index on transfers (payment_id);
