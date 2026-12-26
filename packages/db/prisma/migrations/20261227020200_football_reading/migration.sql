-- Limit bytes read before materialising JSON; an older record without a size counts as a full packet.
alter table fm_snapshots add column packet_bytes integer check (packet_bytes>0);
-- A decision may be visible later than the original suggestion. Preserve the submission, discussion and evidence.
create table fm_decisions (
 id uuid primary key default uuid_v7(),
 entry_id uuid not null references fm_entries(id) on delete cascade,
 book_id uuid not null references fm_books(id) on delete cascade,
 snapshot_id uuid not null,
 status text not null, note text not null, video text not null,
 created_at timestamptz not null default now(),
 foreign key (book_id,snapshot_id) references fm_snapshots(book_id,id)
);
create index fm_decision_date on fm_decisions(entry_id,created_at desc);
