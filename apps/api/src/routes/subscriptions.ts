import type { DbLike, offers, Prisma } from '@aera/db';
import { annualOffers } from '@aera/db/annual';
import { loyaltyBadges } from '@aera/db/loyalty';
import { switchPrice, updateMembership } from '@aera/db/memberships';
import { GRACE_MS, inTrial } from '@aera/db/purchases';
import type { FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { Env } from '../env';
import { SavedMethodFailed, type Billing } from '../lib/billing';
import { hasSeat, requireSeat, stripePrice } from '../lib/checkout';
import { features } from '../lib/creators';
import { endDiscount, losesDiscount, mayRetain, runningDiscounts, stripeCoupon } from '../lib/discount';
import { methodView, money, publicCreators } from '../lib/fan-views';
import { addMonths } from '../lib/months';
import { page, pageArgs, pageQuery } from '../lib/pagination';
import { priceView } from '../lib/prices';
import { notFound, Problem } from '../lib/problem';
import { tierInclude, tierViews } from '../lib/tiers';
import { requireAuth } from '../plugins/sessions';
import type { App } from '../plugins/validation';

export const subscriptionInclude = {
  payment_methods: true,
  prices_subscriptions_creator_id_price_idToprices: true,
  tiers_subscriptions_creator_id_tier_idTotiers: { include: tierInclude },
  prices_subscriptions_creator_id_pending_price_idToprices: true,
  tiers_subscriptions_creator_id_pending_tier_idTotiers: { select: { name: true } },
} satisfies Prisma.subscriptionsInclude;
type Row = Prisma.subscriptionsGetPayload<{ include: typeof subscriptionInclude }>;

const params = z.object({ subscriptionId: z.uuid() });
const headers = z.object({ 'idempotency-key': z.string().min(16).max(128) });
const changeBody = z.strictObject({ tier_id: z.uuid(), price_id: z.uuid() });
/** So lange kann jemand über einen gezeigten Rabatt nachdenken. */
const OFFER_MS = 24 * 3600_000;
/** Zeit für die Anfragen an Stripe, während die Mitgliedschaft gesperrt ist. */
const CALL = { timeout: 40_000 };

const conflict = (code: string, message: string) => new Problem(409, code, message);
const monthly = (price: { amount_minor: bigint; billing_interval: string }) =>
  Number(price.amount_minor) / (price.billing_interval === 'year' ? 12 : 1);

/** Rabatte gelten für Monatspreise. Auf einer Jahresrechnung würde derselbe Satz ein Vielfaches kosten. */
const yearly = (price: { billing_interval: string }) => price.billing_interval === 'year';

/** Nie bezahlte Anläufe sind keine Mitgliedschaft. */
export const started = { status: { not: 'incomplete' }, current_period_start: { not: null } };

/** Schema `Subscription`, je Kennung. */
export async function subscriptionViews(tx: DbLike, env: Env, rows: Row[], userId: string) {
  const creators = await tx.creators.findMany({ where: { id: { in: rows.map((r) => r.creator_id) } } });
  const [people, tiers, discounts, annual, badges] = await Promise.all([
    publicCreators(tx, env, creators, userId),
    tierViews(
      tx,
      env,
      rows.map((row) => row.tiers_subscriptions_creator_id_tier_idTotiers),
    ),
    runningDiscounts(tx, rows),
    annualOffers(
      tx,
      rows.map((row) => row.id),
    ),
    loyaltyBadges(
      tx,
      rows.map((row) => row.creator_id),
      [userId],
    ),
  ]);
  const annualView = (id: string) => {
    const offer = annual.get(id);
    return offer ? { price_id: offer.price_id, saving: money(offer.saving_minor, offer.currency) } : null;
  };
  return new Map(
    rows.map((row, i) => [
      row.id,
      {
        id: row.id,
        creator: people.get(row.creator_id)!,
        tier: tiers[i]!,
        price: priceView(row.prices_subscriptions_creator_id_price_idToprices),
        status: row.status,
        current_period_end: row.current_period_end,
        trial_ends_at: inTrial(row) && !row.ended_at ? row.current_period_end : null,
        resumes_at: row.resumes_at,
        cancel_at_period_end: row.cancel_at_period_end,
        pending_tier_id: row.pending_tier_id,
        pending_tier_name: row.tiers_subscriptions_creator_id_pending_tier_idTotiers?.name ?? null,
        pending_price:
          row.prices_subscriptions_creator_id_pending_price_idToprices &&
          priceView(row.prices_subscriptions_creator_id_pending_price_idToprices),
        discount: discounts.get(row.id) ?? null,
        payment_method: row.payment_methods && methodView(row.payment_methods),
        annual_offer: annualView(row.id),
        badges: ['active', 'past_due', 'paused'].includes(row.status) ? badges(row.creator_id, userId) : [],
        grace_ends_at:
          row.status === 'past_due' ? new Date(row.current_period_start!.getTime() + GRACE_MS) : null,
      },
    ]),
  );
}

/** Eigene Mitgliedschaften: ansehen, wechseln, pausieren, kündigen (F-5, B-2, B-3). Auch Gäste dürfen das. */
export async function subscriptionRoutes(app: App) {
  const { db, env, billing } = app.ctx;
  const stripe = (): Billing => {
    if (!billing) throw conflict('payments_unavailable', 'Zahlungen sind noch nicht eingerichtet');
    return billing;
  };
  const config = { access: 'user', guests: true } as const;
  const find = async (tx: DbLike, id: string, user_id: string) => {
    const row = await tx.subscriptions.findFirst({
      where: { ...started, id, user_id },
      include: subscriptionInclude,
    });
    if (!row) throw notFound();
    return row;
  };
  const view = async (tx: DbLike, id: string, userId: string) =>
    (await subscriptionViews(tx, env, [await find(tx, id, userId)], userId)).get(id)!;

  app.get('/subscriptions', { config, schema: { querystring: pageQuery } }, async (request) => {
    const { userId: user_id } = requireAuth(request);
    const { where, ...args } = pageArgs(request.query);
    const rows = await db.subscriptions.findMany({
      where: { ...where, ...started, user_id },
      ...args,
      include: subscriptionInclude,
    });
    const items = await subscriptionViews(db, env, rows, user_id);
    return page(rows, request.query.limit, (row) => items.get(row.id)!);
  });

  app.get('/subscriptions/:subscriptionId', { config, schema: { params } }, (request) =>
    view(db, request.params.subscriptionId, requireAuth(request).userId),
  );

  /** Führt eine Änderung an einer laufenden Mitgliedschaft aus. Gleichzeitige Änderungen warten aufeinander. */
  function change(
    request: FastifyRequest<{ Params: { subscriptionId: string } }>,
    action: (tx: DbLike, row: Row & { stripe: string; end: Date }) => Promise<unknown>,
  ) {
    const { userId } = requireAuth(request);
    const { subscriptionId: id } = request.params;
    return db.$transaction(async (tx) => {
      await tx.$queryRaw`select id from subscriptions where id = ${id}::uuid for update`;
      const row = await find(tx, id, userId);
      if (row.ended_at || row.status === 'canceled') {
        throw conflict('membership_ended', 'Diese Mitgliedschaft ist beendet');
      }
      await action(tx, { ...row, stripe: row.stripe_subscription_id!, end: row.current_period_end! });
      return view(tx, id, userId);
    }, CALL);
  }
  const requireActive = (row: Row) => {
    if (row.status === 'past_due') throw conflict('payment_open', 'Zuerst braucht es die offene Zahlung');
    if (row.status === 'paused') throw conflict('membership_paused', 'Diese Mitgliedschaft pausiert');
    if (row.cancel_at_period_end) throw conflict('cancel_scheduled', 'Diese Mitgliedschaft ist gekündigt');
  };

  async function pause(tx: DbLike, row: Row & { stripe: string; end: Date }, months: number) {
    requireActive(row);
    const now = new Date();
    // Die bezahlten Tage gehen nicht verloren: Um so viel, wie der Zugang ruht, rückt die Abbuchung nach hinten.
    const end = addMonths(row.end, months);
    await stripe().moveRenewal(row.stripe, end);
    await updateMembership(
      tx,
      row.id,
      {
        status: 'paused',
        paused_at: now,
        resumes_at: addMonths(now, months),
        current_period_end: end,
      },
      'paused',
    );
  }

  app.post(
    '/subscriptions/:subscriptionId/pause',
    {
      config,
      schema: { params, headers, body: z.strictObject({ months: z.number().int().min(1).max(3) }) },
    },
    (request) => change(request, (tx, row) => pause(tx, row, request.body.months)),
  );

  app.post('/subscriptions/:subscriptionId/resume', { config, schema: { params, headers } }, (request) =>
    change(request, async (tx, row) => {
      if (row.cancel_at_period_end) {
        await stripe().setCancel(row.stripe, false);
        await updateMembership(
          tx,
          row.id,
          { cancel_at_period_end: false, canceled_at: null },
          'cancel_reverted',
        );
      } else if (row.status === 'paused') {
        const unused = Math.max(0, row.resumes_at!.getTime() - Date.now());
        const end = new Date(row.end.getTime() - Math.floor(unused / 1000) * 1000);
        await stripe().moveRenewal(row.stripe, end);
        await updateMembership(
          tx,
          row.id,
          { status: 'active', paused_at: null, resumes_at: null, current_period_end: end },
          'resumed',
        );
      }
    }),
  );

  /** Angestrebter Preis, geprüft wie beim Kauf, und wann der Wechsel gilt. */
  async function findChange(
    tx: DbLike,
    row: Row & { stripe: string },
    { tier_id, price_id }: z.infer<typeof changeBody>,
  ) {
    requireActive(row);
    const current = row.prices_subscriptions_creator_id_price_idToprices;
    const back = price_id === row.price_id;
    if (back && !row.pending_price_id) throw conflict('no_change', 'Diese Stufe läuft schon');
    const tier = await tx.tiers.findFirst({
      where: { id: tier_id, creator_id: row.creator_id, ...(!back && { status: 'published' }) },
    });
    const price = await tx.prices.findFirst({
      where: { id: price_id, tier_id, currency: row.currency, ...(!back && { valid_until: null }) },
    });
    const on = await features(tx, row.creator_id);
    if (!tier || !price || !(back || on.has('memberships'))) {
      throw conflict('not_for_sale', 'Dieses Angebot gibt es gerade nicht zu kaufen');
    }
    // Teurer und länger gilt sofort. Alles andere wartet, damit nichts Bezahltes verfällt.
    const upgrade =
      !back &&
      (current.billing_interval === price.billing_interval
        ? monthly(price) > monthly(current)
        : price.billing_interval === 'year');
    const now = upgrade && !row.pending_price_id && !(await stripe().isDeferred(row.stripe));
    if (tier_id !== row.tier_id) await requireSeat(tx, tier_id);
    const creator = await tx.creators.findUniqueOrThrow({ where: { id: row.creator_id } });
    const stripeId = await stripePrice(tx, stripe(), price, `${tier.name}, ${creator.name}`);
    return { price, back, now, stripeId };
  }

  app.post(
    '/subscriptions/:subscriptionId/change-preview',
    { config, schema: { params, body: changeBody } },
    async (request) => {
      const row = await find(db, request.params.subscriptionId, requireAuth(request).userId);
      if (row.ended_at) throw conflict('membership_ended', 'Diese Mitgliedschaft ist beendet');
      const id = row.stripe_subscription_id!;
      const { price, now, stripeId } = await db.$transaction(
        (tx) => findChange(tx, { ...row, stripe: id }, request.body),
        CALL,
      );
      return {
        due_now: money(
          now ? await stripe().previewSwitch(id, stripeId, await losesDiscount(db, row.id, price)) : 0,
          row.currency,
        ),
        effective_at: now ? new Date() : row.current_period_end,
        new_amount: money(price.amount_minor, row.currency),
      };
    },
  );

  async function switchTo(
    tx: DbLike,
    row: Row & { stripe: string; end: Date },
    target: z.infer<typeof changeBody>,
  ) {
    const { price, back, now, stripeId } = await findChange(tx, row, target);
    const ends = await losesDiscount(tx, row.id, price);
    if (now) {
      try {
        await stripe().switchNow(row.stripe, stripeId, ends);
      } catch (err) {
        if (!(err instanceof SavedMethodFailed)) throw err;
        throw conflict('saved_method_failed', 'Die gespeicherte Zahlungsart geht nicht');
      }
      await switchPrice(tx, row.id, price.id);
      if (ends) await endDiscount(tx, row.id);
      return;
    }
    await stripe().switchLater(row.stripe, stripeId, row.end, ends);
    if (ends) await endDiscount(tx, row.id);
    await updateMembership(tx, row.id, {
      pending_tier_id: back ? null : price.tier_id,
      pending_price_id: back ? null : price.id,
    });
  }

  app.post(
    '/subscriptions/:subscriptionId/change',
    { config, schema: { params, headers, body: changeBody } },
    (request) => change(request, (tx, row) => switchTo(tx, row, request.body)),
  );

  /**
   * Passendes Angebot zum Grund (B-2). Ist es zu teuer, kommt zuerst der Rabatt, den der Creator dafür festgelegt hat,
   * dann eine tiefere Stufe, dann die jährliche Zahlung.
   */
  async function retention(db: DbLike, row: Row, reason: string) {
    if (row.status !== 'active' || row.cancel_at_period_end) return null;
    if (reason === 'temporary' || reason === 'not_using' || reason === 'not_enough_content') {
      return { kind: 'pause' as const };
    }
    if (reason !== 'too_expensive') return null;
    const current = row.prices_subscriptions_creator_id_price_idToprices;
    const creator = await db.creators.findUniqueOrThrow({ where: { id: row.creator_id } });
    if (creator.retention_percent_off && creator.retention_months && (await mayRetain(db, row, current))) {
      return {
        kind: 'discount' as const,
        percent_off: creator.retention_percent_off,
        duration_months: creator.retention_months,
      };
    }
    if (!(await features(db, row.creator_id)).has('memberships')) return null;
    const prices = await db.prices.findMany({
      where: {
        creator_id: row.creator_id,
        currency: row.currency,
        valid_until: null,
        tiers: { status: 'published' },
        // Was schon vorgemerkt ist, hilft nicht nochmals.
        ...(row.pending_price_id && { id: { not: row.pending_price_id } }),
      },
      orderBy: { amount_minor: 'desc' },
    });
    for (const price of prices) {
      const lower =
        price.tier_id !== row.tier_id &&
        price.billing_interval === current.billing_interval &&
        monthly(price) < monthly(current);
      if (lower && (await hasSeat(db, price.tier_id!))) return { kind: 'lower_tier' as const, price };
    }
    const annual = prices.find(
      (p) => p.tier_id === row.tier_id && yearly(p) && monthly(p) < monthly(current),
    );
    return annual && !yearly(current) ? { kind: 'annual' as const, price: annual } : null;
  }

  app.post(
    '/subscriptions/:subscriptionId/cancel-reason',
    {
      config,
      schema: {
        params,
        body: z.strictObject({
          reason: z.enum([
            'too_expensive',
            'not_enough_content',
            'not_using',
            'temporary',
            'technical',
            'other',
          ]),
          comment: z.string().trim().max(1000).optional(),
        }),
      },
    },
    async (request) => {
      const row = await find(db, request.params.subscriptionId, requireAuth(request).userId);
      if (row.ended_at) throw conflict('membership_ended', 'Diese Mitgliedschaft ist beendet');
      const { reason, comment } = request.body;
      const { creator_id, user_id } = row;
      const offer = await retention(db, row, reason);
      const price = offer && 'price' in offer ? offer.price : null;
      const discount = offer?.kind === 'discount' ? offer : null;
      const feedback = await db.$transaction(async (tx) => {
        const saved =
          discount &&
          (await tx.offers.create({
            data: {
              creator_id,
              user_id,
              kind: 'retention',
              percent_off: discount.percent_off,
              duration_months: discount.duration_months,
              expires_at: new Date(Date.now() + OFFER_MS),
            },
          }));
        return tx.cancellation_feedback.create({
          data: {
            creator_id,
            subscription_id: row.id,
            reason,
            comment: comment || null,
            offered: offer?.kind,
            offer_id: saved?.id,
          },
        });
      });
      return {
        feedback_id: feedback.id,
        kind: offer?.kind ?? null,
        offer_id: feedback.offer_id,
        tier_id: price?.tier_id ?? null,
        price_id: price?.id ?? null,
        percent_off: discount && discount.percent_off / 100,
        duration_months: offer?.kind === 'pause' ? 1 : (discount?.duration_months ?? null),
      };
    },
  );

  const feedbackOf = async (tx: DbLike, row: Row, id: string) => {
    const feedback = await tx.cancellation_feedback.findFirst({
      where: { id, subscription_id: row.id },
      include: { offers: true },
    });
    if (!feedback) throw notFound();
    return feedback;
  };

  const expired = () => conflict('offer_expired', 'Dieses Angebot gilt nicht mehr');

  /** Es gilt der Rabatt, den die Person gesehen hat. Abgezogen wird er ab der nächsten Abbuchung. */
  async function takeDiscount(tx: DbLike, row: Row & { stripe: string }, offer: offers) {
    const price = row.prices_subscriptions_creator_id_price_idToprices;
    const valid = offer.expires_at! > new Date() && !row.cancel_at_period_end && row.status === 'active';
    if (!valid || !(await mayRetain(tx, row, price))) throw expired();
    await stripe().applyCoupon(row.stripe, await stripeCoupon(tx, stripe(), offer));
    await tx.offers.update({
      where: { id: offer.id },
      data: { redeemed_subscription_id: row.id, redeemed_at: new Date() },
    });
  }
  async function takeOffer(
    tx: DbLike,
    row: Row & { stripe: string; end: Date },
    feedback: { reason: string; offered: string | null },
  ) {
    const offer = await retention(tx, row, feedback.reason);
    if (!offer || offer.kind !== feedback.offered || offer.kind === 'discount') throw expired();
    if (offer.kind === 'pause') await pause(tx, row, 1);
    else await switchTo(tx, row, { tier_id: offer.price.tier_id!, price_id: offer.price.id });
  }

  app.post(
    '/subscriptions/:subscriptionId/accept-offer',
    { config, schema: { params, headers, body: z.strictObject({ feedback_id: z.uuid() }) } },
    (request) =>
      change(request, async (tx, row) => {
        const feedback = await feedbackOf(tx, row, request.body.feedback_id);
        // Die Antwort ging verloren und der Browser fragt nochmals.
        if (feedback.accepted) return;
        if (feedback.offers) await takeDiscount(tx, row, feedback.offers);
        else await takeOffer(tx, row, feedback);
        await tx.cancellation_feedback.update({ where: { id: feedback.id }, data: { accepted: true } });
        await updateMembership(tx, row.id, {}, 'retention_accepted');
      }),
  );

  app.post(
    '/subscriptions/:subscriptionId/cancel',
    { config, schema: { params, headers, body: z.strictObject({ feedback_id: z.uuid().optional() }) } },
    (request) =>
      change(request, async (tx, row) => {
        if (request.body.feedback_id) await feedbackOf(tx, row, request.body.feedback_id);
        if (row.cancel_at_period_end) return;
        const now = new Date();
        if (row.status === 'past_due') {
          // Es gibt keine bezahlte Zeit mehr; weitere Versuche abzubuchen wären gegen den Willen des Fans.
          await stripe().end(row.stripe);
          const value = monthly(row.prices_subscriptions_creator_id_price_idToprices);
          await updateMembership(tx, row.id, { status: 'canceled', canceled_at: now, ended_at: now });
          await tx.subscription_events.create({
            data: {
              creator_id: row.creator_id,
              subscription_id: row.id,
              type: 'canceled',
              mrr_delta_minor: inTrial(row) ? 0 : -Math.round(value),
            },
          });
          return;
        }
        await stripe().setCancel(row.stripe, true);
        await updateMembership(
          tx,
          row.id,
          { cancel_at_period_end: true, canceled_at: now },
          'cancel_scheduled',
        );
      }),
  );

  app.post(
    '/subscriptions/:subscriptionId/retry-payment',
    { config: { ...config, perMinute: 5 }, schema: { params, headers } },
    async (request) => {
      const { userId } = requireAuth(request);
      const row = await find(db, request.params.subscriptionId, userId);
      if (row.status !== 'past_due') throw conflict('nothing_open', 'Es ist keine Zahlung offen');
      try {
        await stripe().retryInvoice(row.stripe_subscription_id!);
      } catch (err) {
        if (!(err instanceof SavedMethodFailed)) throw err;
        throw conflict('saved_method_failed', 'Die gespeicherte Zahlungsart geht nicht');
      }
      // Den neuen Stand bringt das Ereignis von Stripe, meist in wenigen Sekunden.
      return view(db, row.id, userId);
    },
  );
}
