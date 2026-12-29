import { DEMO_CREATORS, isDemoCreator } from '@aera/core/demo';
import type { DbLike } from '@aera/db';
import { STATS_ZONE } from './daily';

export interface PilotMilestones {
  registered_at: Date;
  created_at: Date;
  published_at: Date | null;
  first_visit_on: string | null;
  first_sale_at: Date | null;
  access_ms: number | null;
  payout_expected_on: string | null;
}

type Row = Omit<PilotMilestones, 'access_ms'> & { id: string; first_access_at: Date | null };

// Reservierte Adressen der Demos und Tests. Käuferdaten bleiben in der Datenbank.
export const testEmail = '@([^.@]+[.])*(example[.](com|net|org)|test|example|invalid|localhost|local)$';

/**
 * Ein gemeinsamer Datenstand für die ganze Gruppe, auch nach einem erneuten Veröffentlichen.
 * Bei Abos sind nur Rechte aus derselben Buchung eindeutig zuordenbar. Beide created_at
 * stammen dort aus dem Transaktionszeitpunkt von PostgreSQL. Eine Verlängerung oder ein
 * späterer Wechsel der Stufe darf die Wartezeit nicht nachträglich verändern.
 * Das Stripe-Ankunftsdatum ist ein Hinweis, kein Beleg für den Eingang auf dem Bankkonto.
 */
export async function pilotMilestones(db: DbLike, creatorIds: readonly string[], live: boolean) {
  const ids = creatorIds.filter((id) => !isDemoCreator(id.toLowerCase()));
  const results = new Map<string, PilotMilestones>();
  if (!ids.length) return results;
  const rows = await db.$queryRaw<Row[]>`
    select c.id, owner.created_at as registered_at, c.created_at,
      case when c.published_at between c.created_at and now() then c.published_at end as published_at,
      (select min(a.day)::text from analytics_daily a
        -- Wie im Ausdrucksindex analytics_daily_unique. Plattformwerte haben keinen Creator.
        where coalesce(a.creator_id, '00000000-0000-0000-0000-000000000000'::uuid) = c.id
          and a.creator_id is not null and a.metric = 'visits' and a.value > 0
          and c.published_at between c.created_at and now()
          and a.day between (c.published_at at time zone ${STATS_ZONE})::date
            and (now() at time zone ${STATS_ZONE})::date) as first_visit_on,
      sale.paid_at as first_sale_at,
      (select min(greatest(e.created_at, e.starts_at)) from entitlements e
        where e.creator_id = c.id and e.user_id = sale.user_id
          and ((e.source_type = 'order' and e.source_id = sale.order_id)
            or (e.source_type = 'subscription' and e.source_id = sale.subscription_id
              and e.created_at = sale.created_at))
          and e.created_at between sale.paid_at and now() and e.starts_at <= now()
          and (e.ends_at is null or e.ends_at > greatest(e.created_at, e.starts_at))
          and (e.revoked_at is null or e.revoked_at > greatest(e.created_at, e.starts_at))) as first_access_at,
      (select min(b.arrival_date)::text from payouts b
        where b.creator_id = c.id and (b.live_mode is true) = ${live}
          and b.status = 'paid' and b.amount_minor > 0 and b.created_at between sale.paid_at and now()
          and b.arrival_date >= (b.created_at at time zone 'UTC')::date) as payout_expected_on
    from creators c
    join users owner on owner.id = c.owner_user_id
    left join lateral (
      select p.paid_at, p.created_at, p.order_id, p.subscription_id, p.user_id
      from payments p join users buyer on buyer.id = p.user_id
      where p.creator_id = c.id and p.user_id <> c.owner_user_id
        and (p.live_mode is true) = ${live} and (not ${live} or (
          buyer.email::text !~* ${testEmail}
          and not exists (select 1 from platform_roles pr where pr.user_id=buyer.id)
          and not exists (select 1 from creators demo where demo.owner_user_id=buyer.id
            and demo.id=any(${Object.values(DEMO_CREATORS)}::uuid[]))
        ))
        and p.status in ('succeeded', 'partially_refunded') and p.gross_minor > 0
        and p.paid_at between c.created_at and now()
      order by p.paid_at, p.id limit 1
    ) sale on true
    where c.id = any(${ids}::uuid[]) and c.deleted_at is null and owner.deleted_at is null`;
  for (const { id, first_access_at, ...row } of rows) {
    results.set(id, {
      ...row,
      access_ms:
        first_access_at && row.first_sale_at ? first_access_at.getTime() - row.first_sale_at.getTime() : null,
    });
  }
  return results;
}
