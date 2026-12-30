import { wishFee, wishTotal } from '@aera/core/goals';
import { checkWish } from './wishlist';
import { isDemoCreator } from '@aera/core/demo';
import { GIFT_MESSAGE_MAX, GIFT_MONTHS, GIFT_NAME_MAX, giftAmount, giftLabel } from '@aera/core/gifts';
import { PRICE_MAX, PRICE_MIN } from '@aera/core/onboarding';
import { TOPIC_MAX } from '@aera/core/calls';
import { ANSWER_MAX } from '@aera/core/requests';
import { entryPath } from '@aera/core/forum';
import { creatorUrl, purchasePath } from '@aera/core/page';
import { creatorReturn, safeRedirectPath } from '@aera/core/redirect';
import { hubPaths, validSlug } from '@aera/core/website';
import { passLabel } from '@aera/core/passes';
import { promoCode } from '@aera/core/promo';
import type { PageLocale as Locale } from '@aera/core/translation';
import { rulesOf } from '@aera/core/sales-rules';
import type { creators, DbLike, posts, prices } from '@aera/db';
import type { Currency, OrderLine } from '@aera/db/purchases';
import { z } from 'zod';
import { sponsorBooking } from '@aera/core/market';
import { bookingTarget } from '@aera/db/requests';
import type { Env } from '../env';
import type { Billing, ChargeMethod } from './billing';
import { bundleInclude, isComplete } from './bundles';
import { callOffers } from './calls';
import { buyableSession } from './group-sessions';
import { features, paidOffersVisible } from './creators';
import type { Discount } from './discount';
import { checkMentions, forumBlocks } from './forum-write';
import { sealed } from '@aera/core/group-seal';
import { findConversation, paidMessageOffer } from './inbox';
import { licenseKeyCounts } from './license-keys';
import { requireOffer, soldFor } from './post-rules';
import { invalidField, notFound, Problem } from './problem';
import { requireFlag } from './platform';
import { readAnswers, requestOffers } from './requests';
import { findPaidRound, questionHeld } from './rounds';

const amount = z.number().int().positive();
const emailInput = z.string().trim().toLowerCase().max(254).pipe(z.email());
import { cartInput } from '@aera/core/shop';
import { priceCart, unavailable } from './shop';
const item = z.discriminatedUnion('kind', [
  cartInput,
  z.strictObject({
    kind: z.literal('wish'),
    id: z.uuid(),
    amount_minor: amount,
    anonymous: z.boolean().default(true),
    message: z
      .string()
      .trim()
      .max(300)
      .refine((s) => !s.includes('\0'))
      .optional(),
  }),
  z.strictObject({ kind: z.literal('tier'), id: z.uuid(), price_id: z.uuid() }),
  z.strictObject({ kind: z.literal('post'), id: z.uuid(), amount_minor: amount.optional() }),
  z.strictObject({ kind: z.literal('product'), id: z.uuid(), amount_minor: amount.optional() }),
  z.strictObject({ kind: z.literal('course'), id: z.uuid(), amount_minor: amount.optional() }),
  z.strictObject({ kind: z.literal('bundle'), id: z.uuid() }),
  z.strictObject({ kind: z.literal('pass'), id: z.uuid() }),
  z.strictObject({
    kind: z.literal('tip'),
    amount_minor: amount,
    message: z.string().trim().max(300).optional(),
  }),
  z.strictObject({ kind: z.literal('paid_message'), seal: sealed }),
  z.strictObject({ kind: z.literal('message_unlock'), id: z.uuid() }),
  z.strictObject({
    kind: z.literal('request'),
    partnership: sponsorBooking.optional(),
    id: z.uuid(),
    /** Je Frage des Angebots eine Antwort. */
    answers: z.record(
      z.string().max(36),
      z
        .string()
        .transform((v) => v.replaceAll('\0', '').trim())
        .pipe(z.string().max(ANSWER_MAX)),
    ),
  }),
  z.strictObject({
    kind: z.literal('booking'),
    id: z.uuid(),
    /** Eine der freien Anfangszeiten. */
    start: z.iso.datetime(),
    topic: z
      .string()
      .transform((v) => v.replaceAll('\0', '').trim())
      .pipe(z.string().max(TOPIC_MAX))
      .optional(),
  }),
  /** Ein Platz in einer Gruppen-Session. */
  z.strictObject({ kind: z.literal('group_session'), id: z.uuid() }),
  z.strictObject({
    kind: z.literal('question'),
    /** Das Thema der Fragerunde. */
    id: z.uuid(),
    blocks: forumBlocks.min(1),
    author_name: z.string().trim().min(1).max(80).optional(),
  }),
  z.strictObject({
    kind: z.literal('gift'),
    id: z.uuid(),
    /** Nur bei Mitgliedschaften; ohne Monate ist `id` ein Beitrag. */
    months: z.literal(GIFT_MONTHS).optional(),
    sender_name: z.string().trim().max(GIFT_NAME_MAX).optional(),
    recipient_email: emailInput.optional(),
    message: z.string().trim().max(GIFT_MESSAGE_MAX).optional(),
  }),
]);

