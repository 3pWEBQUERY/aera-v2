-- Team eines Creators mit Rollen. [ST-9]
create table creator_members (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null references creators (id),
  user_id uuid references users (id),
  email citext not null,
  roles text[] not null check (cardinality(roles) > 0 and roles <@ array['editorial', 'moderation', 'inbox', 'finance']),
  invited_by uuid not null references users (id),
  invited_at timestamptz not null default now(),
  accepted_at timestamptz,
  created_at timestamptz not null default now(),
  check ((user_id is null) = (accepted_at is null)),
  unique (creator_id, email),
  unique (creator_id, user_id)
);
create index on creator_members (user_id);
create index on creator_members (email);
comment on table creator_members is 'Team eines Creators samt offenen Einladungen. Gilt nur, solange der Tarif Team-Rollen enthält. [ST-9]';
comment on column creator_members.email is 'Nur ein Konto mit dieser bestätigten Adresse kann die Einladung annehmen.';
comment on column creator_members.user_id is 'Erst nach dem Annehmen gesetzt.';

alter table sessions add column team_creator_id uuid references creators (id) on delete set null;
comment on column sessions.team_creator_id is 'Fremde Seite, für die diese Sitzung als Teammitglied handelt; leer für die eigene. [ST-9]';

alter table comments add column by_team boolean not null default false;
comment on column comments.by_team is 'Vom Team im Namen der Seite geschrieben und darum unter ihrem Namen zu sehen. [ST-9]';
