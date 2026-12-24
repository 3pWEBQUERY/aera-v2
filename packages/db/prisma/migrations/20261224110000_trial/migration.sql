-- Probezeit (E-10): Neue Mitglieder zahlen erst nach einigen Tagen.
alter table tiers add column trial_days smallint check (trial_days between 1 and 14);
comment on column tiers.trial_days is 'So viele Tage ist eine neue Mitgliedschaft kostenlos; leer heisst ohne Probezeit. [E-10]';

alter table subscriptions
  add column trial_ends_at timestamptz,
  add column trial_converted_at timestamptz,
  add column trial_notices smallint not null default 0;
comment on column subscriptions.trial_ends_at is 'Bis dahin kostet die Mitgliedschaft nichts; leer ohne Probezeit. [E-10]';
comment on column subscriptions.trial_converted_at is 'Ab dann zählt sie zum wiederkehrenden Umsatz.';
comment on column subscriptions.trial_notices is 'Verschickte E-Mails zur Probezeit: 1 Beginn, 2 baldiges Ende.';
create index subscriptions_trial on subscriptions (trial_ends_at)
  where trial_ends_at is not null and trial_converted_at is null and ended_at is null;

alter table subscription_events drop constraint subscription_events_type_check;
alter table subscription_events add constraint subscription_events_type_check
  check (type in ('started', 'renewed', 'upgraded', 'downgraded', 'interval_changed', 'paused', 'resumed', 'payment_failed', 'payment_recovered', 'cancel_scheduled', 'cancel_reverted', 'canceled', 'retention_accepted', 'trial_converted'));