/** Schema `CheckoutInput`. Rabatte beim Kündigen kommen mit ihrem eigenen Teil. */
export const checkoutInput = z.strictObject({
  creator_return: z.string().max(512).optional(),
  football: z
    .strictObject({
      slug: z.string().regex(/^[a-z0-9-]{2,59}$/),
      seat: z.uuid().optional(),
      episode: z.int().positive().optional(),
      stand: z.uuid().optional(),
      section: z
        .string()
        .regex(/^[a-z]{2,24}$/)
        .optional(),
      detail: z
        .string()
        .regex(/^[a-zA-Z0-9._-]{1,64}$/)
        .optional(),
    })
    .optional(),
  creator_id: z.uuid(),
  item,
  currency: z.enum(['CHF', 'EUR', 'USD']),
  email: emailInput.optional(),
  age_confirmed: z.boolean(),
  withdrawal_waiver: z.boolean(),
  payment_method_id: z.uuid().optional(),
  /** Persönliche Einladung aus dem Patreon-Import; bringt den Wechselrabatt. */
  invite_token: z.string().max(200).optional(),
  promo_code: promoCode.optional(),
  gift_code_id: z.uuid().optional(),
  tracking_code: z.string().max(60).optional(),
  offer_test_id: z.uuid().optional(),
  /** Link eines Fans, der den Creator empfohlen hat (W-4). */
  referral_code: z.string().max(40).optional(),
  utm: z
    .partialRecord(
      z.enum(['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content']),
      z.string().max(200),
    )
    .optional(),
});
export type CheckoutInput = z.infer<typeof checkoutInput>;

/** Was gekauft wird, geprüft und mit Preis. */
export interface Purchase {
  creator: creators;
  /** Steht auf dem Beleg und bei Stripe. */
  label: string;
  amount: number;
  currency: Currency;
  methods: ChargeMethod[];
  /** Der Creator hat den Betrag allein festgelegt; nur darauf gibt es Rabatt. */
  fixed: boolean;
  /** Seite, zu der es nach der Zahlung geht; Pfad auf der Seite des Creators oder beim Postfach auf der Hauptdomain. */
  path: string;
  onMainDomain: boolean;
  /** Beitrag mit eigenen Verkaufsregeln; fehlt bei allem anderen und bei Geschenken. */
  post?: { row: posts; price: prices; sold: number };
  what:
    | { kind: 'order'; line: OrderLine }
    /** `trialDays`: So lange zahlen neue Mitglieder nichts. */
    | { kind: 'tier'; tierId: string; price: prices; trialDays: number | null };
}

const notForSale = () => new Problem(409, 'not_for_sale', 'Dieses Angebot gibt es gerade nicht zu kaufen');

const soldOut = () => new Problem(409, 'product_sold_out', 'Das Produkt ist ausverkauft');

const giftWords = (item: { sender_name?: string; recipient_email?: string; message?: string }) => ({
  senderName: item.sender_name || undefined,
  recipientEmail: item.recipient_email,
  message: item.message || undefined,
});

