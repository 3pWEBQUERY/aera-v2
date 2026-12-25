import { PAGE_LOCALES } from '@aera/core/translation';
import { coverCrop } from '@aera/core/page';
import type { Prisma } from '@aera/db';
import { z } from 'zod';
import { withAvatar } from '../lib/avatar';
import { birthDateLocked, checkBirthDate } from '../lib/birth-date';
import { page, pageArgs, pageQuery } from '../lib/pagination';
import { invalidField, notFound, Problem } from '../lib/problem';
import { userView } from '../lib/users';
import { requireAuth } from '../plugins/sessions';
import type { App } from '../plugins/validation';

function isTimeZone(value: string) {
  try {
    new Intl.DateTimeFormat('de', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

const updateBody = z.strictObject({
  display_name: z.string().trim().min(1).max(80).optional(),
  avatar_media_id: z.uuid().nullable().optional(),
  avatar_crop: coverCrop.optional(),
  birth_date: z.iso.date().optional(),
  locale: z.enum(PAGE_LOCALES).optional(),
  color_mode: z.enum(['light', 'dark', 'auto']).optional(),
  time_zone: z.string().max(64).refine(isTimeZone, 'Unbekannte Zeitzone').optional(),
  country: z
    .string()
    .regex(/^[A-Z]{2}$/)
    .optional(),
});

export async function meRoutes(app: App) {
  const { db, env } = app.ctx;

  app.get('/me', { config: { access: 'partial' } }, async (request) =>
    userView(db, env, requireAuth(request)),
  );

  app.patch('/me', { config: { access: 'user' }, schema: { body: updateBody } }, async (request) => {
    const auth = requireAuth(request);
    const { avatar_media_id, avatar_crop, birth_date, ...rest } = request.body;
    const data: Prisma.usersUncheckedUpdateInput = { ...rest, avatar_media_id };
    if (avatar_media_id) {
      const usable = await db.media_assets.count({
        where: {
          id: avatar_media_id,
          uploaded_by: auth.userId,
          purpose: 'avatar',
          status: 'ready',
          deleted_at: null,
        },
      });
      if (!usable) throw invalidField('avatar_media_id', 'not_found', 'Dieses Bild gibt es nicht');
    }
    if (birth_date) {
      const date = checkBirthDate(birth_date);
      if (await birthDateLocked(db, auth.userId))
        throw new Problem(409, 'birth_date_locked', 'Das Geburtsdatum lässt sich nicht mehr ändern');
      data.birth_date = date;
    }
    const update = { where: { id: auth.userId }, data };
    if (avatar_crop) {
      await withAvatar(app.ctx, request.body, { uploaded_by: auth.userId, purpose: 'avatar' }, (apply) =>
        db.$transaction(async (tx) => {
          await apply(tx);
          await tx.users.update(update);
        }),
      );
    } else await db.users.update(update);

    // Nur die gespeicherte Kontosprache an Stripe geben, keine temporäre Browserwahl.
    const { billing } = app.ctx;
    const { locale } = request.body;
    if (locale && billing) {
      const customers = await db.stripe_customers.findMany({
        where: { user_id: auth.userId },
        select: { stripe_customer_id: true },
      });
      await Promise.all(
        customers.map(async ({ stripe_customer_id }) => {
          try {
            await billing.setCustomerLocale(stripe_customer_id, locale);
          } catch {
            // Eine Störung bei Stripe darf das Speichern des Profils nicht verhindern.
            request.log.warn('Stripe konnte die Rechnungssprache nicht übernehmen');
          }
        }),
      );
    }
    return userView(db, env, auth);
  });

  app.get(
    '/me/sessions',
    { config: { access: 'user' }, schema: { querystring: pageQuery } },
    async (request) => {
      const auth = requireAuth(request);
      const { where, ...args } = pageArgs(request.query);
      const rows = await db.sessions.findMany({
        where: { ...where, user_id: auth.userId, revoked_at: null, expires_at: { gt: new Date() } },
        ...args,
      });
      return page(rows, request.query.limit, (s) => ({
        id: s.id,
        user_agent: s.user_agent,
        ip: s.ip,
        current: s.id === auth.sessionId,
        last_seen_at: s.last_seen_at,
        created_at: s.created_at,
      }));
    },
  );

  app.delete(
    '/me/sessions/:sessionId',
    { config: { access: 'user' }, schema: { params: z.object({ sessionId: z.uuid() }) } },
    async (request, reply) => {
      const { count } = await db.sessions.updateMany({
        where: { id: request.params.sessionId, user_id: requireAuth(request).userId, revoked_at: null },
        data: { revoked_at: new Date() },
      });
      if (!count) throw notFound();
      return reply.code(204).send();
    },
  );
}
