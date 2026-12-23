import type { deletion_requests } from '@aera/db';
import { hasMemberships, pageNeededUntil } from '@aera/db/deletion';
import { notFound, Problem } from '../lib/problem';
import { rateLimit } from '../lib/rate-limit';
import { requireAuth } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const DAY = 24 * 3600 * 1000;
/** Bedenkzeit bis zur Löschung. Der PRD verlangt sie innert 30 Tagen. */
const DELETE_AFTER = 14 * DAY;

const deletionView = ({ id, status, execute_at }: deletion_requests) => ({ id, status, execute_at });

/** Löschung des Kontos (F-7). Der Datenexport dazu steht in exports.ts. */
export async function personalDataRoutes(app: App) {
  const { db, redis, sendDeletionEmail } = app.ctx;

  app.get('/me/deletion', { config: { access: 'user' } }, async (request) => {
    const { userId } = requireAuth(request);
    const [open, member] = await Promise.all([
      db.deletion_requests.findFirst({ where: { user_id: userId, status: 'scheduled' } }),
      hasMemberships(db, userId),
    ]);
    return { request: open && deletionView(open), blocked_by: member ? 'membership' : null };
  });

  app.post('/me/deletion', { config: { access: 'user' } }, async (request, reply) => {
    const { userId } = requireAuth(request);
    await rateLimit(redis, `deletion:${userId}`, 5, DAY / 1000);
    const row = await db.$transaction(async (tx) => {
      await tx.$queryRaw`select id from users where id = ${userId}::uuid for update`;
      if (await tx.deletion_requests.count({ where: { user_id: userId, status: 'scheduled' } }))
        throw new Problem(409, 'deletion_scheduled', 'Die Löschung ist schon beantragt');
      if (await hasMemberships(tx, userId))
        throw new Problem(409, 'membership_active', 'Kündige zuerst deine Mitgliedschaften');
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
    const { count } = await db.deletion_requests.updateMany({
      where: { user_id: requireAuth(request).userId, status: 'scheduled' },
      data: { status: 'canceled' },
    });
    if (!count) throw notFound();
    return reply.code(204).send();
  });
}
