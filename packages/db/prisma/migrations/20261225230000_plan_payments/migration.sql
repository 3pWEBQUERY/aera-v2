-- Zahlungen für Tarife im Admin-Bereich (A-6). Das Kontobuch kennt ihren Creator absichtlich nicht, damit sie nicht in
-- seine Abrechnung geraten. Wer bezahlt hat und wofür, steht darum hier daneben; Betrag und Währung bleiben im Kontobuch.
create table plan_payments (
  id uuid primary key references ledger_transactions,
  creator_id uuid not null references creators,
  plan_code text not null references plans,
  paid_at timestamptz not null,
  refunded_minor bigint not null default 0 check (refunded_minor >= 0),
  disputed_minor bigint not null default 0 check (disputed_minor >= 0)
);
create index on plan_payments (creator_id);
comment on table plan_payments is 'Zu einer Buchung plan/<Belastung> im Kontobuch: welcher Creator welchen Tarif bezahlt hat. [S-7, A-6]';

-- Bisherige Zahlungen, soweit Betrag und Zeit genau einen Tarif treffen. Gebucht wurden sie erst nach der Zahlung;
-- alle stammen aus dem ersten Monat, darum gilt der Beginn der laufenden Zeit.
insert into plan_payments (id, creator_id, plan_code, paid_at)
select t.id, min(c.creator_id::text)::uuid, min(c.plan_code), least(min(c.current_period_start), t.created_at)
from ledger_transactions t
join ledger_entries e on e.transaction_id = t.id and e.account = 'gross'
join plans p on p.monthly_price_minor = e.amount_minor and p.currency = e.currency
join creator_plans c on c.plan_code = p.code and c.stripe_subscription_id is not null
  and c.started_at <= t.created_at and (c.ended_at is null or c.ended_at >= t.created_at)
where t.kind = 'payment' and t.source_key like 'plan/%'
group by t.id
having count(*) = 1;
