import { creatorUrl } from '@aera/core/page';
import { hashToken } from '@aera/core/tokens';
import type { DbLike } from '@aera/db';
import { abandonCheckout, createOrder } from '@aera/db/purchases';
import type { FastifyRequest } from 'fastify';
import { z } from 'zod';
import { SavedMethodFailed, type Billing } from '../lib/billing';
import {
  checkoutInput,
  findPurchase,
  openCheckouts,
  requireNew,
  requireSeat,
  returnUrl,
  stripePrice,
  type CheckoutInput,
  type Purchase,
} from '../lib/checkout';
import { discountOn, findDiscount, reserveDiscount, stripeCoupon } from '../lib/discount';
import { currentPrices, priceView } from '../lib/prices';
import { invalidField, mfaRequired, notFound, Problem } from '../lib/problem';
import { checkoutToken } from '../lib/secrets';
import { accountUnavailable, requestLocale } from '../lib/users';
import { needsSecondFactor, startSession } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const DAY_SECONDS = 24 * 3600;
const inProgress = () => new Problem(409, 'checkout_in_progress', 'Für diesen Kauf läuft schon eine Zahlung');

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

  /** Jede Mitgliedschaft speichert ihre Karte neu; angeboten wird dieselbe Karte nur einmal. */
  async function savedMethods(user_id: string, { what, currency, methods }: Purchase) {
    if (what.kind !== 'tier') return [];
    const rows = await db.payment_methods.findMany({
      where: { user_id, currency, revoked_at: null, type: { in: methods } },
      orderBy: [{ is_default: 'desc' }, { created_at: 'desc' }],
    });
    const same = (row: (typeof rows)[number]) =>
      [row.type, row.wallet, row.brand, row.last4, row.exp_month, row.exp_year].join('/');
    return rows.filter((row, i) => rows.findIndex((other) => same(other) === same(row)) === i);
  }

  app.post(
    '/checkout/quote',
    { config: { fromPages: true, perMinute: 60 }, schema: { body: checkoutInput } },
    async (request) => {
      stripe();
      const buyer = await currentBuyer(request);
      const purchase = await findPurchase(db, request.body, requestLocale(request), true);
      if (buyer) await requireNew(db, purchase, buyer.id);
      const { currency, methods } = purchase;
      const discount = await findDiscount(db, request.body, purchase);
      const { kind } = request.body.item;
      const prices =
        'id' in request.body.item
          ? await db.prices.findMany({
              ...currentPrices,
              where: { ...currentPrices.where, [`${kind}_id`]: request.body.item.id },
            })
          : [];
      const saved = buyer ? await savedMethods(buyer.id, purchase) : [];
      return {
        item_label: purchase.label,
        total: { amount_minor: purchase.amount - (discount?.amount ?? 0), currency },
        // Stripe Tax folgt, sobald die Anmeldung zur Steuer steht.
        tax: { amount_minor: 0, currency },
        payment_methods: methods.flatMap((m) => (m === 'card' ? ['card', 'apple_pay', 'google_pay'] : [m])),
        prices: prices.map(priceView),
        discount: discount && { amount_minor: discount.amount, currency },
        discount_months: discount && discount.offer.duration_months,
        legal_name: env.LEGAL_NAME ?? null,
        legal_address: env.LEGAL_ADDRESS ?? null,
        buyer: buyer && { email: buyer.email, age_confirmed: buyer.age_confirmed_at !== null },
        saved_methods: saved.map((m) => ({
          id: m.id,
          type: m.type,
          wallet: m.wallet,
          currency: m.currency,
          brand: m.brand,
          last4: m.last4,
          exp_month: m.exp_month,
          exp_year: m.exp_year,
          is_default: m.is_default,
        })),
      };
    },
  );

  /**
   * Konto zum Kauf. Eine unbekannte E-Mail ergibt ein Gastkonto. Gehört sie schon zu einem Konto, zählt der Kauf dort,
   * ohne dass dieser Browser Zugang bekommt (AN-8).
   */
  async function findBuyer(request: FastifyRequest, { email, age_confirmed }: CheckoutInput) {
    const current = await currentBuyer(request);
    if (current) {
      if (!current.age_confirmed_at) {
        if (!age_confirmed) throw invalidField('age_confirmed', 'required', 'Das Mindestalter ist 16 Jahre');
        await db.users.update({ where: { id: current.id }, data: { age_confirmed_at: new Date() } });
      }
      return { user: current, here: true, created: false };
    }
    if (!email) throw invalidField('email', 'required', 'Die E-Mail fehlt');
    if (!age_confirmed) throw invalidField('age_confirmed', 'required', 'Das Mindestalter ist 16 Jahre');
    const { count } = await db.users.createMany({
      data: { email, is_guest: true, age_confirmed_at: new Date(), locale: requestLocale(request) },
      skipDuplicates: true,
    });
    const user = await db.users.findUniqueOrThrow({ where: { email } });
    if (user.status !== 'active') throw accountUnavailable();
    return { user, here: count > 0, created: count > 0 };
  }

  async function customerFor(user: { id: string; email: string | null }, purchase: Purchase) {
    const { currency } = purchase;
    const key = { user_id: user.id, currency };
    const known = await db.stripe_customers.findUnique({ where: { user_id_currency: key } });
    if (known) return known.stripe_customer_id;
    const id = await stripe().createCustomer({ userId: user.id, email: user.email!, currency });
    await db.stripe_customers.createMany({
      data: { ...key, stripe_customer_id: id },
      skipDuplicates: true,
    });
    return id;
  }

  /** Meldet die Adresse einmal für Apple Pay und Google Pay an. Ohne sie bleiben die übrigen Zahlungsarten. */
  function registerWallets({ creator }: Purchase) {
    const { hostname } = new URL(creatorUrl(env.WEB_ORIGIN, creator.handle));
    const key = `wallets:${hostname}`;
    redis
      .set(key, '1', 'EX', 90 * DAY_SECONDS, 'NX')
      .then((first) => (first ? stripe().registerWallets(hostname) : undefined))
      .catch(async (err) => {
        app.log.warn({ err, hostname }, 'Apple Pay und Google Pay liessen sich nicht anmelden');
        await redis.expire(key, 3600);
      })
      .catch(() => undefined);
  }

  const byToken = async (hash: Uint8Array<ArrayBuffer>) => {
    const where = { checkout_token_hash: hash };
    const [order, subscription] = await Promise.all([
      db.orders.findUnique({ where, include: { order_items: { include: { posts: true } } } }),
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
        body: checkoutInput,
        headers: z.object({ 'idempotency-key': z.string().min(16).max(128) }),
      },
    },
    async (request, reply) => {
      const input = request.body;
      const token = checkoutToken(env, request.headers['idempotency-key'], input);
      const hash = hashToken(token);
      const answer = (
        row: { kind: 'order' | 'tier'; id: string },
        total: { amount_minor: number; currency: string },
        clientSecret: string | null,
      ) => {
        reply.code(201);
        return {
          checkout_token: token,
          order_id: row.kind === 'order' ? row.id : null,
          subscription_id: row.kind === 'tier' ? row.id : null,
          client_secret: clientSecret,
          requires_payment: clientSecret !== null,
          uses_saved_method: clientSecret === null,
          total,
        };
      };

      // Die Antwort ging verloren und der Browser fragt nochmals.
      const { order, subscription } = await byToken(hash);
      const known = order ?? subscription;
      if (known) {
        const session = known.stripe_checkout_session_id;
        const secret = session ? await stripe().clientSecret(session) : null;
        if (!secret && !(subscription?.payment_method_id && subscription.stripe_subscription_id)) {
          throw inProgress();
        }
        const price = subscription?.prices_subscriptions_creator_id_price_idToprices;
        const full = Number(order?.total_minor ?? price!.amount_minor);
        const [offer] = subscription?.offers ?? [];
        return answer(
          { kind: order ? 'order' : 'tier', id: known.id },
          { amount_minor: full - (offer ? discountOn(offer, full) : 0), currency: known.currency },
          secret,
        );
      }

      stripe();
      const purchase = await findPurchase(db, input, requestLocale(request));
      const { what, creator, currency } = purchase;
      const discount = await findDiscount(db, input, purchase);
      const amount = purchase.amount - (discount?.amount ?? 0);
      const tip = what.kind === 'order' && what.line.kind === 'tip';
      if (!tip && !input.withdrawal_waiver) {
        throw invalidField('withdrawal_waiver', 'required', 'Die Zustimmung zum sofortigen Beginn fehlt');
      }
      const { user, here, created } = await findBuyer(request, input);
      const requireFresh = async (tx: DbLike) => {
        try {
          await requireNew(tx, purchase, user.id);
        } catch (err) {
          // Ohne Anmeldung erfährt niemand, was zu dieser E-Mail gehört.
          if (!here) throw new Problem(409, 'sign_in_first', 'Bitte zuerst anmelden');
          throw err;
        }
      };
      await requireFresh(db);
      const method =
        input.payment_method_id && here
          ? (await savedMethods(user.id, purchase)).find((m) => m.id === input.payment_method_id)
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
      const row = await db.$transaction(async (tx) => {
        await tx.$queryRaw`select id from users where id = ${user.id}::uuid for update`;
        await requireFresh(tx);
        if ((await openCheckouts(tx, purchase, user.id)).length) throw inProgress();
        if (what.kind === 'order') {
          return createOrder(tx, {
            creatorId: creator.id,
            userId: user.id,
            currency,
            line: what.line,
            checkoutTokenHash: hash,
            withdrawalWaiverAt: input.withdrawal_waiver ? new Date() : null,
            trackingLinkId: link?.id,
            utm: input.utm,
          });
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
            tracking_link_id: link?.id,
            utm: input.utm,
          },
        });
        if (discount && !(await reserveDiscount(tx, discount, made.id))) throw inProgress();
        return made;
      });

      let secret: string | null = null;
      try {
        const customer = await customerFor(user, purchase);
        const price =
          what.kind === 'tier' ? await stripePrice(db, stripe(), what.price, purchase.label) : null;
        const coupon = discount ? await stripeCoupon(db, stripe(), discount.offer) : undefined;
        if (method) {
          const id = await stripe().subscribe({
            subscriptionId: row.id,
            customer,
            stripePrice: price!,
            paymentMethod: method.stripe_payment_method_id,
            coupon,
          });
          await db.subscriptions.update({ where: { id: row.id }, data: { stripe_subscription_id: id } });
        } else {
          registerWallets(purchase);
          const base = {
            customer,
            currency,
            methods: purchase.methods,
            returnUrl: returnUrl(env, purchase, token),
          };
          const session = await stripe().startCheckout(
            price
              ? {
                  ...base,
                  kind: 'recurring',
                  reference: { subscription_id: row.id },
                  stripePrice: price,
                  coupon,
                }
              : {
                  ...base,
                  kind: 'once',
                  reference: { order_id: row.id },
                  label: purchase.label,
                  amount,
                },
          );
          secret = session.clientSecret;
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
      return answer({ kind: what.kind, id: row.id }, { amount_minor: amount, currency }, secret);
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
      const creator = await db.creators.findUniqueOrThrow({ where: { id: row.creator_id } });
      const paid = order
        ? !['pending', 'failed', 'expired'].includes(status)
        : ['active', 'past_due', 'paused'].includes(status);
      const pending = status === 'pending' || status === 'incomplete';
      const session = row.stripe_checkout_session_id;
      // Zurück aus TWINT oder der Bank und bei Stripe noch offen: Die Zahlung wurde abgebrochen.
      const canceled =
        pending && request.query.returned && session && (await stripe().clientSecret(session)) !== null;
      const mine = request.auth?.userId === row.user_id;
      const post = order?.order_items[0]?.posts;
      return {
        status: paid
          ? 'paid'
          : canceled || status === 'failed'
            ? 'failed'
            : pending
              ? 'processing'
              : 'expired',
        kind: order ? order.order_items[0]!.kind : 'tier',
        has_access: paid && mine,
        access_by_email: !mine,
        target_path: `/c/${creator.handle}${post ? `/beitrag/${post.slug}` : ''}`,
        failure_code: canceled ? 'canceled' : null,
      };
    },
  );
}
