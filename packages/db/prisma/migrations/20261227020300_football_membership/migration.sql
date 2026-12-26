-- A reservation belongs to at most one checkout. Renewal events must never
-- issue an additional place or extend the originally agreed sponsorship.
alter table fm_seats
  add column subscription_id uuid unique references subscriptions(id),
  add column activated_at timestamptz,
  add constraint fm_seat_one_purchase check (order_id is null or subscription_id is null);
update fm_seats set activated_at = created_at where status = 'active';
