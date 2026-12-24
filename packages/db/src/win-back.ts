import type { Db } from './index';

/*
 * Rückgewinnung (B-4): 30, 60 und 90 Tage nach dem Ende einer Mitgliedschaft bekommt die Person das Angebot, das der
 * Creator dafür festgelegt hat. Eingelöst wird es in der Kasse über den persönlichen Link.
 */

/** So lange gilt ein Angebot nach der E-Mail. */
export const WIN_BACK_VALID_DAYS = 14;
/** So viele Tage lang holt der Worker Versäumtes nach. Wer das Angebot neu einschaltet, schreibt keine alten Mitglieder an. */
const LATE_DAYS = 7;
const BATCH = 100;

interface Due {
  id: string;
  creator_id: string;
  user_id: string;
  days: number;
  percent_off: number;
  duration_months: number;
}

/**
 * Legt fällige Angebote an und reiht ihre E-Mails ein. Wer wieder Mitglied ist, eine
 * Stufe geschenkt bekam, nie bezahlt oder zuletzt Geld zurückverlangt hat, gesperrt ist oder in den letzten zwölf Monaten
 * schon so zurückkam, bekommt keines.
 */
export async function queueWinBacks(db: Db, queue: (offerId: string) => Promise<unknown>) {
  const due = await db.$queryRaw<Due[]>`
    select s.id, s.creator_id, s.user_id, w.days, w.percent_off, w.duration_months
    from win_back_steps w
    join subscriptions s on s.creator_id = w.creator_id and s.status = 'canceled'
      and s.ended_at between now() - make_interval(days => w.days + ${LATE_DAYS}::int) and now() - make_interval(days => w.days)
    join creators c on c.id = s.creator_id and c.status = 'published'
    join payout_accounts a on a.creator_id = c.id and a.payouts_enabled
    join users u on u.id = s.user_id and u.status = 'active' and u.email is not null
    where not exists (select from offers o where o.won_back_from = s.id and o.win_back_days = w.days)
      and not exists (select from subscriptions o
        where o.creator_id = s.creator_id and o.user_id = s.user_id and o.status <> 'incomplete'
          and (o.ended_at is null or o.ended_at > s.ended_at))
      and not exists (select from entitlements e
        where e.creator_id = s.creator_id and e.user_id = s.user_id and e.resource_type = 'tier'
          and e.revoked_at is null and (e.ends_at is null or e.ends_at > now()))
      and exists (select from creator_features f
        where f.creator_id = s.creator_id and f.feature = 'memberships' and f.enabled)
      and exists (select from prices p join tiers t on t.id = p.tier_id
        where t.creator_id = s.creator_id and t.status = 'published' and p.billing_interval = 'month'
          and p.valid_until is null)
      and (select p.status from payments p
        where p.subscription_id = s.id and p.status in ('succeeded', 'partially_refunded', 'refunded', 'disputed')
        order by p.created_at desc limit 1) = 'succeeded'
      and not exists (select from conversations v
        where v.creator_id = s.creator_id and v.user_id = s.user_id and v.blocked_at is not null)
      and not exists (select from deletion_requests d where d.user_id = c.owner_user_id and d.status = 'scheduled')
      and not exists (select from offers o
        where o.creator_id = s.creator_id and o.user_id = s.user_id and o.kind = 'win_back'
          and o.redeemed_at > now() - interval '12 months')
    order by s.ended_at limit ${BATCH}`;
  for (const { id: won_back_from, days: win_back_days, ...terms } of due) {
    const { id } = await db.offers.create({
      data: { ...terms, kind: 'win_back', won_back_from, win_back_days },
    });
    try {
      await queue(id);
    } catch (err) {
      // Sonst gälte das Angebot als verschickt.
      await db.offers.delete({ where: { id } });
      throw err;
    }
  }
}
