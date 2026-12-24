import { PRICE_MIN } from '@aera/core/onboarding';
import type { Locale } from '@aera/core/queues';
import {
  NO_PRICE_RULES,
  NO_SINGLE_RULES,
  offerState,
  rulePrice,
  rulesOf,
  type RulePrice,
  type SalesRules,
} from '@aera/core/sales-rules';
import type { creators, DbLike, posts, prices } from '@aera/db';
import { invalidField, Problem } from './problem';
import { requireTiers } from './sales';

const DAY = 24 * 3600_000;
type Timed = Pick<posts, 'id' | 'creator_id' | 'sales_rules' | 'publish_at' | 'published_at'>;
const bad = (code: string, message: string) => invalidField('sales_rules', code, message);

/** Die Regel «frei für alle nach N Tagen» steht mit ihrem Datum auch bei den Zugangsregeln, damit can_access sie kennt. */
export const isRelease = (
  post: Pick<posts, 'sales_rules'>,
  rule: { kind: string; available_from: Date | null },
) => rulesOf(post).free_after_days !== null && rule.kind === 'public' && rule.available_from !== null;

/** Trägt das Datum nach, sobald es feststeht. Ein Entwurf hat noch keines. */
export async function alignRelease(db: DbLike, post: Timed) {
  const { free_after_days: days } = rulesOf(post);
  if (days === null) return;
  await db.post_access_rules.deleteMany({
    where: { post_id: post.id, kind: 'public', available_from: { not: null } },
  });
  const from = post.publish_at ?? post.published_at;
  if (!from) return;
  await db.post_access_rules.create({
    data: {
      creator_id: post.creator_id,
      post_id: post.id,
      kind: 'public',
      available_from: new Date(from.getTime() + days * DAY),
    },
  });
}

/** Prüft die Regeln gegen Zugang und Preis und lässt weg, was hier nichts bewirkt. */
export async function checkedRules(
  db: DbLike,
  creator: creators,
  post: Timed & { prices: prices[] },
  wanted: SalesRules,
  { open, single }: { open: boolean; single: boolean },
): Promise<SalesRules> {
  const before = rulesOf(post);
  const price = post.prices.find((p) => p.currency === creator.default_currency);
  const rules: SalesRules = {
    ...wanted,
    ...(!single && NO_SINGLE_RULES),
    ...(open && { free_after_days: null, comments_buyers_only: false }),
    // Bei freier Preiswahl bestimmt schon der Fan den Betrag.
    ...(price?.model === 'pay_what_you_want' && NO_PRICE_RULES),
  };
  const now = Date.now();
  const past = (at: string) => new Date(at).getTime() <= now;
  if (rules.intro_price && past(rules.intro_price.ends_at)) {
    if (before.intro_price?.ends_at !== rules.intro_price.ends_at)
      throw bad('past', 'Das Ende des Einführungspreises ist schon vorbei');
    rules.intro_price = null;
  }
  if (rules.offer_ends_at && past(rules.offer_ends_at) && before.offer_ends_at !== rules.offer_ends_at)
    throw bad('past', 'Das Ende des Angebots ist schon vorbei');
  const over = (days: number) =>
    post.published_at !== null && post.published_at.getTime() + days * DAY <= now;
  if (rules.later_price && over(rules.later_price.after_days))
    throw bad('days_over', 'So lange ist der Beitrag schon erschienen');
  if (
    rules.free_after_days !== null &&
    rules.free_after_days !== before.free_after_days &&
    over(rules.free_after_days)
  )
    throw bad('days_over', 'So lange ist der Beitrag schon erschienen');

  if (price) {
    const full = Number(price.amount_minor);
    for (const special of [rules.intro_price, rules.first_buyers])
      if (special && special.amount_minor >= full)
        throw bad('not_lower', 'Der besondere Preis liegt nicht unter dem normalen');
    if (rules.later_price?.amount_minor === full) throw bad('same_price', 'Der spätere Preis ist derselbe');
  } else if (post.prices.length && (rules.intro_price || rules.first_buyers || rules.later_price)) {
    throw bad('currency', 'Diese Regeln brauchen einen Preis in der eigenen Währung');
  }
  const known = before.member_prices.map((m) => m.tier_id);
  await requireTiers(
    db,
    creator,
    rules.member_prices.map((m) => m.tier_id).filter((id) => !known.includes(id)),
  );
  return rules;
}

