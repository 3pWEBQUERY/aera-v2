-- Ohne Nachweis werden ältere Buchungen niemals zu echten Pilotverkäufen.
alter table payments add column live_mode boolean;
alter table payouts add column live_mode boolean;

-- Eine offene Anmeldung hat noch keinen Platz. Abbrüche bleiben in der Startgruppe.
create table creator_pilot (
  id uuid primary key default uuid_v7(),
  creator_id uuid not null unique references creators on delete cascade,
  live boolean not null,
  applied_at timestamptz,
  enrolled_at timestamptz,
  slot smallint check (slot between 1 and 10),
  revision integer not null default 1 check (revision > 0),
  next_contact_on date,
  blocker text check (length(blocker) between 1 and 180),
  payout_received_on date,
  stopped_at timestamptz,
  final_metrics jsonb,
  unique (live, slot),
  check (applied_at is not null or enrolled_at is not null),
  check ((enrolled_at is null) = (slot is null)),
  check ((stopped_at is null) = (final_metrics is null)),
  check (stopped_at is null or (enrolled_at is not null and next_contact_on is null))
);

create table pilot_checkins (
  id uuid primary key default uuid_v7(),
  pilot_id uuid not null references creator_pilot on delete cascade,
  created_at timestamptz not null default now(),
  note text not null check (length(note) between 1 and 1000)
);
create index on pilot_checkins (pilot_id, created_at desc);
