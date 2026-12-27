import { type Episode, type Offer, type Revenue, episodeContent, type Moment } from '@aera/core/episodes';
import { unitPrice } from '@aera/core/shop';
import { type DbLike, type creators, type creator_episodes } from '@aera/db';
import type { Env } from '../env';
import { features, paidOffersVisible } from './creators';
import { productInclude, publicProductViews } from './products';
import { tierInclude, tierViews } from './tiers';
import { publicBundles } from './bundles';
import { runningSales } from './discount';

export function view(row: creator_episodes, counts: number[] = []): Episode {
  const content = episodeContent.parse(row.content);
  return {
    id: row.id,
    version: row.version,
    content,
    published: !!row.published_at,
    live: !!row.started_at && !row.ended_at,
    ended: !!row.ended_at,
    moments: row.moments as Moment[],
    activeUntil: row.active_until?.toISOString() ?? null,
    votes: content.choices.map((_, i) => counts[i] ?? 0),
  };
}

export async function tally(db: DbLike, ids: string[]) {
  const votes = await db.episode_votes.groupBy({
    by: ['episode_id', 'choice'],
    where: { episode_id: { in: ids } },
    _count: true,
  });
  const byId = new Map<string, number[]>();
  for (const v of votes) {
    const counts = byId.get(v.episode_id) ?? [];
    counts[v.choice] = v._count;
    byId.set(v.episode_id, counts);
  }
  return byId;
}

/** Limit public lookups to the exact products featured in the episode. Recheck visibility on every read. */
export async function catalog(db: DbLike, env: Env, c: creators, ids?: string[]): Promise<Offer[]> {
  const creator_id = c.id;
  if (ids && (!ids.length || !(await paidOffersVisible(db, creator_id)))) return [];
  const on = await features(db, creator_id);
  const where = { creator_id, status: 'published', ...(ids && { id: { in: ids } }) };
  const [products, tiers, sales] = await Promise.all([
    on.has('shop')
      ? db.products.findMany({
          where: { ...where, deleted_at: null },
          include: productInclude,
          orderBy: { name: 'asc' },
        })
      : [],
    on.has('memberships') ? db.tiers.findMany({ where, include: tierInclude, orderBy: { rank: 'asc' } }) : [],
    runningSales(db, creator_id),
  ]);
  const [items, plans, bundles] = await Promise.all([
    publicProductViews(db, env, products, null, sales),
    tierViews(db, env, tiers, sales),
    on.has('shop') ? publicBundles(db, env, where, null, sales) : [],
  ]);
  const offers: Offer[] = [];
  for (const item of items) {
    const price = item.prices.find((p) => p.currency === c.default_currency);
    if (!price) continue;
    const g = item.goods;
    const available = g?.variants.filter((v) => v.left > 0);
    const amounts = (available?.length ? available : g?.variants)?.map((v) =>
      unitPrice(price.amount_minor, v.price, g!.sale, 0, 0),
    );
    offers.push({
      id: item.id,
      name: item.name,
      image: item.cover?.url ?? null,
      kind: 'product',
      price: amounts?.length ? Math.min(...amounts) : (price.sale?.amount_minor ?? price.amount_minor),
      currency: price.currency,
      left: item.sold_out ? 0 : g ? g.variants.reduce((sum, v) => sum + v.left, 0) : null,
      path: '/produkt/' + encodeURIComponent(item.slug),
      fixed: price.model === 'fixed',
      from: price.model !== 'fixed' || !!g?.options.length || new Set(amounts).size > 1,
      restricted: !!g?.members_only || !!g?.opens,
    });
  }
  for (const b of bundles) {
    const price = b.prices.find((p) => p.currency === c.default_currency);
    if (price)
      offers.push({
        id: b.id,
        name: b.name,
        image: b.cover?.url ?? null,
        kind: 'bundle',
        price: price.sale?.amount_minor ?? price.amount_minor,
        currency: price.currency,
        left: b.sold_out ? 0 : null,
        path: '/bundle/' + encodeURIComponent(b.slug),
        fixed: false,
        from: false,
        restricted: false,
      });
  }
  for (const tier of plans) {
    const price = tier.prices.find(
      (p) => p.currency === c.default_currency && p.billing_interval === 'month',
    );
    if (!price) continue;
    offers.push({
      id: tier.id,
      name: tier.name,
      image: tier.image?.url ?? null,
      kind: 'tier',
      price: price.sale?.amount_minor ?? price.amount_minor,
      ...(price.sale && { renewal: { price: price.amount_minor, months: price.sale.months ?? 1 } }),
      currency: price.currency,
      left: tier.seats_left,
      path: '/kaufen/tier.' + tier.id,
      fixed: price.model === 'fixed',
      from: false,
      restricted: false,
    });
  }
  return offers;
}

/** Last clicked offer. Count only the initial successful subscription payment. Never mix currencies. */
export async function episodeRevenue(db: DbLike, creatorId: string, ids: string[]) {
  if (!ids.length) return [];
  const rows = await db.$queryRaw<Revenue[]>`
 with attributed as (
 select coalesce(o.utm,s.utm) as tags, p.currency, p.gross_minor - coalesce((select sum(r.amount_minor) from refunds r where r.payment_id=p.id and r.status='succeeded'),0) as paid
 from payments p left join orders o on o.id=p.order_id left join subscriptions s on s.id=p.subscription_id
 where p.creator_id=${creatorId}::uuid and p.status in ('succeeded','partially_refunded')
 and (p.subscription_id is null or not exists (
 select 1 from payments old where old.subscription_id=p.subscription_id and old.paid_at is not null and (old.paid_at,old.id)<(p.paid_at,p.id))))
 select tags->>'utm_campaign' as episode,tags->>'utm_medium' as id,tags->>'utm_source' as source,currency::text as currency,
 sum(paid)::float8 as amount,count(*)::integer as count from attributed
 where tags->>'utm_campaign'=any(${ids}::text[]) and tags->>'utm_source' in ('ovateo-live','ovateo-replay')
 group by 1,2,3,4`;
  return rows;
}
