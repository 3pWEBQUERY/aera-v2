import { addDays, fromLocal } from '@aera/core/time';
import { RefundError, requestRefund } from '@aera/db/refunds';
import { z } from 'zod';
import { page, pageArgs, pageQuery } from '../lib/pagination';
import { paymentInclude, paymentView } from '../lib/payments';
import { invalidField, notFound, Problem } from '../lib/problem';
import { stableId } from '../lib/secrets';
import { requireCreator } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const query = pageQuery.extend({
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  kind: z.enum(['subscription', 'post', 'product', 'tip', 'paid_message', 'message_unlock']).optional(),
});
const refundBody = z.strictObject({
  amount_minor: z.int().min(1).optional(),
  reason: z.enum(['requested', 'moderation', 'duplicate', 'fraud', 'withdrawal']),
});

/** Zahlungen an den Creator mit allen Abzügen (ST-5). Die Tage gelten in der Zeitzone des Kontos. */
export async function paymentRoutes(app: App) {
  const { db, env } = app.ctx;

  app.get(
    '/payments',
    { config: { access: 'second_factor' }, schema: { querystring: query } },
    async (request) => {
      const { creatorId: creator_id, userId } = requireCreator(request);
      const { from, to, kind } = request.query;
      const { time_zone } = await db.users.findUniqueOrThrow({
        where: { id: userId },
        select: { time_zone: true },
      });
      const { where, ...args } = pageArgs(request.query);
      const rows = await db.payments.findMany({
        where: {
          ...where,
          creator_id,
          ...((from || to) && {
            paid_at: {
              gte: from && fromLocal(from, '00:00', time_zone),
              lt: to && fromLocal(addDays(to, 1), '00:00', time_zone),
            },
          }),
          ...(kind === 'subscription'
            ? { subscription_id: { not: null } }
            : kind && { orders: { order_items: { some: { kind } } } }),
        },
        include: paymentInclude,
        ...args,
      });
      return page(rows, request.query.limit, paymentView);
    },
  );

  app.post(
    '/payments/:paymentId/refund',
    {
      config: { access: 'second_factor' },
      schema: {
        params: z.object({ paymentId: z.uuid() }),
        headers: z.object({ 'idempotency-key': z.string().min(16).max(128) }),
        body: refundBody,
      },
    },
    async (request, reply) => {
      const { creatorId, userId } = requireCreator(request);
      const { paymentId } = request.params;
      const { amount_minor: amount, reason } = request.body;
      const payment = await db.payments.findFirst({ where: { id: paymentId, creator_id: creatorId } });
      if (!payment) throw notFound();
      try {
        // Auslösen und buchen erledigt der Worker; hier steht nur der Auftrag.
        const refund = await db.$transaction((tx) =>
          requestRefund(tx, {
            id: stableId(env, 'refund', paymentId, request.headers['idempotency-key']),
            paymentId,
            reason,
            amount,
            initiatedBy: userId,
          }),
        );
        return await reply.code(201).send({
          id: refund.id,
          payment_id: paymentId,
          amount: { amount_minor: Number(refund.amount_minor), currency: payment.currency },
          reason: refund.reason,
          status: refund.status,
          created_at: refund.created_at,
        });
      } catch (err) {
        if (!(err instanceof RefundError)) throw err;
        if (err.code === 'too_much') {
          throw invalidField('amount_minor', 'too_much', 'Mehr als der noch nicht erstattete Betrag');
        }
        throw new Problem(409, err.code, 'Diese Zahlung lässt sich nicht erstatten');
      }
    },
  );
}