/** Der Preis zählt, nicht die Anfrage. Nur bei freier Preiswahl bestimmt der Fan den Betrag. */
function chosenAmount(price: prices, wanted: number | undefined, suggest: boolean) {
  const least = Number(price.amount_minor);
  if (price.model === 'fixed') return least;
  if (suggest && wanted === undefined) return Number(price.suggested_minor ?? least);
  if (wanted === undefined) throw invalidField('amount_minor', 'required', 'Der Betrag fehlt');
  if (wanted < Math.max(least, PRICE_MIN)) throw invalidField('amount_minor', 'too_small', 'Betrag zu klein');
  if (wanted > PRICE_MAX) throw invalidField('amount_minor', 'too_large', 'Betrag zu gross');
  return wanted;
}

/** Zahlungsarten von Stripe für diesen Betrag: TWINT nur in Franken, Lastschrift nur für Mitgliedschaften in Euro. */
export function methodsFor(currency: Currency, total: number, recurring: boolean): ChargeMethod[] {
  return [
    'card',
    ...(currency === 'CHF' && total <= 500_000 ? (['twint'] as const) : []),
    ...(currency === 'EUR' && recurring ? (['sepa_debit'] as const) : []),
  ];
}

const labels = {
  de: { tip: 'Trinkgeld für', message: 'Nachricht an', file: 'Anhang von', question: 'Frage an' },
  en: { tip: 'Tip for', message: 'Message to', file: 'Attachment from', question: 'Question for' },
  es: { tip: 'Propina para', message: 'Mensaje para', file: 'Archivo adjunto de', question: 'Pregunta para' },
  fr: { tip: 'Pourboire pour', message: 'Message à', file: 'Pièce jointe de', question: 'Question pour' },
  it: { tip: 'Mancia per', message: 'Messaggio a', file: 'Allegato di', question: 'Domanda per' },
  nl: { tip: 'Fooi voor', message: 'Bericht aan', file: 'Bijlage van', question: 'Vraag voor' },
  pt: { tip: 'Gorjeta para', message: 'Mensagem para', file: 'Anexo de', question: 'Pergunta para' },
};

