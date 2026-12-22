import { addDays, fromLocal } from '@aera/core/time';
import { z } from 'zod';
import { page, pageArgs, pageQuery } from '../lib/pagination';
import { paymentInclude, paymentView } from '../lib/payments';
import { requireCreator } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const query = pageQuery.extend({
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  kind: z.enum(['subscription', 'post', 'product', 'tip', 'paid_message', 'message_unlock']).optional(),
});

/** Zahlungen an den Creator mit allen Abzügen (ST-5). Die Tage gelten in der Zeitzone des Kontos. */
export async function paymentRoutes(app: App) {
  const { db } = app.ctx;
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
}
