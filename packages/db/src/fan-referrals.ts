import { REWARD_WAIT_DAYS, REWARDS_PER_YEAR } from '@aera/core/growth';
import type { Db, DbLike, payments } from './index';
import { updateMembership } from './memberships';

/*
 * Fans empfehlen einen Creator weiter (W-4). Wer über ihren Link zum ersten Mal etwas kauft, bringt ihnen Guthaben oder
 * einen Freimonat. Die Belohnung wird erst nach einer Wartezeit frei, damit eine Erstattung sie noch aufhält.
 */

const DAY = 24 * 3600 * 1000;
/** So lange wartet ein Freimonat auf eine laufende Mitgliedschaft. */
const REWARD_MONTHS = 12;
const BATCH = 50;

const monthsAgo = (now: Date, months: number) => {
  const date = new Date(now);
  date.setUTCMonth(date.getUTCMonth() - months);
  return date;
};

/** Link, über den jemand gekommen ist. Der eigene zählt nicht, und unbekannte Codes bleiben ohne Folgen. */
export const referralLink = (db: DbLike, code: string, creatorId: string, buyerId: string) =>
  db.fan_referral_links.findFirst({
    where: {
      code,
      creator_id: creatorId,
      user_id: { not: buyerId },
      users: { status: 'active' },
      creators: { fan_referral_programs: { enabled: true } },
    },
  });

/** Merkt nach der ersten Zahlung einer geworbenen Person die Belohnung vor. Gehört in die Transaktion der Zahlung. */
export async function planReward(tx: DbLike, payment: payments) {
  const { creator_id, user_id: referred_user_id } = payment;
  const [order, membership] = await Promise.all([
    payment.order_id
      ? tx.orders.findUnique({ where: { id: payment.order_id }, include: { order_items: true } })
      : null,
    payment.subscription_id ? tx.subscriptions.findUnique({ where: { id: payment.subscription_id } }) : null,
  ]);
  const link_id = (order ?? membership)?.fan_referral_link_id;
  if (!link_id) return;
  const program = await tx.fan_referral_programs.findUnique({ where: { creator_id } });
  if (!program?.enabled) return;
  const { reward_kind, credit_minor, currency } = program;
  // Ein Freimonat lohnt sich für den Creator nur, wenn auch die geworbene Person Mitglied wird.
  const counts =
    membership ||
    (reward_kind === 'credit' &&
      order!.order_items.some((item) => item.kind === 'post' || item.kind === 'product'));
  if (!counts) return;
  // Die Belohnung darf nicht mehr wert sein als der Kauf. Franken, Euro und Dollar liegen dafür nah genug beisammen.
  if (credit_minor && payment.gross_minor < credit_minor) return;
  const earlier = await tx.payments.count({
    where: { creator_id, user_id: referred_user_id, id: { not: payment.id } },
  });
  if (earlier) return;
  await tx.$queryRaw`select id from fan_referral_links where id = ${link_id}::uuid for update`;
  const recent = await tx.fan_referral_rewards.count({
    where: { link_id, status: { not: 'void' }, created_at: { gt: monthsAgo(new Date(), 12) } },
  });
  if (recent >= REWARDS_PER_YEAR) return;
  await tx.fan_referral_rewards.createMany({
    data: {
      creator_id,
      link_id,
      referred_user_id,
      payment_id: payment.id,
      reward_kind,
      credit_minor,
      currency,
      release_at: new Date(payment.paid_at!.getTime() + REWARD_WAIT_DAYS * DAY),
    },
    skipDuplicates: true,
  });
}

interface Due {
  id: string;
  subscription_id: string | null;
}

/**
 * Gibt fällige Belohnungen frei und ergibt ihre Kennungen. Ein Freimonat verschiebt die nächste Abbuchung um einen
 * Monat. Er wartet, solange keine Mitgliedschaft läuft, sie gekündigt ist oder gerade ein Rabatt gilt, denn dessen
 * Monate liefen sonst ungenutzt ab.
 */
