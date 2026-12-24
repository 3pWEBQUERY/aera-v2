import type { deletion_requests } from '@aera/db';
import { deletionBlocker, pageNeededUntil } from '@aera/db/deletion';
import { notFound, Problem } from '../lib/problem';
import { rateLimit } from '../lib/rate-limit';
import { requireAuth } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const DAY = 24 * 3600 * 1000;
/** Bedenkzeit bis zur Löschung. Der PRD verlangt sie innert 30 Tagen. */
export const DELETE_AFTER = 14 * DAY;

export const deletionView = ({ id, status, execute_at, by_staff }: deletion_requests) => ({
  id,
  status,
  execute_at,
  by_staff,
});

/** Löschung des Kontos (F-7). Der Datenexport dazu steht in exports.ts. */
export async function personalDataRoutes(app: App) {
  const { db, redis, sendDeletionEmail } = app.ctx;

  app.get('/me/deletion', { config: { access: 'user' } }, async (request) => {
    const { userId } = requireAuth(request);
    const [open, blocked_by] = await Promise.all([
      db.deletion_requests.findFirst({ where: { user_id: userId, status: 'scheduled' } }),
      deletionBlocker(db, userId),
    ]);
    return { request: open && deletionView(open), blocked_by };
  });

  app.post('/me/deletion', { config: { access: 'user' } }, async (request, reply) => {
    const { userId } = requireAuth(request);
    await rateLimit(redis, `deletion:${userId}`, 5, DAY / 1000);
    const row = await db.$transaction(async (tx) => {
      await tx.$queryRaw`select id from users where id = ${userId}::uuid for update`;
      if (await tx.deletion_requests.count({ where: { user_id: userId, status: 'scheduled' } }))
        throw new Problem(409, 'deletion_scheduled', 'Die Löschung ist schon beantragt');
      const blocker = await deletionBlocker(tx, userId);
      if (blocker === 'membership')
        throw new Problem(409, 'membership_active', 'Kündige zuerst deine Mitgliedschaften');
      if (blocker === 'plan') throw new Problem(409, 'plan_active', 'Kündige zuerst deinen Tarif');
      // Mitglieder der eigenen Seite behalten ihre bezahlte Zeit; ihre Kündigung übernimmt der Worker.
      const until = await pageNeededUntil(tx, userId);
      const execute_at = new Date(Math.max(Date.now() + DELETE_AFTER, (until?.getTime() ?? 0) + DAY));
      return tx.deletion_requests.create({
        data: { user_id: userId, execute_at },
      });
    });
    await sendDeletionEmail({ id: row.id }).catch((err) =>
      request.log.error({ err, deletion: row.id }, 'Bestätigung der Löschung liess sich nicht verschicken'),
    );
    return reply.code(201).send(deletionView(row));
  });

  app.delete('/me/deletion', { config: { access: 'user' } }, async (request, reply) => {
    const open = { user_id: requireAuth(request).userId, status: 'scheduled' };
    const { count } = await db.deletion_requests.updateMany({
      where: { ...open, by_staff: false },
      data: { status: 'canceled' },
    });
    if (!count) {
      if (await db.deletion_requests.count({ where: open }))
        throw new Problem(409, 'deletion_by_staff', 'Diese Löschung hat das Team der Plattform veranlasst');
      throw notFound();
    }
    return reply.code(204).send();
  });
}
