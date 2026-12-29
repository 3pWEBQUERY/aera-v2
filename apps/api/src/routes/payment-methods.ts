import { adoptMethod } from '@aera/db/memberships';
import { z } from 'zod';
import { SavedMethodFailed, type Billing } from '../lib/billing';
import { methodView } from '../lib/fan-views';
import { pageQuery } from '../lib/pagination';
import { customerFor, registerWallets, sameMethod, savedMethods } from '../lib/payment-methods';
import { invalidField, notFound, Problem } from '../lib/problem';
import { requireAuth } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const params = z.object({ paymentMethodId: z.uuid() });
const headers = z.object({ 'idempotency-key': z.string().min(16).max(128) });
/** TWINT gibt es nur in Franken, Lastschrift nur in Euro. */
const ONLY = { twint: 'CHF', sepa_debit: 'EUR' } as const;
/** Zeit für die Anfragen an Stripe, während die Mitgliedschaften gesperrt sind. */
const CALL = { timeout: 40_000 };

/**
 * Gespeicherte Zahlungsarten (F-3, B-1). Eingegeben werden sie im Browser direkt bei Stripe; eine neue legt erst das
 * Ereignis von Stripe im Worker an. Auch Gäste dürfen das, denn auch ihre Mitgliedschaft wird abgebucht.
 */
export async function paymentMethodRoutes(app: App) {
  const { db, redis, env, billing } = app.ctx;
  const stripe = (): Billing => {
    if (!billing) throw new Problem(409, 'payments_unavailable', 'Zahlungen sind noch nicht eingerichtet');
    return billing;
  };
  const config = { access: 'user', guests: true } as const;
  const find = async (id: string, user_id: string) => {
    const row = await db.payment_methods.findFirst({ where: { id, user_id, revoked_at: null } });
    if (!row) throw notFound();
    return row;
  };

  app.get('/me/payment-methods', { config, schema: { querystring: pageQuery } }, async (request) => ({
    items: (await savedMethods(db, requireAuth(request).userId)).map(methodView),
    next_cursor: null,
  }));

  app.post(
    '/me/payment-methods',
    {
      config: { ...config, perMinute: 10 },
      schema: {
        headers,
        body: z.strictObject({
          currency: z.enum(['CHF', 'EUR', 'USD']),
          type: z.enum(['card', 'twint', 'sepa_debit']),
          desktop: z.union([z.literal(true), z.literal('windows')]).optional(),
        }),
      },
    },
    async (request, reply) => {
      const { currency, type } = request.body;
      if (type !== 'card' && ONLY[type] !== currency) {
        throw invalidField('type', 'unsupported', 'Diese Zahlungsart passt nicht zur Währung');
      }
      const user = await db.users.findUniqueOrThrow({ where: { id: requireAuth(request).userId } });
      const customer = await customerFor(db, stripe(), user, currency);
      registerWallets(redis, stripe(), app.log, env.WEB_ORIGIN);
      if (request.body.desktop) {
        const checkout_url = await stripe().hostedSetup({
          client: request.body.desktop,
          userId: user.id,
          customer,
          currency,
          type,
          key: request.headers['idempotency-key'],
        });
        return reply.code(201).send({ checkout_url, currency });
      }
      const client_secret = await stripe().startSetup({
        userId: user.id,
        customer,
        currency,
        type,
        key: request.headers['idempotency-key'],
      });
      return reply.code(201).send({ client_secret, currency });
    },
  );

  app.patch(
    '/me/payment-methods/:paymentMethodId',
    {
      config: { ...config, perMinute: 10 },
      schema: { params, headers, body: z.strictObject({ is_default: z.literal(true) }) },
    },
    async (request) => {
      const { id } = await find(request.params.paymentMethodId, requireAuth(request).userId);
      const { method, memberships } = await db.$transaction(async (tx) => {
        const adopted = await adoptMethod(tx, id);
        for (const { stripeId } of adopted.memberships) {
          await stripe().useMethod(stripeId, adopted.method.stripe_payment_method_id);
        }
        return adopted;
      }, CALL);
      // Den neuen Stand der Mitgliedschaft bringt das Ereignis von Stripe.
      let failed = false;
      for (const { stripeId, open } of memberships) {
        if (!open) continue;
        try {
          await stripe().retryInvoice(stripeId);
        } catch (err) {
          if (!(err instanceof SavedMethodFailed)) throw err;
          failed = true;
        }
      }
      if (failed) throw new Problem(409, 'saved_method_failed', 'Die offene Abbuchung ist gescheitert');
      return methodView(method);
    },
  );

  app.delete(
    '/me/payment-methods/:paymentMethodId',
    { config, schema: { params } },
    async (request, reply) => {
      const { userId: user_id } = requireAuth(request);
      const chosen = await find(request.params.paymentMethodId, user_id);
      const rows = await db.$transaction(async (tx) => {
        await tx.$queryRaw`select id from users where id = ${user_id}::uuid for update`;
        const all = await tx.payment_methods.findMany({ where: { user_id, revoked_at: null } });
        const same = all.filter((row) => sameMethod(row, chosen));
        const ids = { in: same.map((row) => row.id) };
        const used = await tx.subscriptions.count({
          where: { payment_method_id: ids, status: { in: ['active', 'past_due', 'paused'] } },
        });
        const plan = await tx.creator_plans.count({ where: { payment_method_id: ids, ended_at: null } });
        if (plan) throw new Problem(409, 'payment_method_plan', 'Der Pro-Tarif braucht sie noch');
        if (used) throw new Problem(409, 'payment_method_in_use', 'Eine Mitgliedschaft braucht sie noch');
        await tx.payment_methods.updateMany({
          where: { id: ids },
          data: { revoked_at: new Date(), is_default: false },
        });
        for (const row of same) await stripe().removeMethod(row.stripe_payment_method_id);
        return same;
      }, CALL);
      request.log.info({ count: rows.length }, 'Zahlungsart entfernt');
      return reply.code(204).send();
    },
  );
}