export async function releaseRewards(
  db: Db,
  moveRenewal: ((stripeId: string, to: Date) => Promise<void>) | undefined,
  report: (err: unknown, id: string) => void,
  now = new Date(),
) {
  const granted: string[] = [];
  await db.$executeRaw`
    update fan_referral_rewards r set status = 'void' from payments p, fan_referral_links l, users u, creators c
    where p.id = r.payment_id and l.id = r.link_id and u.id = l.user_id and c.id = r.creator_id
      and r.status = 'pending' and r.release_at <= ${now}
      and (p.status = 'refunded' or u.status = 'deleted' or c.status = 'deleted')`;
  await db.fan_referral_rewards.updateMany({
    where: {
      status: 'pending',
      reward_kind: 'free_month',
      extends_to: null,
      release_at: { lt: monthsAgo(now, REWARD_MONTHS) },
    },
    data: { status: 'expired' },
  });
  // Läuft noch ein Streitfall oder eine Erstattung, wartet die Belohnung auf den Ausgang.
  const due = await db.$queryRaw<Due[]>`
    select r.id, s.id as subscription_id
    from fan_referral_rewards r
    join payments p on p.id = r.payment_id and p.status in ('succeeded', 'partially_refunded')
    join fan_referral_links l on l.id = r.link_id
    join users u on u.id = l.user_id and u.status = 'active'
    left join subscriptions s on r.reward_kind = 'free_month' and s.creator_id = r.creator_id and s.user_id = l.user_id
      and s.status = 'active' and s.stripe_subscription_id is not null and not s.cancel_at_period_end
      and s.pending_price_id is null and s.current_period_end > ${new Date(now.getTime() + DAY)}
      -- Stripe verschiebt eine Abbuchung höchstens zwei Jahre weit.
      and s.current_period_end < ${now}::timestamptz + interval '22 months'
      and not exists (select from offers o where o.redeemed_subscription_id = s.id and o.redeemed_at is not null
        and o.ended_at is null and o.redeemed_at + make_interval(months => o.duration_months) > ${now})
    where r.status = 'pending' and r.release_at <= ${now} and (r.reward_kind = 'credit' or s.id is not null)
      and not exists (select from refunds f where f.payment_id = p.id and f.status = 'pending')
    order by r.release_at limit ${BATCH}`;
  for (const { id, subscription_id } of due) {
    try {
      const done = subscription_id
        ? moveRenewal && (await grantMonth(db, id, subscription_id, moveRenewal))
        : await grantCredit(db, id);
      if (done) granted.push(id);
    } catch (err) {
      report(err, id);
    }
  }
  return granted;
}

const grantCredit = (db: Db, id: string) =>
  db.$transaction(async (tx) => {
    const { count } = await tx.fan_referral_rewards.updateMany({
      where: { id, status: 'pending' },
      data: { status: 'granted', granted_at: new Date() },
    });
    if (!count) return false;
    const { creator_id, credit_minor, currency, fan_referral_links } =
      await tx.fan_referral_rewards.findUniqueOrThrow({
        where: { id },
        include: { fan_referral_links: true },
      });
    await tx.credits.create({
      data: {
        creator_id,
        user_id: fan_referral_links.user_id,
        currency: currency!,
        amount_minor: credit_minor!,
        reason: 'referral',
        reward_id: id,
      },
    });
    return true;
  });

async function grantMonth(
  db: Db,
  id: string,
  subscriptionId: string,
  moveRenewal: (stripeId: string, to: Date) => Promise<void>,
) {
  // Der neue Tag steht fest, bevor Stripe ihn erfährt. Bricht es danach ab, verschiebt der nächste Anlauf auf
  // denselben Tag. Gilt er für eine andere Mitgliedschaft oder ist er überholt, wird neu gerechnet.
  await db.$executeRaw`
    update fan_referral_rewards r
    set extended_subscription_id = s.id, extends_to = s.current_period_end + interval '1 month'
    from subscriptions s
    where r.id = ${id}::uuid and s.id = ${subscriptionId}::uuid
      and (r.extends_to is null or r.extended_subscription_id <> s.id or r.extends_to < s.current_period_end)`;
  return db.$transaction(
    async (tx) => {
      await tx.$queryRaw`select id from subscriptions where id = ${subscriptionId}::uuid for update`;
      const membership = await tx.subscriptions.findUniqueOrThrow({ where: { id: subscriptionId } });
      const reward = await tx.fan_referral_rewards.findUniqueOrThrow({ where: { id } });
      if (reward.status !== 'pending' || membership.status !== 'active' || membership.cancel_at_period_end)
        return false;
      const to = reward.extends_to!;
      await moveRenewal(membership.stripe_subscription_id!, to);
      await updateMembership(tx, subscriptionId, { current_period_end: to });
      await tx.fan_referral_rewards.update({
        where: { id },
        data: { status: 'granted', granted_at: new Date() },
      });
      return true;
    },
    { timeout: 30_000 },
  );
}
