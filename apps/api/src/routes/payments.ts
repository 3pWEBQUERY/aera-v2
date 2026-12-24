import { addDays, fromLocal } from '@aera/core/time';
import { z } from 'zod';
import { audit } from '../lib/audit';
import { page, pageArgs, pageQuery } from '../lib/pagination';
import { paymentInclude, paymentView, refundBody, refundPayment, refundView } from '../lib/payments';
import { notFound } from '../lib/problem';
import { requireCreator } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const query = pageQuery.extend({
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  kind: z
    .enum([
      'subscription',
      'post',
      'product',
      'tip',
      'paid_message',
      'message_unlock',
      'request',
      'booking',
      'group_session',
      'question',
      'gift',
      'course',
      'bundle',
      'pass',
    ])
    .optional(),
});

/** Zahlungen an den Creator mit allen Abzügen (ST-5). Die Tage gelten in der Zeitzone des Kontos. */
export async function paymentRoutes(app: App) {
  const { db, env } = app.ctx;

  app.get(
    '/payments',
    { config: { access: 'second_factor', team: ['finance'] }, schema: { querystring: query } },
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
      config: { access: 'second_factor', team: ['finance'] },
      schema: {
        params: z.object({ paymentId: z.uuid() }),
        headers: z.object({ 'idempotency-key': z.string().min(16).max(128) }),
        body: refundBody,
      },
    },
    async (request, reply) => {
      const { creatorId, userId } = requireCreator(request);
      const { paymentId } = request.params;
      const payment = await db.payments.findFirst({ where: { id: paymentId, creator_id: creatorId } });
      if (!payment) throw notFound();
      const { refund } = await db.$transaction(async (tx) => {
        const result = await refundPayment(tx, env, {
          payment,
          input: request.body,
          key: request.headers['idempotency-key'],
          userId,
        });
        // Bei Geld soll der Inhaber nachsehen können, wer aus dem Team es war.
        if (result.created && request.auth?.team)
          await audit(tx, request, {
            action: 'team.refund',
            actor_kind: 'creator',
            target_type: 'payment',
            target_id: paymentId,
            creator_id: creatorId,
          });
        return result;
      });
      return reply.code(201).send(refundView(refund, payment.currency));
    },
  );
}
