import { verifyDirect } from '../lib/direct-security';
import { bindSeat, bindMemberSeat, Capacity } from '@aera/db/football';
import { entryPath } from '@aera/core/forum';
import { purchasePath } from '@aera/core/page';
import { ruleName, rulesOf } from '@aera/core/sales-rules';
import { usableCredit } from '@aera/core/growth';
import { hashToken } from '@aera/core/tokens';
import { includedVat, vatFor } from '@aera/core/vat';
import { SlotTaken } from '@aera/db/bookings';
import type { DbLike } from '@aera/db';
import { SessionFull } from '@aera/db/group-sessions';
import { creditBalance } from '@aera/db/credits';
import { referralLink } from '@aera/db/fan-referrals';
import { unavailableWish, wishMode } from '../lib/wishlist';
import { abandonCheckout, completeOrder, createOrder } from '@aera/db/purchases';
import type { FastifyRequest } from 'fastify';
import { z } from 'zod';
import { SavedMethodFailed, type Billing } from '../lib/billing';
import {
  checkoutHome,
  checkoutInput,
  findPurchase,
  openCheckouts,
  requireNew,
  requireSeat,
  returnUrl,
  stripePrice,
  trialFor,
  type CheckoutInput,
  type Purchase,
} from '../lib/checkout';
import { slotTaken } from '../lib/calls';
import { soldOut } from '../lib/group-sessions';
import {
  claimPromo,
  discountOn,
  findDiscount,
  reserveDiscount,
  ruleDiscount,
  stripeCoupon,
} from '../lib/discount';
import { methodView } from '../lib/fan-views';
import { attributeOfferTest } from '../lib/offer-tests';
import { customerFor, registerWallets, savedMethods } from '../lib/payment-methods';
import { currentPrices, priceView } from '../lib/prices';
import { claimPost } from '../lib/post-rules';
import { requireName } from '../lib/forum-write';
import { requireProof } from '../lib/proof';
import { invalidField, mfaRequired, notFound, Problem, unauthorized } from '../lib/problem';
import { questionHeld } from '../lib/rounds';
import { checkoutToken } from '../lib/secrets';
import { accountUnavailable, requestPageLocale } from '../lib/users';
import { requireFlag } from '../lib/platform';
import { needsSecondFactor, startSession } from '../plugins/sessions';
import type { App } from '../plugins/validation';

// Attribute one checkout to its source. A later edit of the access rules must not move past revenue.
async function footballOrigin(
  tx: DbLike,
  creator_id: string,
  { slug, seat, episode, stand }: NonNullable<CheckoutInput['football']>,
  {
    order_id,
    subscription_id,
    ...offer
  }: { order_id?: string; subscription_id?: string; tier_id?: string; product_id?: string; pass_id?: string },
) {
  const book = await tx.fm_books.findFirst({
    where: {
      creator_id,
      slug,
      fm_studios: { enabled: true },
      ...(seat
        ? { fm_rounds: { some: { fm_seats: { some: { id: seat, order_id, subscription_id } } } } }
        : { fm_rules: { some: offer } }),
    },
    select: {
      id: true,
      fm_snapshots: {
        where: {
          id: stand,
          episode: stand ? undefined : episode,
          release_at: { lte: new Date() },
          withdrawn_at: null,
        },
        select: { episode: true },
        orderBy: { episode: 'desc' },
        take: 1,
      },
    },
  });
  const issue = book?.fm_snapshots[0];
  return book && issue ? { book_id: book.id, episode: issue.episode } : null;
}

const DAY = 24 * 3600_000;
const rentalHours = ({ what }: Purchase) =>
  (what.kind === 'order' && 'accessHours' in what.line && what.line.accessHours) || null;
const inProgress = () => new Problem(409, 'checkout_in_progress', 'Für diesen Kauf läuft schon eine Zahlung');

