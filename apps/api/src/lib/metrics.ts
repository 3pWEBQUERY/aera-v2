import { addDays, fromLocal } from '@aera/core/time';
import type { DbLike } from '@aera/db';

const ZONE = 'Europe/Zurich';
type Currency = 'CHF' | 'EUR' | 'USD';

/**
 * Kennzahlen der Plattform (A-8) und Auswertung des Onboardings (ON-11), beide Tage eingeschlossen. Tage beginnen um
 * Mitternacht in der Schweiz. Alles kommt aus den Buchungen selbst, darum stimmt es auch nach Erstattungen.
 */
export async function platformMetrics(db: DbLike, from: string, to: string) {
  const start = fromLocal(from, '00:00', ZONE);
  const end = fromLocal(addDays(to, 1), '00:00', ZONE);
  const [days, revenue, [creators], steps, [draft]] = await Promise.all([
    // Bezahltes Volumen je Tag. Erstattetes zählt mit, denn bezahlt war es.
    db.$queryRaw<{ day: string; currency: Currency; value: bigint }[]>`
      select to_char(paid_at at time zone ${ZONE}, 'YYYY-MM-DD') as day, currency::text as currency,
        sum(gross_minor)::bigint as value
      from payments
      where paid_at >= ${start} and paid_at < ${end} and status not in ('processing', 'failed')
      group by 1, 2 order by 1, 2`,
    // Anteile stehen negativ im Kontobuch; Erstattungen kürzen den Erlös. Einnahmen aus Pro sind dabei.
    db.$queryRaw<{ currency: Currency; value: bigint }[]>`
      select currency::text as currency, -sum(amount_minor)::bigint as value
      from ledger_entries
      where account = 'platform_fee' and created_at >= ${start} and created_at < ${end}
      group by 1 order by 1`,
    db.$queryRaw<{ active: number; online: number; payout: number }[]>`
      select
        count(*) filter (where c.status = 'published' and (
          exists (select 1 from posts p where p.creator_id = c.id and p.status = 'published' and p.deleted_at is null
            and p.published_at >= ${start} and p.published_at < ${end})
          or exists (select 1 from payments y where y.creator_id = c.id and y.status not in ('processing', 'failed')
            and y.paid_at >= ${start} and y.paid_at < ${end})))::int as active,
        count(*) filter (where c.status = 'published')::int as online,
        count(*) filter (where a.payouts_enabled)::int as payout
      from creators c left join payout_accounts a on a.creator_id = c.id
      where c.status <> 'deleted'`,
    // Wer im Zeitraum einen Schritt begonnen hat, und ob er ihn bis heute geschafft hat.
    db.$queryRaw<{ step: number; entered: number; completed: number }[]>`
      select e.step::int as step, count(*)::int as entered,
        count(*) filter (where exists (select 1 from onboarding_events d
          where d.creator_id = e.creator_id and d.step = e.step and d.event in ('completed', 'skipped')))::int as completed
      from onboarding_events e
      where e.event = 'entered' and e.occurred_at >= ${start} and e.occurred_at < ${end}
      group by 1`,
    db.$queryRaw<{ seconds: number | null }[]>`
      select round(percentile_cont(0.5) within group (order by extract(epoch from d.done - e.occurred_at)))::int as seconds
      from onboarding_events e
      join lateral (select min(occurred_at) as done from onboarding_events
        where creator_id = e.creator_id and step = 5 and event in ('completed', 'skipped')) d on d.done is not null
      where e.step = 1 and e.event = 'entered' and e.occurred_at >= ${start} and e.occurred_at < ${end}`,
  ]);
  const volume = new Map<Currency, number>();
  for (const { currency, value } of days) volume.set(currency, (volume.get(currency) ?? 0) + Number(value));
  const money = ([currency, amount_minor]: [Currency, number]) => ({ amount_minor, currency });
  return {
    from,
    to,
    volume: [...volume].sort().map(money),
    platform_revenue: revenue.map((row) => money([row.currency, Number(row.value)])),
    active_creators: creators!.active,
    creators_online: creators!.online,
    creators_with_payout: creators!.payout,
    onboarding: [1, 2, 3, 4, 5].map((step) => {
      const { entered = 0, completed = 0 } = steps.find((row) => row.step === step) ?? {};
      const drop_off_bps = entered ? Math.round(((entered - completed) / entered) * 10_000) : 0;
      return { step, entered, completed, drop_off_bps };
    }),
    median_seconds_to_draft: draft!.seconds,
    series: days.map(({ day, currency, value }) => ({
      day,
      metric: 'volume',
      value: Number(value),
      currency,
    })),
  };
}
