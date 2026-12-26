-- A scheduled replacement remains a draft until recalculation and publication commit together.
alter table fm_snapshots add column scheduled_at timestamptz,
 add column replaces_id uuid, add column schedule_error text,
 add constraint fm_replaces foreign key(book_id,replaces_id) references fm_snapshots(book_id,id);
create index fm_due on fm_snapshots(scheduled_at) where scheduled_at is not null and withdrawn_at is null;
alter table fm_notices add column push_queued_at timestamptz;
-- No historical push when a reader opts in later.
update fm_notices set push_queued_at=now();
create index fm_push_pending on fm_notices(created_at) where push_queued_at is null and read_at is null;
alter table fm_decisions add column target_id uuid references fm_entries(id) on delete set null,
 add column player text;
alter table fm_books add column founder_limit integer not null default 20 check(founder_limit between 1 and 10000);
