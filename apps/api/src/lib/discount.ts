import { PRICE_MIN } from '@aera/core/onboarding';
import { reduced } from '@aera/core/promo';
import { hashToken } from '@aera/core/tokens';
import type { PageLocale as Locale } from '@aera/core/translation';
import { ruleName, rulesOf, type RulePrice } from '@aera/core/sales-rules';
import type { creators, DbLike, offers, posts, prices, promo_codes, subscriptions } from '@aera/db';
import type { Billing } from './billing';
import type { CheckoutInput, Purchase } from './checkout';
import { addMonths } from './months';
import { memberTiers, ownPrice } from './post-rules';
import { invalidField, Problem } from './problem';

/** Rabatt auf einen Kauf oder auf die ersten Monate einer Mitgliedschaft. */
export interface Discount {
  /** Was die erste Zahlung günstiger wird. */
  amount: number;
  /** So viele Monate gilt er; null bei einmaligen Käufen und bei jährlicher Zahlung. */
  months: number | null;
  source: { offer: offers } | { promo: promo_codes } | { rule: RulePrice };
}
type Asked = Pick<CheckoutInput, 'invite_token' | 'promo_code'>;

/** Es gilt der höchste Rabatt, nie mehrere zusammen. */
export async function findDiscount(
  db: DbLike,
  input: Asked,
  purchase: Purchase,
  userId: string | undefined,
): Promise<Discount | null> {
  if (purchase.what.kind === 'order' && purchase.what.line.kind === 'product' && purchase.what.line.parcel)
    return null;
  const invited = await switchDiscount(db, input, purchase);
  const promo = input.promo_code ? await promoDiscount(db, input.promo_code, purchase, userId) : null;
  const sale = await saleDiscount(db, purchase);
  const own = await ruleDiscount(db, purchase, userId);
  // Bei gleicher Höhe bleibt der Code unverbraucht und die Einladung auch.
  return [own, sale, invited, promo].reduce((best, next) =>
    next && next.amount > (best?.amount ?? 0) ? next : best,
  );
}

/** Einführungspreis, Preis der ersten Käufer oder Mitgliederpreis eines Beitrags (V-9 bis V-11). */
export async function ruleDiscount(
  db: DbLike,
  { creator, post }: Purchase,
  userId: string | undefined,
): Promise<Discount | null> {
  if (!post) return null;
  const mine = await memberTiers(db, creator.id, userId);
  const rule = ownPrice(creator, post.row, post.price, post.sold, mine);
  return (
    rule && { amount: Number(post.price.amount_minor) - rule.amount_minor, months: null, source: { rule } }
  );
}

/**
 * Rabatt aus einem persönlichen Link: Wechsel von Patreon (W-1) oder Rückkehr (B-4). Er gilt für Monatspreise und, wenn die Einladung eine Stufe nennt, nur für
 * diese. Passt etwas nicht, gilt der normale Preis; die Kasse zeigt vor der Zahlung immer den Betrag.
 */
async function switchDiscount(
  db: DbLike,
  { invite_token }: Asked,
  { creator, what }: Purchase,
): Promise<Discount | null> {
  if (!invite_token || what.kind !== 'tier' || what.price.billing_interval !== 'month') return null;
  const hash = hashToken(invite_token);
  const [member, own] = await Promise.all([
    db.import_members.findUnique({ where: { invite_token_hash: hash }, include: { offers: true } }),
    db.offers.findUnique({ where: { token_hash: hash } }),
  ]);
  const offer = member?.offers ?? own;
  if (!offer || offer.creator_id !== creator.id || offer.redeemed_at) return null;
  if (offer.expires_at && offer.expires_at < new Date()) return null;
  if (offer.tier_id && offer.tier_id !== what.tierId) return null;
  const amount = discountOn(offer, Number(what.price.amount_minor));
  return { amount, months: offer.duration_months, source: { offer } };
}

const saleOver = () => new Problem(409, 'sale_over', 'Die Aktion ist vorbei');
const refused = (code: string, message: string) => invalidField('promo_code', code, message);

