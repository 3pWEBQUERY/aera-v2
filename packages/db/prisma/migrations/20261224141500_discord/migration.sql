-- Rollen bei Discord nach Stufe. [C-5]
create table discord_servers (
  creator_id uuid primary key references creators,
  guild_id text not null unique,
  name text not null,
  status text not null default 'active' check (status in ('active', 'disconnected')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table discord_servers is 'Server eines Creators, auf dem unser Bot Rollen vergibt. Ein Server gehört zu höchstens einer Seite. [C-5]';
comment on column discord_servers.status is 'disconnected: Der Bot ist nicht mehr auf dem Server. Zuordnung und Mitglieder bleiben für das nächste Verbinden.';

create table discord_role_mappings (
  creator_id uuid not null references discord_servers on delete cascade,
  tier_id uuid not null,
  role_id text not null,
  role_name text not null,
  failed_at timestamptz,
  primary key (creator_id, tier_id),
  foreign key (creator_id, tier_id) references tiers (creator_id, id) on delete cascade
);
create index on discord_role_mappings (tier_id);
comment on table discord_role_mappings is 'Welche Rolle eine Stufe bringt. [C-5]';
comment on column discord_role_mappings.failed_at is 'Discord liess die Rolle zuletzt nicht zu, meist weil sie über jener unseres Bots steht.';

create table discord_accounts (
  user_id uuid primary key references users,
  discord_user_id text not null unique,
  name text not null,
  created_at timestamptz not null default now()
);
comment on table discord_accounts is 'Konto einer Person bei Discord. Ihr Token speichern wir nicht. [C-5]';

create table discord_members (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null references discord_servers on delete cascade,
  user_id uuid references users,
  discord_user_id text not null,
  role_ids text[] not null default '{}',
  retry_at timestamptz,
  created_at timestamptz not null default now(),
  unique (creator_id, discord_user_id)
);
create index on discord_members (user_id);
comment on table discord_members is 'Wer über uns auf dem Server ist, mit den Rollen, die wir vergeben haben. Nur diese nehmen wir wieder weg. [C-5]';
comment on column discord_members.user_id is 'Leer nach dem Trennen des Kontos: Der Worker nimmt die Rollen weg und löscht danach die Zeile.';
comment on column discord_members.role_ids is 'Sortiert, damit sich der Abgleich mit einem Vergleich begnügt.';
