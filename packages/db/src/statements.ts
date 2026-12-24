import { addDays, fromLocal, toLocal } from '@aera/core/time';
import type { Db } from './index';

/** Monate der Abrechnung beginnen um Mitternacht in der Schweiz, wie die Kennzahlen der Plattform. */
const ZONE = 'Europe/Zurich';
const HOUR = 3600_000;

/** `totals` einer Abrechnung. Alle Beträge positiv, in der kleinsten Einheit der Währung. */
export interface StatementTotals {
  /** Verkauftes je Erlösart, brutto. */
  sales: { kind: string; count: number; gross_minor: number }[];
  gross_minor: number;
  processing_fee_minor: number;
  platform_fee_minor: number;
  /** Null, solange keine MWST auszuweisen ist. */
  tax_minor: number;
  /** Anteil des Creators an den Verkäufen. */
  net_minor: number;
  /** Erstattet und zurückgebucht, und was davon den Anteil kürzt. Gewonnene Rückbuchungen zählen dagegen. */
  returned_gross_minor: number;
  returned_net_minor: number;
  /** An andere abgegeben, nach Erstattungen (P-1, P-3). Fehlt in Abrechnungen von früher. */
  shared_minor?: number;
  /** Von anderen erhaltene Anteile, nach Erstattungen. */
  received_minor?: number;
  /** Anteil für geworbene Creator (W-2), nach Abzug von Erstattungen. */
  referral_minor: number;
  /** An das Auszahlungskonto überwiesen, abzüglich Zurückgeholtem. */
  transferred_minor: number;
}

/**
 * Legt für jeden abgelaufenen Monat mit Buchungen eine Abrechnung an, je Creator und Währung (ST-5). Das Kontobuch wird
 * nur ergänzt, ein vergangener Monat ändert sich also nicht mehr; Erstattungen zählen in dem Monat, in dem sie geschehen.
 */
export async function createStatements(db: Db, now = new Date()) {
  // Eine Stunde Abstand: Was kurz vor Mitternacht begann, ist dann sicher gebucht.
  const { day } = toLocal(new Date(now.getTime() - HOUR), ZONE);
  const end = fromLocal(`${day.slice(0, 7)}-01`, '00:00', ZONE);
  const statements = await db.$executeRaw`
    with entries as (
      select e.creator_id, e.currency, e.account, e.amount_minor, t.kind, t.payment_id,
        t.kind = 'split' and e.creator_id = (select p.creator_id from payments p where p.id = t.payment_id) as gives,
        date_trunc('month', e.created_at at time zone ${ZONE})::date as month
      from ledger_entries e join ledger_transactions t on t.id = e.transaction_id
      where e.creator_id is not null and e.created_at < ${end}
        and (t.kind in ('payment', 'refund', 'dispute', 'dispute_won', 'transfer', 'transfer_reversal', 'split')
          -- Beim geworbenen Creator steht dieselbe Buchung nur unter der Gebühr der Plattform.
          or (t.kind = 'referral_share' and e.account = 'referral_share'))
        and not exists (
          select from creator_statements s
          where s.creator_id = e.creator_id and s.currency = e.currency
            and s.period_start = date_trunc('month', e.created_at at time zone ${ZONE})::date)
    ), sales as (
      select creator_id, currency, month,
        jsonb_agg(jsonb_build_object('kind', kind, 'count', count, 'gross_minor', gross) order by gross desc, kind) as list
      from (
        select e.creator_id, e.currency, e.month, count(*) as count, sum(e.amount_minor)::bigint as gross,
          case when p.subscription_id is not null then 'subscription'
            else (select i.kind from order_items i where i.order_id = p.order_id order by i.id limit 1) end as kind
        from entries e join payments p on p.id = e.payment_id
        where e.kind = 'payment' and e.account = 'gross'
        group by e.creator_id, e.currency, e.month, 6
      ) each_kind group by creator_id, currency, month
    ), sums as (
      select creator_id, currency, month,
        coalesce(sum(amount_minor) filter (where kind = 'payment' and account = 'gross'), 0)::bigint as gross,
        -coalesce(sum(amount_minor) filter (where kind = 'payment' and account = 'processing_fee'), 0)::bigint as processing,
        -coalesce(sum(amount_minor) filter (where kind = 'payment' and account = 'platform_fee'), 0)::bigint as platform,
        -coalesce(sum(amount_minor) filter (where kind = 'payment' and account = 'tax'), 0)::bigint as tax,
        -coalesce(sum(amount_minor) filter (where kind = 'payment' and account = 'creator_balance'), 0)::bigint as net,
        -coalesce(sum(amount_minor) filter (where kind in ('refund', 'dispute', 'dispute_won') and account = 'gross'), 0)::bigint as returned_gross,
        coalesce(sum(amount_minor) filter (where kind in ('refund', 'dispute', 'dispute_won') and account = 'creator_balance'), 0)::bigint as returned_net,
        coalesce(sum(amount_minor) filter (where gives), 0)::bigint as shared,
        -coalesce(sum(amount_minor) filter (where kind = 'split' and not gives), 0)::bigint as received,
        -coalesce(sum(amount_minor) filter (where kind = 'referral_share'), 0)::bigint as referral,
        -coalesce(sum(amount_minor) filter (where account = 'creator_transferred'), 0)::bigint as transferred
      from entries group by creator_id, currency, month
    )
    insert into creator_statements (creator_id, period_start, currency, totals)
    select s.creator_id, s.month, s.currency, jsonb_build_object(
      'sales', coalesce(l.list, '[]'), 'gross_minor', gross, 'processing_fee_minor', processing,
      'platform_fee_minor', platform, 'tax_minor', tax, 'net_minor', net, 'returned_gross_minor', returned_gross,
      'returned_net_minor', returned_net, 'shared_minor', shared, 'received_minor', received,
      'referral_minor', referral, 'transferred_minor', transferred)
    from sums s left join sales l using (creator_id, currency, month)
    order by s.month, s.currency
    on conflict do nothing`;
  return { statements };
}

/** Was dem Creator aus einem Monat bleibt. */
export const statementResult = (totals: StatementTotals) =>
  totals.net_minor -
  totals.returned_net_minor +
  totals.referral_minor -
  (totals.shared_minor ?? 0) +
  (totals.received_minor ?? 0);

/** Letzter Tag des Monats einer Abrechnung. */
export const lastDay = (periodStart: string) => {
  const next = addDays(`${periodStart.slice(0, 7)}-28`, 4);
  return addDays(`${next.slice(0, 7)}-01`, -1);
};
