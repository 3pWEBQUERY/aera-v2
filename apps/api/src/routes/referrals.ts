import { FEES } from '@aera/core/fees';
import { newCode } from '../lib/short-code';
import { editing } from '../lib/creators';
import { requireCreator } from '../plugins/sessions';
import type { App } from '../plugins/validation';

interface Share {
  creator_id: string;
  currency: string;
  amount: bigint;
}

/** Creator wirbt Creator (W-2). */
export async function referralRoutes(app: App) {
  const { db, env } = app.ctx;

  app.get('/referrals', { config: { access: 'user' } }, async (request) => {
    const creator_id = requireCreator(request).creatorId;
    const find = () => db.referral_links.findFirst({ where: { creator_id, kind: 'creator' } });
    // Der Link entsteht beim ersten Ansehen. Die Sperre in «editing» verhindert, dass zwei entstehen.
    const link =
      (await find()) ??
      (await editing(
        request,
        async (tx) =>
          (await tx.referral_links.findFirst({ where: { creator_id, kind: 'creator' } })) ??
          tx.referral_links.create({ data: { creator_id, code: newCode() } }),
      ));
    const [conversions, shares] = await Promise.all([
      db.referral_conversions.findMany({
        where: { referral_link_id: link.id },
        include: { creators: { select: { name: true, status: true } } },
        orderBy: { starts_at: 'desc' },
      }),
      db.$queryRaw<Share[]>`
        select p.creator_id, e.currency, -sum(e.amount_minor)::bigint as amount
        from ledger_entries e
        join ledger_transactions t on t.id = e.transaction_id and t.kind = 'referral_share'
        join payments p on p.id = t.payment_id
        where e.account = 'referral_share' and e.creator_id = ${creator_id}::uuid
        group by 1, 2 order by 2`,
    ]);
    const money = (rows: Share[]) => {
      const sums = new Map<string, number>();
      for (const { currency, amount } of rows)
        sums.set(currency.trim(), (sums.get(currency.trim()) ?? 0) + Number(amount));
      return [...sums].map(([currency, amount_minor]) => ({ amount_minor, currency }));
    };
    return {
      code: link.code,
      url: `${env.WEB_ORIGIN}/w/${link.code}`,
      share_bps: FEES.referralBps,
      referred_count: conversions.length,
      earned: money(shares),
      conversions: conversions.map((row) => ({
        // Vor der Veröffentlichung geht der Name niemanden etwas an.
        creator_name: row.creators.status === 'published' ? row.creators.name : null,
        starts_at: row.starts_at,
        ends_at: row.ends_at,
        earned: money(shares.filter((share) => share.creator_id === row.referred_creator_id)),
      })),
    };
  });
}