/** Prüft ein Angebot so, wie es auf der öffentlichen Seite steht. */
export async function findPurchase(
  db: DbLike,
  input: CheckoutInput,
  locale: Locale,
  /** Fehlt bei freier Preiswahl der Betrag, gilt der Vorschlag. */
  suggest = false,
  viewer?: string,
): Promise<Purchase> {
  const { creator_id, currency, item } = input;
  const creator = await db.creators.findUnique({ where: { id: creator_id } });
  if (!creator || creator.status !== 'published') throw notFound();
  if (isDemoCreator(creator.id)) throw notForSale();
  const [on, paid] = await Promise.all([features(db, creator_id), paidOffersVisible(db, creator_id)]);
  if (!paid) throw notForSale();
  const current = { creator_id, currency, valid_until: null };
  const result = (
    label: string,
    total: number,
    what: Purchase['what'],
    path = '',
    onMainDomain = false,
  ): Purchase => {
    if (creator.max_payment_minor !== null && total > Number(creator.max_payment_minor)) {
      throw invalidField('amount_minor', 'too_large', 'Betrag zu gross');
    }
    const methods = methodsFor(currency, total, what.kind === 'tier');
    const fixed = what.kind === 'tier';
    return { creator, label, amount: total, currency, methods, fixed, path, onMainDomain, what };
  };

  if (item.kind === 'cart') {
    if (!on.has('shop') || creator.default_currency !== currency) throw unavailable();
    const parcel = await priceCart(db, creator_id, currency, item, viewer);
    const total = parcel.subtotal + parcel.postage;
    if (!suggest && item.expected !== total)
      throw new Problem(409, 'price_changed', 'Der Preis hat sich geändert');
    const first = parcel.lines.find((l) => l.variant)!;
    return result(
      parcel.lines
        .map((l) => l.qty + ' × ' + l.name)
        .join(', ')
        .slice(0, 150),
      total,
      { kind: 'order', line: { kind: 'product', productId: first.product, amount: total, parcel } },
    );
  }

  if (item.kind === 'wish') {
    const { id, amount_minor, anonymous, message } = item;
    const { title, thanks } = await checkWish(db, creator_id, currency, id, amount_minor);
    const total = wishTotal(amount_minor);
    return result(title, total, {
      kind: 'order',
      line: {
        kind: 'wish',
        amount: total,
        contribution: {
          wish_id: id,
          title,
          thanks,
          amount_minor,
          fee_minor: wishFee(amount_minor),
          anonymous,
          message: message ?? '',
        },
      },
    });
  }
  if (item.kind === 'tip') {
    if (!on.has('tips')) throw notForSale();
    const { amount_minor: total, message } = item;
    if (total < PRICE_MIN) throw invalidField('amount_minor', 'too_small', 'Betrag zu klein');
    if (total > PRICE_MAX) throw invalidField('amount_minor', 'too_large', 'Betrag zu gross');
    const label = `${labels[locale].tip} ${creator.name}`;
    const line = { kind: 'tip', amount: total, message: message || undefined } as const;
    return result(label, total, { kind: 'order', line });
  }
  if (item.kind === 'paid_message') {
    const offer = await paidMessageOffer(db, creator);
    const total = offer?.prices.find((price) => price.currency === currency)?.amount_minor;
    if (!offer || !total) throw notForSale();
    const label = `${labels[locale].message} ${creator.name}`;
    const line = {
      kind: 'paid_message',
      amount: total,
      seal: item.seal,
      replyDays: offer.reply_deadline_days,
    } as const;
    return result(label, total, { kind: 'order', line }, `/nachricht/${creator.handle}`, true);
  }
  if (item.kind === 'message_unlock') {
    const lock = await db.message_unlocks.findFirst({
      where: { id: item.id, creator_id, currency, messages: { status: 'sent', deleted_at: null } },
    });
    if (!on.has('inbox') || !lock) throw notForSale();
    const label = `${labels[locale].file} ${creator.name}`;
    const line = {
      kind: 'message_unlock',
      messageUnlockId: lock.id,
      amount: Number(lock.amount_minor),
    } as const;
    return result(label, line.amount, { kind: 'order', line }, `/nachricht/${creator.handle}`, true);
  }
  if (item.kind === 'request') {
    const offer = (await requestOffers(db, creator)).find(({ id }) => id === item.id);
    const total = offer?.prices.find((price) => price.currency === currency)?.amount_minor;
    if (!offer || !total) throw notForSale();
    const line = {
      kind: 'request',
      amount: total,
      typeId: offer.id,
      type: offer.kind,
      title: offer.title,
      deliveryDays: offer.delivery_days,
      answers: readAnswers(offer.fields, item.answers),
      partnership: item.partnership,
    } as const;
    return result(
      `${offer.title}, ${creator.name}`,
      total,
      { kind: 'order', line },
      `/anfragen/neu/${creator.handle}/${offer.id}`,
      true,
    );
  }
  if (item.kind === 'booking') {
    const offer = (await callOffers(db, creator)).find(({ id }) => id === item.id);
    const total = offer?.prices.find((price) => price.currency === currency)?.amount_minor;
    if (!offer || !total) throw notForSale();
    // Ob die Zeit noch frei ist, entscheidet erst die Bestellung; vorher hielte sie noch der eigene letzte Versuch.
    const line = {
      kind: 'booking',
      amount: total,
      typeId: offer.id,
      title: offer.title,
      minutes: offer.minutes,
      start: new Date(item.start),
      topic: item.topic || null,
    } as const;
    return result(
      `${offer.title}, ${creator.name}`,
      total,
      { kind: 'order', line },
      `/calls/neu/${creator.handle}/${offer.id}`,
      true,
    );
  }
  if (item.kind === 'group_session') {
    const offer = await buyableSession(db, creator, item.id);
    const total = offer?.prices.find((price) => price.currency === currency)?.amount_minor;
    if (!offer || !total) throw notForSale();
    return result(
      `${offer.title}, ${creator.name}`,
      total,
      { kind: 'order', line: { kind: 'group_session', amount: total, sessionId: offer.id } },
      `/calls/gruppe/${offer.id}`,
      true,
    );
  }
  if (item.kind === 'question') {
    await requireFlag(db, 'comments');
    const round = on.has('forum') ? await findPaidRound(db, creator, item.id) : null;
    const price = round?.prices.find((p) => p.currency === currency);
    if (!round || !price) throw notForSale();
    const { thread } = round;
    const line = {
      kind: 'question',
      amount: Number(price.amount_minor),
      threadId: thread.id,
      blocks: await checkMentions(db, creator, thread.forum_id, item.blocks),
      // Ob die Moderation sie zuerst freigibt, hängt von der Person ab und entscheidet sich bei der Bestellung.
      held: true,
    } as const;
    const label = `${labels[locale].question} ${creator.name}`;
    return result(label, line.amount, { kind: 'order', line }, entryPath(thread));
  }
  const { months } = item.kind === 'gift' ? item : {};
  if (item.kind === 'gift' && months) {
    const tier = await db.tiers.findFirst({
      where: { id: item.id, creator_id, status: 'published', giftable: true, member_limit: null },
    });
    const prices = await db.prices.findMany({ where: { ...current, tier_id: item.id } });
    const per = (interval: string) => {
      const price = prices.find((p) => p.billing_interval === interval);
      return price ? Number(price.amount_minor) : null;
    };
    const monthly = per('month');
    if (!on.has('memberships') || !tier || !monthly) throw notForSale();
    const line = {
      kind: 'gift',
      tierId: tier.id,
      months,
      amount: giftAmount(monthly, per('year'), months),
      ...giftWords(item),
    } as const;
    return result(giftLabel(locale, tier.name, months), line.amount, { kind: 'order', line });
  }
  if (item.kind === 'tier') {
    const tier = await db.tiers.findFirst({ where: { id: item.id, creator_id, status: 'published' } });
    const price = await db.prices.findFirst({ where: { ...current, id: item.price_id, tier_id: item.id } });
    if (!on.has('memberships') || !tier || !price) throw notForSale();
    return result(`${tier.name}, ${creator.name}`, Number(price.amount_minor), {
      kind: 'tier',
      tierId: tier.id,
      price,
      trialDays: tier.trial_days,
    });
  }
  if (item.kind === 'post' || item.kind === 'gift') {
    const post = await db.posts.findFirst({
      where: {
        id: item.id,
        creator_id,
        status: 'published',
        deleted_at: null,
        post_access_rules: {
          some: { kind: 'purchase', OR: [{ available_from: null }, { available_from: { lte: new Date() } }] },
        },
      },
    });
    const price = await db.prices.findFirst({ where: { ...current, post_id: item.id } });
    if (!on.has('posts') || !post || !price) throw notForSale();
    const rules = rulesOf(post);
    const sold = (await soldFor(db, [post])).get(post.id) ?? 0;
    requireOffer(post, sold);
    const accessHours = rules.access_hours ?? undefined;
    if (item.kind === 'gift') {
      if (!rules.giftable) throw notForSale();
      // Verschenkt wird zum normalen Preis, bei freier Preiswahl zum Mindestpreis.
      const line = {
        kind: 'gift',
        postId: post.id,
        amount: Number(price.amount_minor),
        accessHours,
        ...giftWords(item),
      } as const;
      return result(giftLabel(locale, post.title), line.amount, { kind: 'order', line });
    }
    const total = chosenAmount(price, item.amount_minor, suggest);
    const line = { kind: 'post', postId: post.id, amount: total, priceId: price.id, accessHours } as const;
    const path = purchasePath({ posts: post, products: null });
    return {
      ...result(post.title, total, { kind: 'order', line }, path),
      fixed: price.model === 'fixed',
      post: { row: post, price, sold },
    };
  }
  if (item.kind === 'pass') {
    const pass = await db.passes.findFirst({ where: { id: item.id, creator_id, status: 'published' } });
    const price = await db.prices.findFirst({ where: { ...current, pass_id: item.id } });
    if (!on.has('posts') || !pass || !price) throw notForSale();
    const line = {
      kind: 'pass',
      passId: pass.id,
      amount: Number(price.amount_minor),
      priceId: price.id,
      accessHours: pass.hours,
    } as const;
    return {
      ...result(`${passLabel(locale, pass.hours)}, ${creator.name}`, line.amount, { kind: 'order', line }),
      fixed: true,
    };
  }
  if (item.kind === 'course') {
    const course = await db.courses.findFirst({ where: { id: item.id, creator_id, status: 'published' } });
    const price = await db.prices.findFirst({ where: { ...current, course_id: item.id } });
    if (!on.has('courses') || !course || !price) throw notForSale();
    const total = chosenAmount(price, item.amount_minor, suggest);
    const line = { kind: 'course', courseId: course.id, amount: total, priceId: price.id } as const;
    const path = purchasePath({ courses: course });
    return { ...result(course.name, total, { kind: 'order', line }, path), fixed: price.model === 'fixed' };
  }
  if (item.kind === 'bundle') {
    const bundle = await db.bundles.findFirst({
      where: { id: item.id, creator_id, status: 'published' },
      include: bundleInclude,
    });
    const price = await db.prices.findFirst({ where: { ...current, bundle_id: item.id } });
    if (!on.has('shop') || !bundle || !price || !isComplete(bundle)) throw notForSale();
    const productIds = bundle.bundle_items.map((row) => row.product_id);
    const licensed = bundle.bundle_items
      .filter((row) => row.products.kind === 'license_key')
      .map((row) => row.product_id);
    const left = await licenseKeyCounts(db, licensed);
    if (licensed.some((id) => !left(id).left)) throw soldOut();
    const line = {
      kind: 'bundle',
      bundleId: bundle.id,
      productIds,
      courseIds: bundle.bundle_courses.map((row) => row.course_id),
      partners: bundle.bundle_partners.length
        ? Object.fromEntries(bundle.bundle_partners.map((row) => [row.partner_id, row.share_bps]))
        : undefined,
      amount: Number(price.amount_minor),
      priceId: price.id,
    } as const;
    const path = purchasePath({ bundles: bundle });
    // Den Preis eines gemeinsamen Bundles haben alle zugesagt, darum gilt darauf kein Rabatt.
    const fixed = !line.partners;
    return { ...result(bundle.name, line.amount, { kind: 'order', line }, path), fixed };
  }
  const product = await db.products.findFirst({
    where: { id: item.id, creator_id, status: 'published', deleted_at: null },
  });
  const price = await db.prices.findFirst({ where: { ...current, product_id: item.id } });
  if (!on.has('shop') || !product || product.goods || !price) throw notForSale();
  if (
    product.kind === 'license_key' &&
    !(await db.license_keys.count({ where: { product_id: product.id, order_item_id: null } }))
  )
    throw soldOut();
  const total = chosenAmount(price, item.amount_minor, suggest);
  const line = { kind: 'product', productId: product.id, amount: total, priceId: price.id } as const;
  const path = purchasePath({ posts: null, products: product });
  return { ...result(product.name, total, { kind: 'order', line }, path), fixed: price.model === 'fixed' };
}

