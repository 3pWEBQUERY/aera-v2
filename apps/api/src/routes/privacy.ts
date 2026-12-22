import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { cookieBase } from '../plugins/sessions';
import type { App } from '../plugins/validation';

/** Kennung für eine Entscheidung vor der Anmeldung. Das Onboarding ordnet sie dem Konto zu. */
export const VISITOR_COOKIE = 'visitor';

export async function privacyRoutes(app: App) {
  const { db } = app.ctx;

  app.put(
    '/privacy-consent',
    {
      config: { perMinute: 20 },
      schema: {
        body: z.strictObject({ analytics: z.boolean(), policy_version: z.string().trim().min(1).max(40) }),
      },
    },
    async (request, reply) => {
      const { auth, body } = request;
      if (auth) {
        await db.privacy_consents.create({ data: { ...body, user_id: auth.userId } });
        // Mit dem Widerruf verschwindet auch, was bisher gemessen wurde.
        if (!body.analytics && auth.creatorId) {
          await db.onboarding_events.deleteMany({ where: { creator_id: auth.creatorId } });
        }
      } else {
        const known = z.uuid().safeParse(request.cookies[VISITOR_COOKIE]);
        const anonymous_id = known.success ? known.data : randomUUID();
        await db.privacy_consents.create({ data: { ...body, anonymous_id } });
        reply.setCookie(VISITOR_COOKIE, anonymous_id, {
          ...cookieBase(request),
          httpOnly: true,
          maxAge: 24 * 3600,
        });
      }
      return reply.code(204).send();
    },
  );
}
