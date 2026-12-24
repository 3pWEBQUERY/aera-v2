-- Gast-Beiträge: Ein Creator schreibt für die Seite eines anderen. [P-4]
create table guest_posts (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null references creators,
  guest_id uuid not null references creators,
  share_bps int not null check (share_bps = 0 or share_bps between 100 and 9000),
  topic text,
  note text,
  status text not null default 'invited' check (status in ('invited', 'submitted', 'declined', 'ended')),
  source_post_id uuid,
  post_id uuid,
  split_id uuid references splits,
  invited_by uuid not null references users,
  invited_at timestamptz not null default now(),
  submitted_at timestamptz,
  ended_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (guest_id, source_post_id) references posts (creator_id, id),
  foreign key (creator_id, post_id) references posts (creator_id, id),
  unique (creator_id, post_id),
  check (guest_id <> creator_id),
  check ((status = 'submitted') = (post_id is not null)),
  check (status <> 'submitted' or submitted_at is not null),
  check ((status in ('declined', 'ended')) = (ended_at is not null))
);
create index on guest_posts (creator_id, id desc);
create index on guest_posts (guest_id, id desc);
comment on table guest_posts is 'Einladung, einen Beitrag für die Seite von creator_id zu schreiben. Eine Einladung ergibt höchstens einen Beitrag. [P-4]';
comment on column guest_posts.topic is 'Worum es gehen soll, aus der Einladung.';
comment on column guest_posts.note is 'Was noch fehlt, wenn der Beitrag zurückgeht.';
comment on column guest_posts.source_post_id is 'Beitrag des Gasts, von dem der eingereichte eine Kopie ist.';
comment on column guest_posts.post_id is 'Kopie auf der Seite von creator_id. Sie entsteht beim Einreichen als Entwurf und gehört ganz dieser Seite.';
comment on column guest_posts.split_id is 'Anteil des Gasts am Einzelverkauf dieses Beitrags, ab dem Einreichen. Leer, wenn keiner abgemacht ist.';

alter table media_assets add column copied_from uuid references media_assets on delete set null;
create index on media_assets (copied_from) where copied_from is not null;
comment on column media_assets.copied_from is 'Datei, aus der der Worker diese kopiert, für Gast-Beiträge. [P-4]';