/** Wohin es nach dem Kauf geht. */
const targetPath = (
  handle: string,
  item: (NonNullable<Parameters<typeof purchasePath>[0]> & { kind: string }) | undefined,
) => {
  if (item?.kind === 'request') return '/anfragen';
  if (item?.kind === 'booking' || item?.kind === 'group_session') return '/calls';
  if (item?.kind === 'paid_message' || item?.kind === 'message_unlock') return `/nachricht/${handle}`;
  return `/c/${handle}${purchasePath(item)}`;
};

export async function checkoutRoutes(app: App) {
  const { db, redis, env, billing } = app.ctx;
  const stripe = (): Billing => {
    if (!billing) throw new Problem(409, 'payments_unavailable', 'Zahlungen sind noch nicht eingerichtet');
    return billing;
  };

  /** Angemeldete Person oder Gast mit laufender Sitzung. */
  async function currentBuyer(request: FastifyRequest) {
    if (!request.auth) return null;
    if (needsSecondFactor(request.auth)) throw mfaRequired();
    return db.users.findUniqueOrThrow({ where: { id: request.auth.userId } });
  }

  /** Guthaben gilt nur für Beiträge und Produkte und nur für die angemeldete Person selbst (W-4). */
  const creditOf = async (tx: DbLike, user_id: string, { what, creator, currency }: Purchase) =>
    what.kind === 'order' &&
    (what.line.kind === 'post' || (what.line.kind === 'product' && !what.line.parcel))
      ? creditBalance(tx, { creator_id: creator.id, user_id, currency })
      : 0;

  const requiresAccount = (kind: CheckoutInput['item']['kind']) =>
    ['paid_message', 'message_unlock', 'request', 'booking', 'group_session', 'question'].includes(kind);

  /** Eine gespeicherte Zahlungsart lässt sich nur für Mitgliedschaften verwenden. */
  const savedFor = async (userId: string, { what, currency, methods }: Purchase) =>
    what.kind === 'tier' ? savedMethods(db, userId, { currency, types: methods }) : [];

  app.get(
    '/desktop/payment-return',
    { schema: { querystring: z.object({ platform: z.enum(['windows', 'ios']).optional() }) } },
    async (request, reply) => {
      reply.header('Cache-Control', 'no-store');
      const { platform } = request.query;
      if (platform === 'windows') {
        return reply
          .type('text/plain; charset=utf-8')
          .send(
            'Du kannst dieses Fenster schliessen. Kehre in die Ovateo-App zurück und prüfe dort den Status.',
          );
      }
      return reply.redirect(
        platform === 'ios'
          ? 'com.ovateo.members.payment://checkout/return'
          : 'com.ovateo.mac://payment/return',
      );
    },
  );

  app.post(
    '/checkout/quote',
    { config: { fromPages: true, perMinute: 60 }, schema: { body: checkoutInput } },
    async (request) => {
      stripe();
      if (request.body.item.kind === 'wish' && wishMode(env) === 'off') throw unavailableWish();
      const buyer = await currentBuyer(request);
      const purchase = await findPurchase(db, request.body, requestPageLocale(request), true, buyer?.id);
      if (buyer) await requireNew(db, purchase, buyer.id);
      const { currency, methods } = purchase;
      const discount = await findDiscount(db, request.body, purchase, buyer?.id);
      const promo = discount && 'promo' in discount.source ? discount.source.promo : null;
      const rule = discount && 'rule' in discount.source ? discount.source.rule : null;
      const { kind } = request.body.item;
      const prices =
        'id' in request.body.item &&
        !['message_unlock', 'request', 'booking', 'group_session', 'question', 'gift', 'wish'].includes(kind)
          ? await db.prices.findMany({
              ...currentPrices,
              where: { ...currentPrices.where, [`${kind}_id`]: request.body.item.id },
            })
          : [];
      const saved = buyer ? await savedFor(buyer.id, purchase) : [];
      const vat = vatFor(
        env,
        request.body.item.kind === 'cart' ? request.body.item.address.country : buyer?.country,
      );
      const price = purchase.amount - (discount?.amount ?? 0);
      const trialDays = await trialFor(db, purchase, buyer?.id, discount);
      const balance = buyer ? await creditOf(db, buyer.id, purchase) : 0;
      const credit = usableCredit(price, balance);
      const total = trialDays ? 0 : price - credit;
      const parcel =
        purchase.what.kind === 'order' && purchase.what.line.kind === 'product'
          ? purchase.what.line.parcel
          : undefined;
      return {
        ...(buyer && { desktop_checkout: true }),
        ...(!buyer && !requiresAccount(kind) && { desktop_guest_checkout: true }),
        item_label: purchase.label,
        ...(parcel && {
          delivery: {
            method: parcel.rate,
            postage: parcel.postage,
            lines: parcel.lines.map(({ qty, name, label, amount }) => ({ qty, name, label, amount })),
          },
        }),
        total: { amount_minor: total, currency },
        tax: { amount_minor: vat ? includedVat(total, vat.rateBps) : 0, currency },
        tax_rate_bps: vat?.rateBps ?? null,
        payment_methods: methods.flatMap((m) => (m === 'card' ? ['card', 'apple_pay', 'google_pay'] : [m])),
        prices: prices.map((price) => priceView(price)),
        discount: discount && { amount_minor: discount.amount, currency },
        credit: credit ? { amount_minor: credit, currency } : null,
        credit_balance: balance ? { amount_minor: balance, currency } : null,
        discount_months: discount && discount.months,
        trial: trialDays && {
          days: trialDays,
          ends_at: new Date(Date.now() + trialDays * DAY),
          then: { amount_minor: price, currency },
        },
        promo_code: promo?.code ?? null,
        gift_code_id: promo?.percent_off === 10000 ? promo.id : null,
        sale: rule
          ? {
              name: ruleName(requestPageLocale(request), rulesOf(purchase.post!.row), rule),
              ends_at: rule.ends_at,
            }
          : promo?.name
            ? { name: promo.name, ends_at: promo.ends_at! }
            : null,
        access_hours: rentalHours(purchase),
        legal_name: env.LEGAL_NAME ?? null,
        legal_address: env.LEGAL_ADDRESS ?? null,
        buyer: buyer && { email: buyer.email, age_confirmed: buyer.age_confirmed_at !== null },
        saved_methods: saved.map(methodView),
      };
    },
  );

  /**
   * Konto zum Kauf. Eine unbekannte E-Mail ergibt ein Gastkonto. Gehört sie schon zu einem Konto, zählt der Kauf dort,
   * ohne dass dieser Browser Zugang bekommt (AN-8).
   */
  async function findBuyer(request: FastifyRequest, { email, age_confirmed, item }: CheckoutInput) {
    const current = await currentBuyer(request);
    // Das alles steht im Postfach oder im Forum und braucht ein Konto.
    if (requiresAccount(item.kind) && (!current || current.is_guest)) throw unauthorized();
    if (current) {
      if (!current.age_confirmed_at) {
        if (!age_confirmed) throw invalidField('age_confirmed', 'required', 'Das Mindestalter ist 16 Jahre');
        await db.users.update({ where: { id: current.id }, data: { age_confirmed_at: new Date() } });
      }
      return { user: current, here: true, created: false };
    }
    if (!email) throw invalidField('email', 'required', 'Die E-Mail fehlt');
    if (!age_confirmed) throw invalidField('age_confirmed', 'required', 'Das Mindestalter ist 16 Jahre');
    await requireProof(request, '/checkout');
    const { count } = await db.users.createMany({
      data: { email, is_guest: true, age_confirmed_at: new Date(), locale: requestPageLocale(request) },
      skipDuplicates: true,
    });
    const user = await db.users.findUniqueOrThrow({ where: { email } });
    if (user.status !== 'active') throw accountUnavailable();
    return { user, here: count > 0, created: count > 0 };
  }

  const byToken = async (hash: Uint8Array<ArrayBuffer>) => {
    const where = { checkout_token_hash: hash };
    const [order, subscription] = await Promise.all([
      db.orders.findUnique({
        where,
        include: {
          order_items: {
            include: { posts: true, products: true, courses: true, bundles: true, gifts: true },
          },
          forum_paid_questions: {
            include: { forum_threads: { include: { forums: { select: { slug: true, kind: true } } } } },
          },
        },
      }),
      db.subscriptions.findUnique({
        where,
        include: { prices_subscriptions_creator_id_price_idToprices: true, offers: true },
      }),
    ]);
    return { order, subscription };
  };

  app.post(
    '/checkout',
    {
      config: { fromPages: true, perMinute: 20 },
      schema: {
        body: checkoutInput.extend({
          desktop: z
            .strictObject({
              guest: z.literal(true).optional(),
              platform: z.enum(['windows', 'ios']).optional(),
              amount_minor: z.int().nonnegative(),
              currency: z.enum(['CHF', 'EUR', 'USD']),
            })
            .optional(),
        }),
        headers: z.object({ 'idempotency-key': z.string().min(16).max(128) }),
      },
    },
    async (request, reply) => {
      await requireFlag(db, 'checkout');
      const input = request.body;
      if (input.item.kind === 'wish' && wishMode(env) === 'off') throw unavailableWish();
      const desktop = input.desktop;
      const account = desktop && (await currentBuyer(request));
      if (desktop?.guest) {
        if (account || !input.email || requiresAccount(input.item.kind) || input.payment_method_id)
          throw new Problem(401, 'sign_in_first', 'Bitte anmelden');
      } else if (desktop && !account) throw new Problem(401, 'sign_in_first', 'Bitte anmelden');
      const token = checkoutToken(
        env,
        request.headers['idempotency-key'],
        account ? { user: account.id, input } : input,
      );
      const checkTotal = (amount: number, currency: string) => {
        if (desktop && (desktop.amount_minor !== amount || desktop.currency !== currency))
          throw new Problem(409, 'price_changed', 'Der Preis hat sich geändert');
      };
      const hash = hashToken(token);
      const answer = (
        row: { kind: 'order' | 'tier'; id: string },
        total: { amount_minor: number; currency: string },
        clientSecret: string | null,
        hostedURL?: string | null,
      ) => {
        reply.code(201);
        return {
          checkout_token: token,
          order_id: row.kind === 'order' ? row.id : null,
          subscription_id: row.kind === 'tier' ? row.id : null,
          client_secret: clientSecret,
          ...(hostedURL && { checkout_url: hostedURL }),
          requires_payment: clientSecret !== null || !!hostedURL,
          // Eine Bestellung ohne Zahlung deckt das Guthaben oder ein Geschenkcode; eine Mitgliedschaft braucht auch in der Probezeit eine Karte.
          uses_saved_method: !hostedURL && clientSecret === null && row.kind === 'tier',
          total,
        };
      };

      // Die Antwort ging verloren und der Browser fragt nochmals.
      const { order, subscription } = await byToken(hash);
      const known = order ?? subscription;
      // New guest orders validate in findBuyer. A retry needs its own single-use proof.
      if (known && desktop?.guest) await requireProof(request, '/checkout');
      if (order?.status === 'paid' && !order.total_minor)
        return answer({ kind: 'order', id: order.id }, { amount_minor: 0, currency: order.currency }, null);
      if (known) {
        const session = known.stripe_checkout_session_id;
        const hostedURL = session && desktop ? await stripe().hostedURL(session, desktop.platform) : null;
        const secret = session && !desktop ? await stripe().clientSecret(session) : null;
        if (
          !hostedURL &&
          !secret &&
          !(subscription?.payment_method_id && subscription.stripe_subscription_id)
        ) {
          throw inProgress();
        }
        const price = subscription?.prices_subscriptions_creator_id_price_idToprices;
        const full = Number(order?.total_minor ?? price!.amount_minor);
        const [offer] = subscription?.offers ?? [];
        return answer(
          { kind: order ? 'order' : 'tier', id: known.id },
          {
            amount_minor: subscription?.trial_ends_at ? 0 : full - (offer ? discountOn(offer, full) : 0),
            currency: known.currency,
          },
          secret,
          hostedURL,
        );
      }

      stripe();
      const viewer = input.item.kind === 'cart' ? (await currentBuyer(request))?.id : undefined;
      const purchase = await findPurchase(db, input, requestPageLocale(request), false, viewer);
      const { what, creator, currency } = purchase;
      let discount = await findDiscount(db, input, purchase, undefined);
      const giftCode =
        discount && 'promo' in discount.source && discount.source.promo.percent_off === 10000
          ? discount.source.promo
          : null;
      // Ein inzwischen ersetzter Code darf aus einer kostenlosen Zusage keinen bezahlten Kauf machen.
      if (input.gift_code_id && giftCode?.id !== input.gift_code_id)
        throw invalidField('promo_code', 'expired', 'Dieser Geschenkcode ist nicht mehr gültig');
      if (giftCode && !(await currentBuyer(request))?.email_verified_at)
        throw new Problem(409, 'sign_in_first', 'Zum Einlösen bitte anmelden');
      const offered = await trialFor(db, purchase, undefined, discount);
      // Ein Geschenk beginnt erst mit dem Einlösen, bis dahin bleibt das Widerrufsrecht.
      const later =
        (input.item.kind === 'cart' && input.item.lines.every((l) => l.variant)) ||
        (what.kind === 'order' && ['tip', 'gift', 'wish'].includes(what.line.kind));
      if (!later && !input.withdrawal_waiver) {
        throw invalidField('withdrawal_waiver', 'required', 'Die Zustimmung zum sofortigen Beginn fehlt');
      }
      const { user, here, created } = await findBuyer(request, input);
      /** Ohne Anmeldung erfährt niemand, was zu dieser E-Mail gehört. */
      const discreet = async <T>(check: Promise<T>) => {
        try {
          return await check;
        } catch (err) {
          if (!here) throw new Problem(409, 'sign_in_first', 'Bitte zuerst anmelden');
          throw err;
        }
      };
      await discreet(requireNew(db, purchase, user.id));
      // Den Mitgliederpreis zeigt die Kasse nur Angemeldeten.
      const own = here ? await ruleDiscount(db, purchase, user.id) : null;
      if (own && own.amount >= (discount?.amount ?? 0)) discount = own;
      const amount = purchase.amount - (discount?.amount ?? 0);
      const trialDays = offered && (await trialFor(db, purchase, user.id, discount));
      // Die Kasse zeigte eine Probezeit, und dieses Konto hatte schon eine Mitgliedschaft.
      if (offered && !trialDays && !here) throw new Problem(409, 'sign_in_first', 'Bitte zuerst anmelden');
      if (what.kind === 'tier') checkTotal(trialDays ? 0 : amount, currency);
      const method =
        input.payment_method_id && here
          ? (await savedFor(user.id, purchase)).find((m) => m.id === input.payment_method_id)
          : undefined;
      if (input.payment_method_id && !method) {
        throw invalidField('payment_method_id', 'not_found', 'Diese Zahlungsart gibt es nicht');
      }

      const reference = (id: string) => (what.kind === 'order' ? { order_id: id } : { subscription_id: id });
      // Höchstens eine offene Zahlung je Sache, damit niemand zweimal bezahlt.
      for (const open of await openCheckouts(db, purchase, user.id)) {
        const closed = open.session ? await stripe().closeCheckout(open.session) : open.stalled;
        if (!closed) throw inProgress();
        await abandonCheckout(db, reference(open.id), 'expired');
      }

      const link = input.tracking_code
        ? await db.tracking_links.findFirst({ where: { creator_id: creator.id, code: input.tracking_code } })
        : null;
      const friend = input.referral_code
        ? await referralLink(db, input.referral_code, creator.id, user.id)
        : null;
      const { row, credit, offer } = await db.$transaction(async (tx) => {
        await tx.$queryRaw`select id from users where id = ${user.id}::uuid for update`;
        if (input.item.kind === 'cart' || input.item.kind === 'wish') {
          await tx.$queryRaw`select id from creators where id = ${creator.id}::uuid for update`;
          const checked = await findPurchase(tx, input, requestPageLocale(request), false, viewer);
          if (JSON.stringify(checked.what) !== JSON.stringify(what))
            throw new Problem(409, 'price_changed', 'Das Angebot hat sich geändert');
        }
        await discreet(requireNew(tx, purchase, user.id));
        if ((await openCheckouts(tx, purchase, user.id)).length) throw inProgress();
        const promo = await discreet(claimPromo(tx, discount, user.id));
        const rule = discount && 'rule' in discount.source ? discount.source.rule : null;
        const postId = what.kind === 'order' && 'postId' in what.line && what.line.postId;
        if (postId) await claimPost(tx, postId, rule && rule.rule);
        if (what.kind === 'order') {
          // Erst hier, denn die Sperre auf dem Konto verhindert, dass zwei Käufe dasselbe Guthaben verbrauchen.
          const credit = here ? usableCredit(amount, await creditOf(tx, user.id, purchase)) : 0;
          checkTotal(amount - credit, currency);
          const { line } = what;
          if (line.kind === 'question')
            await requireName(
              tx,
              { readerId: user.id, userId: user.id, role: 'fan' },
              input.item.kind === 'question' ? input.item.author_name : undefined,
            );
          const held = line.kind === 'question' && {
            held: await questionHeld(tx, creator, line, user.id),
          };
          if (line.kind === 'paid_message')
            line.verified = await verifyDirect(tx, creator, user.id, user.id, line.seal, 'paid');
          const order = await createOrder(tx, {
            creatorId: creator.id,
            userId: user.id,
            currency,
            line: { ...line, ...held, amount },
            discount: discount ? { promoCodeId: promo?.id, amount: discount.amount } : undefined,
            checkoutTokenHash: hash,
            withdrawalWaiverAt: input.withdrawal_waiver ? new Date() : null,
            trackingLinkId: link?.id,
            fanReferralLinkId: friend?.id,
            credit,
            utm: input.utm,
          }).catch((err) => {
            throw err instanceof SlotTaken ? slotTaken() : err instanceof SessionFull ? soldOut() : err;
          });
          if (line.kind === 'product' && !line.parcel) {
            await attributeOfferTest(tx, request, creator.id, input.offer_test_id, line.priceId, {
              order_id: order.id,
            });
            try {
              await bindSeat(tx, creator.id, user.id, line.productId, order.id, input.football?.seat);
            } catch (e) {
              if (e instanceof Capacity) throw soldOut();
              throw e;
            }
          }
          if (input.football && (line.kind === 'product' || line.kind === 'pass')) {
            const origin = await footballOrigin(tx, creator.id, input.football, {
              order_id: order.id,
              ...(line.kind === 'product' ? { product_id: line.productId } : { pass_id: line.passId }),
            });
            if (origin) await tx.fm_sales.create({ data: { ...origin, order_id: order.id } });
          }
          // Bei Geschenkcodes oder ausreichendem Guthaben gibt es nichts zu bezahlen und Stripe erfährt nichts davon.
          if (credit === amount) await completeOrder(tx, order.id, new Date());
          return { row: order, credit, offer: null };
        }
        await requireSeat(tx, what.tierId);
        const made = await tx.subscriptions.create({
          data: {
            creator_id: creator.id,
            user_id: user.id,
            tier_id: what.tierId,
            price_id: what.price.id,
            currency,
            status: 'incomplete',
            checkout_token_hash: hash,
            payment_method_id: method?.id,
            trial_ends_at: trialDays ? new Date(Date.now() + trialDays * DAY) : null,
            tracking_link_id: link?.id,
            fan_referral_link_id: friend?.id,
            utm: input.utm,
          },
        });
        await attributeOfferTest(tx, request, creator.id, input.offer_test_id, what.price.id, {
          subscription_id: made.id,
        });
        if (input.football?.seat) {
          if (!here || trialDays || !amount) throw soldOut();
          try {
            await bindMemberSeat(
              tx,
              creator.id,
              user.id,
              what.tierId,
              made.id,
              input.football.seat,
              input.football.slug,
            );
          } catch (error) {
            if (error instanceof Capacity) throw soldOut();
            throw error;
          }
        }
        if (input.football) {
          const origin = await footballOrigin(tx, creator.id, input.football, {
            subscription_id: made.id,
            tier_id: what.tierId,
          });
          if (origin) await tx.fm_joins.create({ data: { ...origin, subscription_id: made.id } });
        }
        const offer = discount && (await reserveDiscount(tx, discount, made));
        if (discount && !offer) throw inProgress();
        return { row: made, credit: 0, offer };
      });
      const rest = { amount_minor: amount - credit, currency };
      if (!rest.amount_minor) return answer({ kind: what.kind, id: row.id }, rest, null);

      let secret: string | null = null;
      let hostedURL: string | undefined;
      try {
        const customer = await customerFor(db, stripe(), user, currency);
        const price =
          what.kind === 'tier' ? await stripePrice(db, stripe(), what.price, purchase.label) : null;
        const coupon = offer ? await stripeCoupon(db, stripe(), offer) : undefined;
        if (method) {
          const id = await stripe().subscribe({
            subscriptionId: row.id,
            customer,
            stripePrice: price!,
            paymentMethod: method.stripe_payment_method_id,
            coupon,
            trialDays: trialDays ?? undefined,
          });
          await db.subscriptions.update({ where: { id: row.id }, data: { stripe_subscription_id: id } });
        } else {
          registerWallets(redis, stripe(), app.log, checkoutHome(env, purchase));
          const base = {
            customer,
            currency,
            methods: purchase.methods,
            ...(desktop && { hosted: desktop.platform ?? (true as const) }),
            returnUrl: input.football
              ? (() => {
                  const { slug, seat: _, ...fields } = input.football;
                  const url = new URL('/c/' + creator.handle + '/vereinsheft/' + slug, env.WEB_ORIGIN);
                  url.searchParams.set('kasse', token);
                  for (const [key, val] of Object.entries(fields)) url.searchParams.set(key, String(val));
                  return url.href;
                })()
              : returnUrl(env, purchase, token, desktop ? undefined : input.creator_return),
          };
          const session = await stripe().startCheckout(
            price
              ? {
                  ...base,
                  kind: 'recurring',
                  reference: { subscription_id: row.id },
                  stripePrice: price,
                  coupon,
                  trialDays: trialDays ?? undefined,
                }
              : {
                  ...base,
                  kind: 'once',
                  reference: { order_id: row.id },
                  label: purchase.label,
                  amount: rest.amount_minor,
                },
          );
          secret = session.clientSecret;
          hostedURL = session.url;
          const data = { stripe_checkout_session_id: session.id };
          if (what.kind === 'order') await db.orders.update({ where: { id: row.id }, data });
          else await db.subscriptions.update({ where: { id: row.id }, data });
        }
      } catch (err) {
        await abandonCheckout(db, reference(row.id), 'failed');
        if (err instanceof SavedMethodFailed) {
          throw new Problem(409, 'saved_method_failed', 'Die gespeicherte Zahlungsart geht nicht');
        }
        throw err;
      }
      if (created) await startSession(request, reply, user.id, { secondFactor: false });
      return answer(
        { kind: what.kind, id: row.id },
        trialDays ? { ...rest, amount_minor: 0 } : rest,
        secret,
        hostedURL,
      );
    },
  );

  /** Wer das zufällige Token kennt, erfährt den Stand; Zugang gibt es nur für das Konto des Kaufs. */
  app.get(
    '/checkout/:checkoutToken',
    {
      schema: {
        params: z.object({ checkoutToken: z.string().min(20).max(100) }),
        querystring: z.object({ returned: z.literal('true').optional() }),
      },
    },
    async (request) => {
      const { order, subscription } = await byToken(hashToken(request.params.checkoutToken));
      const row = order ?? subscription;
      if (!row) throw notFound();
      const { status } = row;
      const mine = request.auth?.userId === row.user_id && !needsSecondFactor(request.auth);
      const settled = order
        ? ['paid', 'partially_refunded'].includes(status)
        : ['active', 'past_due'].includes(status);
      // Lieferungen, Geschenke und Dienstleistungen haben keinen eigenen digitalen Zugang am Käuferkonto.
      const needsGrant =
        !!subscription ||
        order?.order_items.some((item) =>
          item.kind === 'product'
            ? !item.products?.goods
            : ['post', 'pass', 'message_unlock', 'course', 'bundle'].includes(item.kind),
        );
      const now = new Date();
      const [creator, lastPayment, grant] = await Promise.all([
        db.creators.findUniqueOrThrow({ where: { id: row.creator_id }, select: { handle: true } }),
        // Eine vollständig erstattete laufende Periode kann bei Stripe noch auf die Kündigung warten.
        settled && subscription
          ? db.payments.findFirst({
              where: { subscription_id: subscription.id, paid_at: { not: null } },
              orderBy: [{ paid_at: 'desc' }, { id: 'desc' }],
              select: { status: true },
            })
          : null,
        settled && mine && needsGrant
          ? db.entitlements.findFirst({
              where: {
                source_type: order ? 'order' : 'subscription',
                source_id: row.id,
                user_id: row.user_id,
                ...(subscription && { resource_type: 'tier', resource_id: subscription.tier_id }),
                revoked_at: null,
                starts_at: { lte: now },
                OR: [{ ends_at: null }, { ends_at: { gt: now } }],
              },
              select: { id: true },
            })
          : null,
      ]);
      const paid =
        settled && (!lastPayment || ['succeeded', 'partially_refunded'].includes(lastPayment.status));
      const pending = status === 'pending' || status === 'incomplete';
      const session = row.stripe_checkout_session_id;
      // Zurück aus TWINT oder der Bank und bei Stripe noch offen: Die Zahlung wurde abgebrochen.
      const canceled =
        pending && request.query.returned && session && (await stripe().clientSecret(session)) !== null;
      const question = order?.forum_paid_questions;
      return {
        status: paid
          ? 'paid'
          : canceled || status === 'failed'
            ? 'failed'
            : pending
              ? 'processing'
              : 'expired',
        kind: order ? order.order_items[0]!.kind : 'tier',
        ...(order?.order_items.some((i) => i.products?.goods) && { shipping: true }),
        has_access: paid && mine && (!needsGrant || !!grant),
        access_by_email: !mine,
        target_path: order?.order_items.some((i) => i.products?.goods)
          ? '/bestellungen'
          : question?.forum_threads
            ? `/c/${creator.handle}${entryPath(question.forum_threads, question.comment_id)}`
            : targetPath(creator.handle, order?.order_items[0]),
        gift_code: paid && mine ? (order?.order_items[0]?.gifts?.code ?? null) : null,
        failure_code: canceled ? 'canceled' : null,
      };
    },
  );
}
