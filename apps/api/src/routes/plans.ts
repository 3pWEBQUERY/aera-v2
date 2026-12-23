import { FEE_KINDS, PLANS } from '@aera/core/flags';
import { currentPlan, graceEnd } from '@aera/db/plans';
import type { Currency } from '@aera/db/purchases';
import type { creators, DbLike } from '@aera/db';
import { z } from 'zod';
import type { Billing } from '../lib/billing';
import { methodsFor } from '../lib/checkout';
import { editing } from '../lib/creators';
import { methodView, money } from '../lib/fan-views';
import { guardianStatus } from '../lib/onboarding';
import { customerFor, registerWallets } from '../lib/payment-methods';
import { requireFlag } from '../lib/platform';
import { Problem } from '../lib/problem';
import { requireCreator } from '../plugins/sessions';
import type { App } from '../plugins/validation';

/** Zeit für die Anfragen an Stripe, während der Creator gesperrt ist. */
const CALL = { timeout: 40_000 };
const conflict = (code: string, message: string) => new Problem(409, code, message);

/** Tarife und der eigene Pro-Tarif (S-7). Bezahlt wird Pro der Plattform, mit denselben Zahlungsarten wie sonst. */
export async function planRoutes(app: App) {
  const { db, redis, env, billing } = app.ctx;
  const stripe = (): Billing => {
    if (!billing) throw conflict('payments_unavailable', 'Zahlungen sind noch nicht eingerichtet');
    return billing;
  };

  app.get('/plans', async () => {
    const now = new Date();
    const [plans, rules] = await Promise.all([
      db.plans.findMany(),
      db.fee_rules.findMany({
        where: {
          creator_id: null,
          valid_from: { lte: now },
          OR: [{ valid_until: null }, { valid_until: { gt: now } }],
        },
      }),
    ]);
    return {
      items: PLANS.map((code) => {
        const plan = plans.find((row) => row.code === code)!;
        return {
          code,
          monthly_price: money(plan.monthly_price_minor, plan.currency),
          fees: FEE_KINDS.flatMap((item_kind) => {
            const rule = rules.find((row) => row.plan_code === code && row.item_kind === item_kind);
            return rule ? { item_kind, fee_bps: rule.fee_bps } : [];
          }),
          can_hide_badge: plan.can_hide_badge,
          team_roles: plan.team_roles,
          public_api: plan.public_api,
          video_storage_minutes: plan.video_storage_minutes,
          free_video_minutes_per_month: plan.free_video_minutes_per_month,
        };
      }),
      next_cursor: null,
    };
  });

  app.get(
    '/creators/me/plan',
    {
      config: { access: 'user' },
      schema: { querystring: z.object({ returned: z.literal('true').optional() }) },
    },
    async (request) => {
      const { creatorId: creator_id } = requireCreator(request);
      const { plan_checkout_session_id: session } = await db.creators.findUniqueOrThrow({
        where: { id: creator_id },
      });
      const row = await db.creator_plans.findFirst({
        where: { creator_id, ended_at: null },
        include: { payment_methods: true },
      });
      return {
        plan: row?.plan_code ?? 'standard',
        payment_failed: row?.status === 'past_due',
        cancel_at_period_end: row?.cancel_at_period_end ?? false,
        current_period_end: row?.current_period_end ?? null,
        grace_ends_at: row && graceEnd(row),
        payment_method: row?.payment_methods ? methodView(row.payment_methods) : null,
        // Zurück aus TWINT oder der Bank und bei Stripe noch offen: Die Zahlung wurde abgebrochen.
        payment_open: Boolean(request.query.returned && session && (await stripe().clientSecret(session))),
      };
    },
  );

  app.get(
    '/creators/me/plan/invoices',
    { config: { access: 'second_factor', perMinute: 30 } },
    async (request) => {
      const { creatorId: creator_id } = requireCreator(request);
      const rows = await db.creator_plans.findMany({
        where: { creator_id, stripe_subscription_id: { not: null } },
        orderBy: { started_at: 'desc' },
        take: 10,
      });
      const lists = rows.length
        ? await Promise.all(rows.map((row) => stripe().invoices(row.stripe_subscription_id!)))
        : [];
      return {
        items: lists.flat().map(({ id, paidAt, amount, currency, url }) => ({
          id,
          paid_at: paidAt,
          total: money(amount, currency),
          url,
        })),
        next_cursor: null,
      };
    },
  );

  /** Beginnt die Zahlung für Pro oder setzt eine begonnene fort. Den Tarif schaltet erst das Ereignis von Stripe frei. */
  async function startPro(tx: DbLike, creator: creators, key: string) {
    await requireFlag(tx, 'checkout');
    if (creator.status === 'suspended')
      throw new Problem(403, 'creator_suspended', 'Diese Seite ist gesperrt');
    const owner = await tx.users.findUniqueOrThrow({ where: { id: creator.owner_user_id } });
    const guardian = await guardianStatus(tx, creator.id, owner.birth_date);
    if (guardian !== 'not_required' && guardian !== 'granted')
      throw conflict('guardian_consent_required', 'Zuerst braucht es die Einwilligung der Vertretung');

    const open = creator.plan_checkout_session_id;
    if (open) {
      const secret = await stripe().clientSecret(open);
      if (secret) return secret;
      // Bezahlt, aber das Ereignis ist noch unterwegs: Ein zweiter Anlauf würde nochmals belasten.
      if (!(await stripe().closeCheckout(open)))
        throw conflict('checkout_in_progress', 'Für den Pro-Tarif läuft schon eine Zahlung');
    }
    const plan = await tx.plans.findUniqueOrThrow({ where: { code: 'pro' } });
    const currency = plan.currency as Currency;
    const amount = Number(plan.monthly_price_minor);
    const label = 'Aera Pro';
    let price = plan.stripe_price_id;
    if (!price) {
      price = await stripe().createPrice({
        priceId: `plan_pro_${currency}_${amount}`,
        label,
        amount,
        currency,
        interval: 'month',
      });
      await tx.plans.update({ where: { code: 'pro' }, data: { stripe_price_id: price } });
    }
    registerWallets(redis, stripe(), app.log, env.WEB_ORIGIN);
    const session = await stripe().startCheckout({
      kind: 'recurring',
      reference: { plan_creator_id: creator.id },
      key,
      customer: await customerFor(tx, stripe(), owner, currency),
      currency,
      methods: methodsFor(currency, amount, true),
      returnUrl: `${env.WEB_ORIGIN}/studio/tarif?zahlung=zurueck`,
      stripePrice: price,
    });
    await tx.creators.update({
      where: { id: creator.id },
      data: { plan_checkout_session_id: session.id },
    });
    return session.clientSecret;
  }

  app.post(
    '/creators/me/plan',
    {
      config: { access: 'second_factor', perMinute: 20 },
      schema: {
        headers: z.object({ 'idempotency-key': z.string().min(16).max(128) }),
        body: z.strictObject({ plan: z.enum(PLANS) }),
      },
    },
    (request) =>
      editing(
        request,
        async (tx, creator) => {
          const { plan } = request.body;
          const now = new Date();
          const row = await currentPlan(tx, creator.id);
          const id = row?.stripe_subscription_id;
          if (plan === 'pro') {
            if (!id) {
              const client_secret = await startPro(tx, creator, request.headers['idempotency-key']);
              return { plan: 'standard', client_secret, effective_at: now };
            }
            if (row.cancel_at_period_end) {
              await stripe().setCancel(id, false);
              await tx.creator_plans.update({ where: { id: row.id }, data: { cancel_at_period_end: false } });
            }
            return { plan, client_secret: null, effective_at: now };
          }
          if (!id) {
            const open = creator.plan_checkout_session_id;
            if (open && !(await stripe().closeCheckout(open)))
              throw conflict('checkout_in_progress', 'Für den Pro-Tarif läuft schon eine Zahlung');
            return { plan, client_secret: null, effective_at: now };
          }
          if (row.status === 'past_due') {
            // Es gibt keine bezahlte Zeit mehr; weitere Versuche abzubuchen wären gegen den Willen des Creators.
            await stripe().end(id);
            await tx.creator_plans.update({
              where: { id: row.id },
              data: { status: 'canceled', ended_at: now },
            });
            return { plan, client_secret: null, effective_at: now };
          }
          if (!row.cancel_at_period_end) {
            await stripe().setCancel(id, true);
            await tx.creator_plans.update({ where: { id: row.id }, data: { cancel_at_period_end: true } });
          }
          return { plan, client_secret: null, effective_at: row.current_period_end ?? now };
        },
        CALL,
      ),
  );
}