/** Eingelöst oder gerade in einer offenen Zahlung. */
export const used = (promo_code_id: string | { in: string[] }) => ({
  orders: { promo_code_id, status: { notIn: ['failed', 'expired'] } },
  offers: {
    promo_code_id,
    OR: [{ redeemed_at: { not: null } }, { subscriptions: { ended_at: null } }],
  },
});
async function redemptions(db: DbLike, promoId: string, user_id?: string) {
  const where = used(promoId);
  const [orders, offers] = await Promise.all([
    db.orders.count({ where: { ...where.orders, user_id } }),
    db.offers.count({ where: { ...where.offers, user_id } }),
  ]);
  return orders + offers;
}

/** Ein eingegebener Code gilt, oder die Kasse sagt, warum nicht. Zum vollen Preis kauft damit niemand aus Versehen. */
async function promoDiscount(
  db: DbLike,
  code: string,
  purchase: Purchase,
  userId: string | undefined,
): Promise<Discount> {
  const promo = await db.promo_codes.findFirst({
    where: { creator_id: purchase.creator.id, code, archived_at: null },
  });
  const now = new Date();
  if (!promo || promo.starts_at > now) throw refused('unknown', 'Diesen Code gibt es nicht');
  if (promo.ends_at && promo.ends_at <= now) throw refused('expired', 'Der Code ist abgelaufen');
  const discount = applied(promo, purchase);
  if (!discount) throw refused('not_applicable', 'Der Code gilt hier nicht');
  await requireUnused(db, promo, userId);
  return discount;
}

/** Die beste laufende Aktion für diesen Kauf (E-10). */
async function saleDiscount(db: DbLike, purchase: Purchase) {
  const found = (await runningSales(db, purchase.creator.id))
    .map((sale) => applied(sale, purchase))
    .filter((discount) => discount !== null);
  return found.sort((a, b) => b.amount - a.amount)[0] ?? null;
}

/** Was ein Rabatt an diesem Kauf ändert; null, wenn er dafür nicht gilt. */
function applied(promo: promo_codes, { what, amount: full, fixed, post }: Purchase): Discount | null {
  const kind = what.kind === 'tier' ? 'tier' : what.line.kind;
  const id =
    what.kind === 'tier'
      ? what.tierId
      : what.line.kind === 'post'
        ? what.line.postId
        : what.line.kind === 'product'
          ? what.line.productId
          : what.line.kind === 'course'
            ? what.line.courseId
            : what.line.kind === 'bundle'
              ? what.line.bundleId
              : what.line.kind === 'pass'
                ? what.line.passId
                : null;
  // Bei freier Preiswahl bestimmt schon der Fan den Betrag.
  if (post && !rulesOf(post.row).discounts_allowed) return null;
  if (!id || !fixed || !appliesTo(promo, kind, id)) return null;
  const amount = saved(promo, kind, full);
  if (!amount) return null;
  const months =
    what.kind === 'tier' && what.price.billing_interval === 'month' ? promo.duration_months : null;
  return { amount, months, source: { promo } };
}

const appliesTo = (promo: promo_codes, kind: string, id: string) =>
  ['all', kind].includes(promo.applies_to) &&
  [null, id].includes(
    promo.tier_id ?? promo.post_id ?? promo.product_id ?? promo.course_id ?? promo.bundle_id ?? promo.pass_id,
  );

/** Um so viel wird der Preis günstiger. */
function saved(promo: promo_codes, kind: string, full: number) {
  if (promo.percent_off === 10000)
    return promo.code && kind !== 'tier' && promo.applies_to === kind ? full : 0;
  if (kind !== 'tier') return full - reduced(full, promo.percent_off / 100, PRICE_MIN);
  // Bei Mitgliedschaften rechnet Stripe den Anteil selbst, dort lässt sich der Betrag nicht anheben.
  const amount = discountOn(promo, full);
  return full - amount < PRICE_MIN ? 0 : amount;
}

/** Laufende Aktionen eines Creators, ohne aufgebrauchte. */
export async function runningSales(db: DbLike, creator_id: string) {
  const now = new Date();
  const sales = await db.promo_codes.findMany({
    where: { creator_id, code: null, archived_at: null, starts_at: { lte: now }, ends_at: { gt: now } },
  });
  const left = await Promise.all(
    sales.map(
      async (sale) =>
        sale.max_redemptions === null || (await redemptions(db, sale.id)) < sale.max_redemptions,
    ),
  );
  return sales.filter((_, i) => left[i]);
}