/** Tage der Probezeit für diese Person. Je Seite gibt es sie einmal, für alle, die dort noch nie Mitglied waren. */
export async function trialFor(
  db: DbLike,
  { creator, what }: Purchase,
  user_id: string | undefined,
  discount: Discount | null,
) {
  if (what.kind !== 'tier' || !what.trialDays) return null;
  // Der Link zur Rückkehr (B-4) geht nur an frühere Mitglieder. So stimmt der Betrag schon vor der Anmeldung.
  if (discount && 'offer' in discount.source && discount.source.offer.kind === 'win_back') return null;
  const before =
    user_id &&
    (await db.subscriptions.count({
      where: { creator_id: creator.id, user_id, current_period_start: { not: null } },
    }));
  return before ? null : what.trialDays;
}

/** Trinkgeld, Nachrichten und Geschenke haben nichts, was man nur einmal kauft. */
const resourceOf = (line: OrderLine) =>
  line.kind === 'post'
    ? line.postId
    : line.kind === 'product'
      ? line.productId
      : line.kind === 'message_unlock'
        ? line.messageUnlockId
        : line.kind === 'course'
          ? line.courseId
          : line.kind === 'bundle'
            ? line.bundleId
            : line.kind === 'pass'
              ? line.passId
              : null;

const alreadyOwned = () => new Problem(409, 'already_owned', 'Das ist schon freigeschaltet');

