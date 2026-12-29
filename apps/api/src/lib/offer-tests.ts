import { isDemoCreator } from '@aera/core/demo';
import { hashToken } from '@aera/core/tokens';
import type { creators, DbLike } from '@aera/db';
import type { FastifyRequest } from 'fastify';
import { features, paidOffersVisible } from './creators';
import { countable } from './daily';
import { runningSales, salePrice } from './discount';
import { priceView } from './prices';

// Die Zahlungsumgebung stammt ausschliesslich aus der Serverkonfiguration.
export const liveOffers = (key?: string) => /^(sk|rk)_live_/.test(key ?? '');

export type Side = 'a' | 'b';
export interface TestRow {
  id: string;
  name: string;
  price_a: string;
  price_b: string;
  title_a: string;
  title_b: string;
  text_a: string;
  text_b: string;
  created_at: Date;
  ended_at: Date | null;
  winner: Side | null;
}

export const participationCookie = (id: string) => 'ov-offer-' + id;
export function visitHash(request: FastifyRequest, id: string) {
  const token = request.cookies[participationCookie(id)];
  return token && /^[\w-]{43}$/.test(token) ? hashToken(token) : null;
}

export const participant = (request: FastifyRequest, creatorId: string) =>
  request.auth?.creatorId !== creatorId &&
  request.auth?.team?.creatorId !== creatorId &&
  countable(creatorId, request.auth, request.headers['user-agent']);

/** Aktuelle, kaufbare Festpreise. Archivierte Preise bleiben nur im Ergebnis sichtbar. */
export async function offerOptions(db: DbLike, creator: creators, ids?: string[]) {
  const creator_id = creator.id;
  if (
    creator.status !== 'published' ||
    isDemoCreator(creator_id) ||
    !(await paidOffersVisible(db, creator_id))
  )
    return [];
  const [enabled, sales, rows] = await Promise.all([
    features(db, creator_id),
    runningSales(db, creator_id),
    db.prices.findMany({
      where: {
        creator_id,
        valid_until: null,
        model: 'fixed',
        ...(ids && { id: { in: ids } }),
        ...(creator.max_payment_minor !== null && { amount_minor: { lte: creator.max_payment_minor } }),
        OR: [{ tiers: { status: 'published' } }, { products: { status: 'published', deleted_at: null } }],
      },
      include: {
        tiers: {
          select: {
            id: true,
            name: true,
            member_limit: true,
          },
        },
        products: {
          select: {
            id: true,
            name: true,
            kind: true,
            goods: true,
            license_keys: { where: { order_item_id: null }, select: { id: true }, take: 1 },
          },
        },
      },
      orderBy: { id: 'asc' },
    }),
  ]);
  const limited = rows.flatMap(({ tiers }) => (tiers && tiers.member_limit !== null ? [tiers.id] : []));
  const seats = limited.length
    ? await db.subscriptions.groupBy({
        by: ['tier_id'],
        where: { creator_id, tier_id: { in: limited }, ended_at: null },
        _count: true,
      })
    : [];
  const occupied = new Map(seats.map((s) => [s.tier_id, s._count]));
  return rows.flatMap((row) => {
    const { tiers: tier, products: product } = row;
    if (
      tier &&
      (!enabled.has('memberships') ||
        (tier.member_limit !== null && (occupied.get(tier.id) ?? 0) >= tier.member_limit))
    )
      return [];
    if (
      product &&
      (!enabled.has('shop') ||
        product.goods ||
        (product.kind === 'license_key' && !product.license_keys.length))
    )
      return [];
    const item = tier ?? product;
    if (!item) return [];
    const target = { kind: tier ? ('tier' as const) : ('product' as const), id: item.id };
    return [{ ...target, name: item.name, price: priceView(row, salePrice(sales, target, row)) }];
  });
}

/** Nur der ursprünglich zugeteilte Preis zählt. Eine andere Währung, Laufzeit oder ein fremder Test
 * verändert weder den Kauf noch das Ergebnis. Die Sperren ordnen Widerruf und Testende vor oder nach dem Kauf ein. */
export async function attributeOfferTest(
  tx: DbLike,
  request: FastifyRequest,
  creatorId: string,
  testId: string | undefined,
  priceId: string | undefined,
  purchase: { order_id: string } | { subscription_id: string },
) {
  if (!testId || !priceId || !participant(request, creatorId)) return;
  const hash = visitHash(request, testId);
  if (!hash) return;
  await tx.$executeRaw`
    insert into offer_test_checkouts (creator_id, visit_id, order_id, subscription_id)
    select t.creator_id, v.id, ${'order_id' in purchase ? purchase.order_id : null}::uuid,
            ${'subscription_id' in purchase ? purchase.subscription_id : null}::uuid
    from offer_test_visits v join offer_tests t on v.test_id = t.id
    where t.creator_id = ${creatorId}::uuid and t.id = ${testId}::uuid and t.ended_at is null
      and t.live = ${liveOffers(request.server.ctx.env.STRIPE_SECRET_KEY)}
      and v.token_hash = ${hash} and v.consented_at > now() - interval '30 days'
      and (case when v.variant = 'a' then t.price_a else t.price_b end) = ${priceId}::uuid
    for share of t, v`;
}

/** Erste bestätigte Zahlung pro Teilnahme. Erst danach den Status auswerten, damit bei einer
 * Rückerstattung keine spätere Abo-Verlängerung als vermeintlicher Erstkauf nachrückt. */
export async function testResults(db: DbLike, creatorId: string, live: boolean) {
  const rows = await db.$queryRaw<
    { test_id: string; variant: Side; visits: bigint; buyers: bigint; revenue: bigint }[]
  >`
    select v.test_id, v.variant, count(*) as visits,
      count(*) filter (where paid.revenue > 0) as buyers,
      coalesce(sum(paid.revenue), 0)::bigint as revenue
    from offer_test_visits v
    join creators c on c.id = v.creator_id
    join offer_tests t on t.id = v.test_id and t.live = ${live}
    join prices price on price.id = case when v.variant = 'a' then t.price_a else t.price_b end
    left join lateral (
      select case when p.status in ('succeeded','partially_refunded') then
        greatest(0, p.gross_minor - p.tax_minor - coalesce((select sum(r.amount_minor)
          from refunds r where r.payment_id = p.id and r.status = 'succeeded'), 0))
        else 0 end as revenue
      from offer_test_checkouts x join payments p
        on p.creator_id = x.creator_id and (p.order_id = x.order_id or p.subscription_id = x.subscription_id)
      where x.creator_id = v.creator_id and x.visit_id = v.id
        and p.live_mode = t.live and p.currency = price.currency
        and p.paid_at is not null and p.gross_minor > 0
        and p.user_id <> c.owner_user_id
      order by p.paid_at, p.id limit 1
    ) paid on true
    where v.creator_id = ${creatorId}::uuid
    group by v.test_id, v.variant`;
  const results = new Map(rows.map((r) => [r.test_id + r.variant, r]));
  return (id: string, side: Side) => {
    const row = results.get(id + side);
    return {
      visits: Number(row?.visits ?? 0),
      buyers: Number(row?.buyers ?? 0),
      revenue_minor: Number(row?.revenue ?? 0),
    };
  };
}