/** Aktionspreis, wie ihn die Seite neben dem normalen Preis zeigt; null ohne passende Aktion. */
export function salePrice(
  sales: promo_codes[],
  target: { kind: 'tier' | 'post' | 'product' | 'course' | 'bundle' | 'pass'; id: string },
  price: Pick<prices, 'model' | 'amount_minor' | 'billing_interval'>,
) {
  if (price.model !== 'fixed') return null;
  const full = Number(price.amount_minor);
  const [best] = sales
    .filter((sale) => appliesTo(sale, target.kind, target.id))
    .map((sale) => ({ sale, amount: saved(sale, target.kind, full) }))
    .filter(({ amount }) => amount > 0)
    .sort((a, b) => b.amount - a.amount);
  return (
    best && {
      name: best.sale.name!,
      amount_minor: full - best.amount,
      ends_at: best.sale.ends_at!,
      months: price.billing_interval === 'month' ? best.sale.duration_months : null,
      left: null,
    }
  );
}

/** Preis eines Beitrags aus einer Aktion oder seinen eigenen Regeln, je nachdem was günstiger ist; null ohne beides. */
export function postPrice(
  creator: Pick<creators, 'default_currency'>,
  post: Pick<posts, 'id' | 'sales_rules'>,
  price: prices,
  { sales, sold, mine, locale }: { sales: promo_codes[]; sold: number; mine: string[]; locale: Locale },
) {
  const rules = rulesOf(post);
  const sale = rules.discounts_allowed ? salePrice(sales, { kind: 'post', id: post.id }, price) : null;
  const own = ownPrice(creator, post, price, sold, mine);
  if (!own || (sale && sale.amount_minor <= own.amount_minor)) return sale;
  const { amount_minor, ends_at, left } = own;
  return { name: ruleName(locale, rules, own), amount_minor, ends_at, months: null, left };
}

async function requireUnused(db: DbLike, promo: promo_codes, userId: string | undefined) {
  // Eine Aktion gilt für alle, auch für den zweiten Kauf.
  if (promo.code && userId && (await redemptions(db, promo.id, userId)))
    throw refused('already_used', 'Der Code ist schon eingelöst');
  if (promo.max_redemptions !== null && (await redemptions(db, promo.id)) >= promo.max_redemptions)
    throw promo.code ? refused('used_up', 'Der Code ist aufgebraucht') : saleOver();
}

/**
 * Hält eine Einlösung frei, bevor der Kauf entsteht. Die Sperre auf dem Code reiht gleichzeitige Käufe auf, damit
 * niemand die Höchstzahl überschreitet.
 */
export async function claimPromo(tx: DbLike, discount: Discount | null, userId: string) {
  if (!discount || !('promo' in discount.source)) return null;
  const { id } = discount.source.promo;
  await tx.$queryRaw`select id from promo_codes where id = ${id}::uuid for update`;
  const promo = await tx.promo_codes.findUniqueOrThrow({ where: { id } });
  if (!promo.code && (promo.archived_at || promo.ends_at! <= new Date())) throw saleOver();
  if (promo.archived_at) throw refused('unknown', 'Diesen Code gibt es nicht');
  if (promo.ends_at && promo.ends_at <= new Date()) throw refused('expired', 'Der Code ist abgelaufen');
  await requireUnused(tx, promo, userId);
  return promo;
}

export const discountOn = (offer: { percent_off: number }, amount: number) =>
  Math.round((amount * offer.percent_off) / 10_000);

/**
 * Reserviert den Rabatt für diese Mitgliedschaft; aus einem Rabattcode wird dabei ein persönlicher Rabatt. Ergibt null,
 * solange ihn jemand anderes in einer offenen Zahlung hat. Eingelöst ist er erst, wenn die Mitgliedschaft beginnt
 * (`syncSubscription`).
 */
