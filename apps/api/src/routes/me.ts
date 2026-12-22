import type { Prisma } from '@aera/db';
import { z } from 'zod';
import { page, pageArgs, pageQuery } from '../lib/pagination';
import { invalidField, notFound, Problem } from '../lib/problem';
import { userView } from '../lib/users';
import { requireAuth } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const MIN_AGE = 16;

function isTimeZone(value: string) {
  try {
    new Intl.DateTimeFormat('de', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

/** Ist die Person heute mindestens so alt? Gerechnet in UTC. */
export function isAtLeast(age: number, birthDate: string, now = new Date()) {
  const limit = new Date(Date.UTC(now.getUTCFullYear() - age, now.getUTCMonth(), now.getUTCDate()));
  return new Date(birthDate) <= limit;
}

const updateBody = z.strictObject({
  display_name: z.string().trim().min(1).max(80).optional(),
  avatar_media_id: z.uuid().nullable().optional(),
  birth_date: z.iso.date().optional(),
  locale: z.enum(['de', 'en']).optional(),
  time_zone: z.string().max(64).refine(isTimeZone, 'Unbekannte Zeitzone').optional(),
  country: z
    .string()
    .regex(/^[A-Z]{2}$/)
    .optional(),
});

export async function meRoutes(app: App) {
  const { db } = app.ctx;

  app.get('/me', { config: { access: 'partial' } }, async (request) => userView(db, requireAuth(request)));

  app.patch('/me', { config: { access: 'user' }, schema: { body: updateBody } }, async (request) => {
    const auth = requireAuth(request);
    const { avatar_media_id, birth_date, ...rest } = request.body;
    const data: Prisma.usersUpdateInput = rest;
    if (avatar_media_id) throw invalidField('avatar_media_id', 'not_found', 'Dieses Bild gibt es nicht');
    if (birth_date) {
      if (birth_date < '1900-01-01') throw invalidField('birth_date', 'invalid', 'Datum ist ungültig');
      if (!isAtLeast(MIN_AGE, birth_date)) {
        throw invalidField('birth_date', 'too_young', `Das Mindestalter ist ${MIN_AGE} Jahre`);
      }
      // Am Geburtsdatum hängen die Regeln für Minderjährige (ON-9), darum ist es nach dem Onboarding fest.
      const locked = await db.creators.count({
        where: { owner_user_id: auth.userId, onboarding_completed_at: { not: null } },
      });
      if (locked)
        throw new Problem(409, 'birth_date_locked', 'Das Geburtsdatum lässt sich nicht mehr ändern');
      data.birth_date = new Date(birth_date);
    }
    await db.users.update({ where: { id: auth.userId }, data });
    return userView(db, auth);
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