/** Hat die Person das schon? Trinkgeld und Nachrichten gehen mehrmals. */
export async function requireNew(db: DbLike, { creator, what, currency }: Purchase, userId: string) {
  if (creator.owner_user_id === userId) throw new Problem(409, 'own_page', 'Das ist die eigene Seite');
  if (what.kind === 'tier') {
    const live = await db.subscriptions.count({
      where: { creator_id: creator.id, user_id: userId, ended_at: null, status: { not: 'incomplete' } },
    });
    if (live) throw new Problem(409, 'already_member', 'Es läuft schon eine Mitgliedschaft');
    return;
  }
  const { line } = what;
  if (line.kind === 'product' && line.parcel) {
    const ids = line.parcel.lines.filter((l) => !l.variant).map((l) => l.product);
    if (
      ids.length &&
      (await db.entitlements.count({
        where: { resource_type: 'product', resource_id: { in: ids }, user_id: userId, revoked_at: null },
      }))
    )
      throw alreadyOwned();
    return;
  }
  if (line.kind === 'request' && line.partnership) {
    const current = await bookingTarget(db, line.partnership, {
      creator: creator.id,
      buyer: userId,
      package: line.typeId,
      title: line.title,
      days: line.deliveryDays,
      amount: line.amount,
      currency,
    });
    if (!current) throw notForSale();
  }
  if (line.kind === 'question') await questionHeld(db, creator, line, userId);
  if (['paid_message', 'request', 'booking', 'group_session', 'question'].includes(line.kind)) {
    // Gesperrte erfahren nicht, dass sie gesperrt sind.
    if ((await findConversation(db, creator.id, userId))?.blocked_at) throw notForSale();
    if (line.kind === 'group_session') {
      const where = { session_id: line.sessionId, user_id: userId, status: 'booked' };
      if (await db.group_seats.count({ where })) throw alreadyOwned();
    }
    return;
  }
  if (line.kind === 'message_unlock') {
    const mine = await db.message_unlocks.count({
      where: { id: line.messageUnlockId, messages: { conversations: { user_id: userId } } },
    });
    if (!mine) throw notForSale();
  }
  const id = resourceOf(line);
  // Ein weiterer Zeitpass verlängert den laufenden.
  if (!id || line.kind === 'pass') return;
  if (line.kind === 'bundle') {
    const own = { id: { in: Object.keys(line.partners ?? {}) }, owner_user_id: userId };
    if (await db.creators.count({ where: own }))
      throw new Problem(409, 'own_page', 'Da ist die eigene Seite dabei');
    const [all] = await db.$queryRaw<{ owned: boolean }[]>`
      select bool_and(can_access(${userId}::uuid, kind, id)) as owned from (
        select 'product' as kind, unnest(${line.productIds}::uuid[]) as id
        union all select 'course', unnest(${line.courseIds}::uuid[])
      ) as content`;
    if (all?.owned) throw alreadyOwned();
    return;
  }
  const [row] = await db.$queryRaw<{ owned: boolean }[]>`
    select can_access(${userId}::uuid, ${line.kind}, ${id}::uuid) as owned`;
  if (row?.owned) throw alreadyOwned();
}