export async function reserveDiscount(
  tx: DbLike,
  { source, months }: Discount,
  { id: subscriptionId, creator_id, user_id }: Pick<subscriptions, 'id' | 'creator_id' | 'user_id'>,
): Promise<offers | null> {
  if ('promo' in source) {
    const { promo } = source;
    return tx.offers.create({
      data: {
        creator_id,
        user_id,
        kind: 'promo',
        promo_code_id: promo.id,
        tier_id: promo.tier_id,
        percent_off: promo.percent_off,
        // Bei jährlicher Zahlung trifft ein Monat genau die erste Rechnung.
        duration_months: months ?? 1,
        redeemed_subscription_id: subscriptionId,
      },
    });
  }
  if (!('offer' in source)) return null;
  const { offer } = source;
  await tx.$queryRaw`select id from offers where id = ${offer.id}::uuid for update`;
  const now = await tx.offers.findUniqueOrThrow({
    where: { id: offer.id },
    include: { subscriptions: true },
  });
  if (now.redeemed_at || (now.subscriptions && !now.subscriptions.ended_at)) return null;
  return tx.offers.update({
    where: { id: offer.id },
    data: { redeemed_subscription_id: subscriptionId },
  });
}

/**
 * Der Gutschein entsteht bei Stripe mit dem ersten Versuch. Dass er nur einmal gilt, sichert `reserveDiscount`: Eine
 * Grenze bei Stripe könnte schon ein Versuch mit abgelehnter Karte verbrauchen.
 */
export async function stripeCoupon(db: DbLike, billing: Billing, offer: offers) {
  if (offer.stripe_coupon_id) return offer.stripe_coupon_id;
  const id = await billing.createCoupon({
    offerId: offer.id,
    percent: offer.percent_off / 100,
    months: offer.duration_months,
  });
  await db.offers.update({ where: { id: offer.id }, data: { stripe_coupon_id: id } });
  return id;
}

/** Laufende Rabatte je Mitgliedschaft. Stripe zählt die Monate ab dem Tag, an dem der Rabatt begann. */
export async function runningDiscounts(db: DbLike, rows: Pick<subscriptions, 'id'>[]) {
  const offers = await db.offers.findMany({
    where: {
      redeemed_subscription_id: { in: rows.map((row) => row.id) },
      redeemed_at: { not: null },
      ended_at: null,
    },
  });
  return new Map(
    offers
      .map((offer) => ({ offer, ends_at: addMonths(offer.redeemed_at!, offer.duration_months) }))
      .filter(({ ends_at }) => ends_at > new Date())
      .map(({ offer, ends_at }) => [
        offer.redeemed_subscription_id!,
        { percent_off: offer.percent_off / 100, ends_at },
      ]),
  );
}

/** Ein Rabatt gilt nicht für jährliche Zahlung, und der eines Codes für eine bestimmte Stufe nur auf dieser. */
export const losesDiscount = async (
  db: DbLike,
  subscriptionId: string,
  price: { billing_interval: string; tier_id: string | null },
) =>
  price.billing_interval === 'year' ||
  (await db.offers.count({
    where: {
      redeemed_subscription_id: subscriptionId,
      kind: 'promo',
      ended_at: null,
      AND: [{ tier_id: { not: null } }, { tier_id: { not: price.tier_id } }],
    },
  })) > 0;

export const endDiscount = (tx: DbLike, subscriptionId: string) =>
  tx.offers.updateMany({
    where: { redeemed_subscription_id: subscriptionId, ended_at: null },
    data: { ended_at: new Date() },
  });

/**
 * Darf diese Mitgliedschaft den Rabatt beim Kündigen bekommen (B-2)? Nur auf Monatspreise, nicht zu einem laufenden
 * Rabatt dazu und höchstens einmal in zwölf Monaten, sonst lohnte sich regelmässiges Kündigen.
 */
export async function mayRetain(
  db: DbLike,
  row: Pick<subscriptions, 'id' | 'creator_id' | 'user_id' | 'pending_price_id' | 'current_period_end'>,
  price: { billing_interval: string },
) {
  const now = new Date();
  if (price.billing_interval !== 'month' || row.pending_price_id) return false;
  // Nach einer Pause kann die nächste Abbuchung so weit weg sein, dass der Rabatt vorher abliefe.
  if (!row.current_period_end || row.current_period_end > addMonths(now, 1)) return false;
  if ((await runningDiscounts(db, [row])).size) return false;
  const recent = await db.offers.count({
    where: {
      kind: 'retention',
      creator_id: row.creator_id,
      user_id: row.user_id,
      redeemed_at: { gt: addMonths(now, -12) },
    },
  });
  return !recent;
}
