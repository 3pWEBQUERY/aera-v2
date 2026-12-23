-- Die Kasse legt Bestellung und Mitgliedschaft an, bevor Stripe davon weiss. So findet jedes Ereignis von Stripe seine
-- Zeile, auch wenn es sehr früh eintrifft. [F-2, F-3]
alter table orders add column stripe_checkout_session_id text unique;
alter table subscriptions
  add column stripe_checkout_session_id text unique,
  alter column stripe_subscription_id drop not null,
  add check (status in ('incomplete', 'canceled') or stripe_subscription_id is not null);

-- Fortlaufende Nummern der Belege. [F-5]
create sequence receipt_numbers;