/** Ohne Zahlung bei Stripe liegen geblieben, etwa nach einem Absturz mitten im Beginn. */
const isOld = (row: { stripe_checkout_session_id: string | null; created_at: Date }) =>
  !row.stripe_checkout_session_id && Date.now() - row.created_at.getTime() > 2 * 60_000;

/** Begonnene, noch offene Käufe derselben Sache. */
export async function openCheckouts(db: DbLike, { creator, what }: Purchase, userId: string) {
  const mine = { creator_id: creator.id, user_id: userId };
  if (what.kind === 'tier') {
    const rows = await db.subscriptions.findMany({
      where: { ...mine, status: 'incomplete', ended_at: null },
    });
    return rows.map((row) => ({
      id: row.id,
      session: row.stripe_checkout_session_id,
      stalled: !row.stripe_subscription_id && isOld(row),
    }));
  }
  const { line } = what;
  if (line.kind === 'product' && line.parcel) return [];
  if (line.kind === 'request' && line.partnership) {
    const { proposal, period } = line.partnership;
    const rows = await db.orders.findMany({
      where: {
        ...mine,
        status: 'pending',
        requests: { sponsor_bookings: { proposal_id: proposal, period } },
      },
    });
    return rows.map((row) => ({ id: row.id, session: row.stripe_checkout_session_id, stalled: isOld(row) }));
  }
  const id = resourceOf(line);
  // Wer eine andere Zeit wählt, gibt die zuerst reservierte wieder frei.
  const same = line.kind === 'booking' ? { kind: line.kind } : id ? { [`${line.kind}_id`]: id } : null;
  if (!same && line.kind !== 'group_session') return [];
  const rows = await db.orders.findMany({
    where: {
      ...mine,
      status: 'pending',
      ...(line.kind === 'group_session'
        ? { group_seats: { session_id: line.sessionId } }
        : { order_items: { some: same! } }),
    },
  });
  return rows.map((row) => ({ id: row.id, session: row.stripe_checkout_session_id, stalled: isOld(row) }));
}