/** Wie oft Beiträge verkauft sind. Laufende Zahlungen zählen mit, bis sie ablaufen; Zurückgegebenes nicht. */
export async function soldCounts(db: DbLike, ids: string[]) {
  if (!ids.length) return new Map<string, number>();
  const rows = await db.$queryRaw<{ id: string; n: number }[]>`
    select x.post_id as id, count(*)::int as n from (
      select i.order_id, i.post_id from order_items i where i.post_id = any(${ids}::uuid[])
      union all
      select i.order_id, g.post_id from gifts g join order_items i on i.id = g.order_item_id
      where g.post_id = any(${ids}::uuid[])
    ) x join orders o on o.id = x.order_id
    where o.status not in ('failed', 'expired', 'refunded') group by x.post_id`;
  return new Map(rows.map((row) => [row.id, row.n]));
}
const counts = ({ quantity, first_buyers }: SalesRules) => quantity !== null || first_buyers !== null;
/** Zählt nur, wo es darauf ankommt. */
export const soldFor = (db: DbLike, posts: Pick<posts, 'id' | 'sales_rules'>[]) =>
  soldCounts(
    db,
    posts.filter((post) => counts(rulesOf(post))).map((post) => post.id),
  );

/** Stufen, in denen die Person gerade Mitglied ist. */
export async function memberTiers(db: DbLike, creator_id: string, user_id: string | null | undefined) {
  if (!user_id) return [];
  const now = new Date();
  const rows = await db.entitlements.findMany({
    where: {
      creator_id,
      user_id,
      resource_type: 'tier',
      revoked_at: null,
      starts_at: { lte: now },
      OR: [{ ends_at: null }, { ends_at: { gt: now } }],
    },
    select: { resource_id: true },
  });
  return rows.map((row) => row.resource_id);
}

/** Der beste Preis aus den Regeln dieses Beitrags; nur bei Festpreisen. */
export const ownPrice = (
  creator: Pick<creators, 'default_currency'>,
  post: Pick<posts, 'sales_rules'>,
  price: Pick<prices, 'model' | 'amount_minor' | 'currency'>,
  sold: number,
  mine: string[],
) =>
  price.model === 'fixed'
    ? rulePrice(
        rulesOf(post),
        { amount_minor: Number(price.amount_minor), own_currency: price.currency === creator.default_currency },
        { sold, mine, least: PRICE_MIN },
      )
    : null;

const NAMES: Record<Locale, Record<RulePrice['rule'], (rules: SalesRules) => string>> = {
  de: {
    intro: () => 'Einführungspreis',
    first: (r) => `Preis für die ersten ${r.first_buyers!.count}`,
    member: () => 'Preis für Mitglieder',
  },
  en: {
    intro: () => 'Introductory price',
    first: (r) => `Price for the first ${r.first_buyers!.count}`,
    member: () => 'Member price',
  },
};
export const ruleName = (locale: Locale, post: Pick<posts, 'sales_rules'>, { rule }: RulePrice) =>
  NAMES[locale][rule](rulesOf(post));

const soldOut = () => new Problem(409, 'post_sold_out', 'Dieser Beitrag ist ausverkauft');
/** Lässt sich der Beitrag noch kaufen (V-10, V-11)? */
export function requireOffer(post: Pick<posts, 'sales_rules'>, sold: number) {
  const state = offerState(rulesOf(post), sold);
  if (state === 'ended') throw new Problem(409, 'offer_ended', 'Dieses Angebot ist vorbei');
  if (state === 'sold_out') throw soldOut();
}

/**
 * Hält ein Stück frei, bevor der Kauf entsteht. Die Sperre auf dem Beitrag reiht gleichzeitige Käufe auf, damit niemand
 * die Stückzahl überschreitet.
 */
export async function claimPost(tx: DbLike, postId: string, rule: RulePrice['rule'] | null) {
  await tx.$queryRaw`select id from posts where id = ${postId}::uuid for update`;
  const post = await tx.posts.findUniqueOrThrow({ where: { id: postId } });
  const rules = rulesOf(post);
  if (!counts(rules)) return;
  const sold = (await soldCounts(tx, [postId])).get(postId) ?? 0;
  requireOffer(post, sold);
  if (rule === 'first' && sold >= (rules.first_buyers?.count ?? 0))
    throw new Problem(409, 'sale_over', 'Die Aktion ist vorbei');
}

/** Mitreden darf hier, wer für den Beitrag bezahlt hat: einzeln, als Geschenk oder über eine Stufe, in der er steckt. */
export async function hasPaid(db: DbLike, postId: string, userId: string | null) {
  if (!userId) return false;
  const [row] = await db.$queryRaw<{ ok: boolean }[]>`
    select exists (
      select 1 from entitlements e where e.user_id = ${userId}::uuid and e.revoked_at is null and e.starts_at <= now()
        and (e.resource_type = 'post' and e.resource_id = ${postId}::uuid
          or e.resource_type = 'tier' and (e.ends_at is null or e.ends_at > now()) and exists (
            select 1 from post_access_rules r where r.post_id = ${postId}::uuid and r.tier_id = e.resource_id))) as ok`;
  return row!.ok;
}
