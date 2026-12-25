import { REASON_MAX } from '@aera/core/moderation';
import { handleOf } from '@aera/core/page';
import type { DbLike, support_access_sessions } from '@aera/db';
import { z } from 'zod';
import { audit } from '../lib/audit';
import { invalidField, notFound } from '../lib/problem';
import { normalizeEmail, requestPageLocale, userView } from '../lib/users';
import { requireAuth } from '../plugins/sessions';
import type { App } from '../plugins/validation';
import { creatorView } from './creator';
import { orderInclude, orderViews, paid, paymentInclude, paymentViews } from './purchases';
import { started, subscriptionInclude, subscriptionViews } from './subscriptions';

const params = z.object({ supportSessionId: z.uuid() });
/** So viele Einträge je Liste, die neusten zuerst. */
const LATEST = { take: 25, orderBy: { id: 'desc' } } as const;

const sessionView = ({ id, subject_user_id, expires_at }: support_access_sessions) => ({
  id,
  subject_user_id,
  expires_at,
});

/** Findet ein Konto über E-Mail, Adresse der Seite oder ID. */
async function findAccount(db: DbLike, webOrigin: string, text: string) {
  const status = { not: 'deleted' };
  if (z.uuid().safeParse(text).success) return db.users.findFirst({ where: { id: text, status } });
  if (text.includes('@')) return db.users.findFirst({ where: { email: normalizeEmail(text), status } });
  const handle = handleOf(webOrigin, text);
  const creator = handle && (await db.creators.findFirst({ where: { handle, status }, include: OWNER }));
  return creator ? creator.users_creators_owner_user_idTousers : null;
}
const OWNER = { users_creators_owner_user_idTousers: true } as const;

/**
 * Support-Ansicht (A-7): zeigt einem Admin ein Konto, ohne dass sich darin etwas ändern lässt. Sie braucht einen
 * Grund, endet nach 30 Minuten, und jeder Abruf steht im Protokoll.
 */
export async function supportRoutes(app: App) {
  const { db, env } = app.ctx;
  const config = { role: 'admin' } as const;

  app.post(
    '/admin/support-sessions',
    {
      config,
      schema: {
        body: z.strictObject({
          account: z.string().trim().min(1).max(320),
          reason: z.string().trim().min(1).max(REASON_MAX),
        }),
      },
    },
    async (request, reply) => {
      const { userId } = requireAuth(request);
      const { account, reason } = request.body;
      const subject = await findAccount(db, env.WEB_ORIGIN, account);
      if (!subject) throw invalidField('account', 'not_found', 'Dieses Konto gibt es nicht');
      const session = await db.$transaction(async (tx) => {
        const row = await tx.support_access_sessions.create({
          data: { admin_user_id: userId, subject_user_id: subject.id, reason },
        });
        await audit(tx, request, {
          action: 'support.start',
          target_type: 'user',
          target_id: subject.id,
          details: { support_session_id: row.id, reason },
        });
        return row;
      });
      return reply.code(201).send(sessionView(session));
    },
  );

  app.get(
    '/admin/support-sessions/:supportSessionId/account',
    { config, schema: { params } },
    async (request) => {
      const { userId: admin_user_id } = requireAuth(request);
      const { supportSessionId: id } = request.params;
      const session = await db.support_access_sessions.findFirst({ where: { id, admin_user_id } });
      if (!session || session.ended_at || session.expires_at < new Date()) throw notFound();
      const user_id = session.subject_user_id;
      // Zuerst der Eintrag: Lässt er sich nicht schreiben, gibt es auch nichts zu sehen.
      await audit(db, request, {
        action: 'support.view',
        target_type: 'user',
        target_id: user_id,
        details: { support_session_id: id },
      });
      const user = await db.users.findUniqueOrThrow({
        where: { id: user_id },
        include: {
          creators_creators_owner_user_idTousers: true,
          platform_roles_platform_roles_user_idTousers: true,
          mfa_factors: { where: { kind: 'totp', confirmed_at: { not: null } } },
          passkeys: true,
          sessions: { orderBy: { last_seen_at: 'desc' }, take: 1 },
        },
      });
      const owned = user.creators_creators_owner_user_idTousers;
      const creator = owned?.status === 'deleted' ? null : owned;
      const [view, subscriptions, orders, payments, emails, suppressed] = await Promise.all([
        userView(db, env, {
          userId: user_id,
          creatorId: creator?.id ?? null,
          team: null,
          roles: user.platform_roles_platform_roles_user_idTousers.map((row) => row.role),
          isGuest: user.is_guest,
          hasTotp: user.mfa_factors.length > 0,
          hasPasskey: user.passkeys.length > 0,
          mfaVerified: false,
        }),
        db.subscriptions.findMany({
          where: { ...started, user_id },
          include: subscriptionInclude,
          ...LATEST,
        }),
        db.orders.findMany({ where: { ...paid, user_id }, include: orderInclude, ...LATEST }),
        db.payments.findMany({ where: { user_id }, include: paymentInclude, ...LATEST }),
        db.email_messages.findMany({ where: { user_id }, ...LATEST }),
        user.email ? db.email_suppressions.count({ where: { email: user.email } }) : 0,
      ]);
      const locale = requestPageLocale(request);
      return {
        session: sessionView(session),
        account_status: user.status,
        is_guest: user.is_guest,
        created_at: user.created_at,
        last_seen_at: user.sessions[0]?.last_seen_at ?? null,
        user: view,
        creator: creator && (await creatorView(app, db, creator)),
        subscriptions: [...(await subscriptionViews(db, env, subscriptions, user_id)).values()],
        orders: [...(await orderViews(db, env, orders, user_id, locale, { withKeys: false })).values()],
        payments: [...(await paymentViews(db, env, payments, user_id, locale)).values()],
        emails: emails.map(({ id, kind, status, created_at }) => ({ id, kind, status, created_at })),
        email_suppressed: suppressed > 0,
      };
    },
  );

  app.delete(
    '/admin/support-sessions/:supportSessionId',
    { config, schema: { params } },
    async (request, reply) => {
      const { userId: admin_user_id } = requireAuth(request);
      const { supportSessionId: id } = request.params;
      await db.$transaction(async (tx) => {
        const session = await tx.support_access_sessions.findFirst({ where: { id, admin_user_id } });
        if (!session) throw notFound();
        const { count } = await tx.support_access_sessions.updateMany({
          where: { id, ended_at: null },
          data: { ended_at: new Date() },
        });
        if (!count) return;
        await audit(tx, request, {
          action: 'support.end',
          target_type: 'user',
          target_id: session.subject_user_id,
          details: { support_session_id: id },
        });
      });
      return reply.code(204).send();
    },
  );
}
