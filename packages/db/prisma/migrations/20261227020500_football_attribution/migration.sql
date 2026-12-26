-- A membership has exactly one origin, even when several books use the same tier.
create table fm_joins (
 subscription_id uuid primary key references subscriptions(id),
 book_id uuid not null references fm_books(id),
 episode int not null check (episode >= 0)
);
create index fm_joins_by_book on fm_joins(book_id, episode);
create index fm_sales_by_book on fm_sales(book_id, episode);

-- Only a reserved seat proves an older subscription's origin. Never guess from today's rules.
insert into fm_joins (subscription_id, book_id, episode)
select s.subscription_id, r.book_id, f.episode
from fm_seats s join fm_rounds r on r.id=s.round_id
join fm_snapshots f on f.id=r.snapshot_id and f.book_id=r.book_id
where s.subscription_id is not null;