/** Ist auf dieser Stufe noch etwas frei? */
export async function hasSeat(db: DbLike, tierId: string) {
  const { member_limit } = await db.tiers.findUniqueOrThrow({ where: { id: tierId } });
  if (member_limit === null) return true;
  return (await db.subscriptions.count({ where: { tier_id: tierId, ended_at: null } })) < member_limit;
}

/** Reserviert einen Platz. Offene Zahlungen zählen mit, bis sie ablaufen. */
export async function requireSeat(tx: DbLike, tierId: string) {
  const [tier] = await tx.$queryRaw<{ member_limit: number | null }[]>`
    select member_limit from tiers where id = ${tierId}::uuid for update`;
  if (tier?.member_limit == null) return;
  if (!(await hasSeat(tx, tierId))) throw new Problem(409, 'sold_out', 'Alle Plätze sind vergeben');
}

/** Der Preis einer Stufe entsteht bei Stripe mit dem ersten Kauf. */
export async function stripePrice(db: DbLike, billing: Billing, price: prices, label: string) {
  if (price.stripe_price_id) return price.stripe_price_id;
  const id = await billing.createPrice({
    priceId: price.id,
    label,
    amount: Number(price.amount_minor),
    currency: price.currency as Currency,
    interval: price.billing_interval as 'month' | 'year',
  });
  await db.prices.updateMany({ where: { id: price.id }, data: { stripe_price_id: id } });
  return id;
}

/** Auf welcher Adresse die Kasse für diesen Kauf steht. */
export const checkoutHome = (env: Env, { creator, onMainDomain }: Purchase) =>
  onMainDomain ? env.WEB_ORIGIN : creatorUrl(env.WEB_ORIGIN, creator.handle);

// Nur öffentliche Seiten, auf denen auch die Kasse eingebunden ist. Insbesondere keine API- oder Anmeldepfade.
const checkoutPage = (path: string) =>
  path === '/' ||
  validSlug(path.slice(1)) ||
  Object.values(hubPaths).includes(path.slice(1)) ||
  /^\/(?:beitrag|produkt|kurs|bundle|aktion|links|forum|chat)(?:\/[a-z0-9-]{1,100}){1,3}$/.test(path);

/** Der Host gehört stets zum gekauften Angebot. Die Bank kehrt auf den geöffneten Reiter oder zum Beitrag zurück. */
export function returnUrl(env: Env, purchase: Purchase, token: string, from?: string) {
  const home = checkoutHome(env, purchase);
  const handle = purchase.creator.handle;
  const root = '/c/' + handle;
  const path = !purchase.onMainDomain && safeRedirectPath(from);
  let target = new URL(home + (purchase.path || '/'));
  if (path) {
    const source = new URL(path, env.WEB_ORIGIN);
    const local = source.pathname === root ? '/' : source.pathname.slice(root.length);
    if ((source.pathname === root || source.pathname.startsWith(root + '/')) && checkoutPage(local)) {
      const clean = new URL(creatorReturn(handle, source), env.WEB_ORIGIN);
      target = new URL(home + local);
      target.search = clean.search;
      target.hash = clean.hash;
    }
  }
  target.searchParams.set('kasse', token);
  return target.href;
}
