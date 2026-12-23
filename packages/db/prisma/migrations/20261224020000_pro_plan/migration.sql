-- Der Pro-Tarif lässt sich im Studio abschliessen und kündigen. [S-7]
-- Preis bei Stripe. Wer monthly_price_minor ändert, leert dieses Feld; der neue Preis entsteht mit dem nächsten Kauf.
alter table plans add column stripe_price_id text unique;
-- Höchstens eine offene Zahlung je Creator, damit niemand den Tarif zweimal bezahlt.
alter table creators add column plan_checkout_session_id text unique;
alter table creator_plans
  add column current_period_start timestamptz,
  add column cancel_at_period_end boolean not null default false,
  add column payment_method_id uuid references payment_methods;
create index on creator_plans (payment_method_id);
