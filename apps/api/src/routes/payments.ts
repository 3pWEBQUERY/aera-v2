import { RefundError, requestRefund } from '@aera/db/refunds';
import { z } from 'zod';
import { invalidField, notFound, Problem } from '../lib/problem';
import { stableId } from '../lib/secrets';
import { requireCreator } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const refundBody = z.strictObject({
  amount_minor: z.int().min(1).optional(),
  reason: z.enum(['requested', 'moderation', 'duplicate', 'fraud', 'withdrawal']),
});

export async function paymentRoutes(app: App) {
  const { db, env } = app.ctx;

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
