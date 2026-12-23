import { hashToken } from '@aera/core/tokens';
import type { guardian_consents } from '@aera/db';
import { z } from 'zod';
import { isMinor } from '../lib/birth-date';
import { invalidField, notFound, Problem } from '../lib/problem';
import { rateLimit } from '../lib/rate-limit';
import { normalizeEmail } from '../lib/users';
import { requireCreator } from '../plugins/sessions';
import type { App } from '../plugins/validation';

/** Stand der Bedingungen, denen die gesetzliche Vertretung zustimmt. Bei jeder Änderung des Textes anpassen. */
const TERMS_VERSION = 'entwurf-1';

const token = z.string().min(1).max(200);

const view = (consent: guardian_consents) => ({
  id: consent.id,
  guardian_name: consent.guardian_name,
  guardian_email: consent.guardian_email,
  status: consent.status,
  decided_at: consent.status === 'requested' ? null : consent.decided_at,
});

export async function guardianRoutes(app: App) {
  const { db, redis, env, identity, sendGuardianEmail } = app.ctx;

  const latest = (creator_id: string) =>
    db.guardian_consents.findFirst({ where: { creator_id }, orderBy: { created_at: 'desc' } });

  /** Anfrage zum Link aus der E-Mail. Der Link gilt, bis entschieden ist, damit ein Abbruch nichts blockiert. */
  async function findRequest(value: string) {
    const link = await db.login_tokens.findFirst({
      where: {
        token_hash: hashToken(value),
        purpose: 'guardian_consent',
        used_at: null,
        expires_at: { gt: new Date() },
      },
      include: { guardian_consents: { include: { creators: true } } },
    });
    if (!link?.guardian_consents) {
      throw new Problem(422, 'link_invalid', 'Der Link ist abgelaufen oder wurde schon benutzt');
    }
    return link.guardian_consents;
  }

  app.post(
    '/creators/me/guardian-consent',
    {
      config: { access: 'user' },
      schema: {
        body: z.strictObject({
          guardian_name: z.string().trim().min(1).max(80),
          guardian_email: z.string().trim().max(254).pipe(z.email()),
        }),
      },
    },
    async (request, reply) => {
      const auth = requireCreator(request);
      const guardian_name = request.body.guardian_name;
      const guardian_email = normalizeEmail(request.body.guardian_email);
      const user = await db.users.findUniqueOrThrow({ where: { id: auth.userId } });
      if (!isMinor(user.birth_date)) {
        throw new Problem(409, 'guardian_not_required', 'Ab 18 Jahren braucht es keine Einwilligung');
      }
      if (guardian_email === user.email) {
        throw invalidField('guardian_email', 'own_email', 'Das ist die eigene Adresse');
      }
      await rateLimit(redis, `guardian:${auth.userId}`, 10, 24 * 3600);
      await rateLimit(redis, `guardian-to:${guardian_email}`, 5, 24 * 3600);

      const consent = await db.$transaction(async (tx) => {
        await tx.$queryRaw`select id from creators where id = ${auth.creatorId}::uuid for update`;
        const open = await tx.guardian_consents.findFirst({
          where: { creator_id: auth.creatorId, status: { in: ['requested', 'granted'] } },
        });
        if (open?.status === 'granted') {
          throw new Problem(409, 'guardian_already_granted', 'Die Einwilligung liegt schon vor');
        }
        if (open?.guardian_email === guardian_email) {
          return tx.guardian_consents.update({ where: { id: open.id }, data: { guardian_name } });
        }
        if (open) {
          await tx.guardian_consents.update({ where: { id: open.id }, data: { status: 'revoked' } });
          await tx.login_tokens.deleteMany({ where: { guardian_consent_id: open.id } });
        }
        return tx.guardian_consents.create({
          data: { creator_id: auth.creatorId, guardian_name, guardian_email },
        });
      });
      await sendGuardianEmail({ id: consent.id });
      return reply.code(201).send(view(consent));
    },
  );

  app.get('/creators/me/guardian-consent', { config: { access: 'user' } }, async (request) => {
    const consent = await latest(requireCreator(request).creatorId);
    if (!consent) throw notFound();
    return view(consent);
  });

  app.post(
    '/guardian-consents/view',
    { config: { perMinute: 20 }, schema: { body: z.strictObject({ token }) } },
    async (request) => {
      const { creators, status } = await findRequest(request.body.token);
      return {
        creator_name: creators.name,
        handle: creators.handle,
        terms_url: `${env.WEB_ORIGIN}/nutzungsbedingungen`,
        status,
      };
    },
  );

  app.post(
    '/guardian-consents/decide',
    {
      config: { perMinute: 10 },
      schema: { body: z.strictObject({ token, decision: z.enum(['grant', 'decline']) }) },
    },
    async (request) => {
      const consent = await findRequest(request.body.token);
      const open = { id: consent.id, status: 'requested' };
      const alreadyDecided = () => new Problem(409, 'already_decided', 'Darüber ist schon entschieden');

      if (request.body.decision === 'decline') {
        const { count } = await db.guardian_consents.updateMany({
          where: open,
          data: { status: 'declined', decided_at: new Date() },
        });
        if (!count) throw alreadyDecided();
        await db.login_tokens.updateMany({
          where: { guardian_consent_id: consent.id },
          data: { used_at: new Date() },
        });
        return { status: 'declined', identity_check_url: null };
      }

      if (consent.status !== 'requested') throw alreadyDecided();
      const unavailable = () =>
        new Problem(409, 'identity_check_unavailable', 'Die Ausweisprüfung ist gerade nicht möglich');
      if (!identity) throw unavailable();
      const check = await identity
        .start({
          consentId: consent.id,
          reference: consent.identity_reference,
          returnUrl: `${env.WEB_ORIGIN}/einwilligung/ausweis`,
        })
        .catch((err: unknown) => {
          request.log.error({ err }, 'Ausweisprüfung lässt sich nicht beginnen');
          throw unavailable();
        });
      // Erteilt ist die Einwilligung erst, wenn der Ausweis geprüft ist. Das meldet Stripe dem Worker.
      const { count } = await db.guardian_consents.updateMany({
        where: open,
        data: {
          identity_reference: check.reference,
          terms_version: TERMS_VERSION,
          decided_at: new Date(),
        },
      });
      if (!count) throw alreadyDecided();
      return { status: 'identity_check_required', identity_check_url: check.url };
    },
  );
}
