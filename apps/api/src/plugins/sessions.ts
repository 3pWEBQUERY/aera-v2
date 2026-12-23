import { createToken, hashToken } from '@aera/core/tokens';
import type { FastifyReply, FastifyRequest } from 'fastify';
import fp from 'fastify-plugin';
import { mfaRequired, Problem, unauthorized } from '../lib/problem';
import { csrfToken, safeEqual } from '../lib/secrets';

export type Role = 'moderator' | 'admin';

export interface Auth {
  sessionId: string;
  userId: string;
  creatorId: string | null;
  roles: string[];
  /** Gastkonto: Die E-Mail ist noch nicht bestätigt, es gibt nur den Zugang zum Gekauften (AN-8). */
  isGuest: boolean;
  hasTotp: boolean;
  hasPasskey: boolean;
  mfaVerified: boolean;
}

declare module 'fastify' {
  interface FastifyRequest {
    auth: Auth | null;
  }
  interface FastifyContextConfig {
    /**
     * `user`: angemeldet, bei Bedarf mit zweitem Faktor. `partial`: auch vor dem zweiten Faktor erreichbar.
     * `second_factor`: verlangt ihn immer (x-second-factor in openapi.yaml).
     */
    access?: 'user' | 'partial' | 'second_factor';
    /** Rolle auf der Plattform. Verlangt immer den zweiten Faktor; ein Admin darf alles, was die Moderation darf. */
    role?: Role;
    /** Auch für Gastkonten. Ohne diese Angabe gelten sie bei Routen mit `access` als nicht angemeldet. */
    guests?: boolean;
  }
}

const DAY = 24 * 3600 * 1000;
const SESSION_LIFETIME = 30 * DAY;
const TOUCH_AFTER = 5 * 60 * 1000;

/**
 * Wer eine Authenticator-App eingerichtet hat, muss sie bei jeder Anmeldung nutzen. Bei Creatorn und Admins gilt das
 * auch für Passkeys (AN-6). Fans mit blossem Passkey kommen weiter per E-Mail-Link hinein, denn sie haben keine
 * Wiederherstellungscodes und wären bei Verlust des Geräts ausgesperrt.
 */
export const needsSecondFactor = (auth: Omit<Auth, 'sessionId'>) =>
  !auth.mfaVerified &&
  (auth.hasTotp || (auth.hasPasskey && (auth.creatorId !== null || auth.roles.length > 0)));

export const requireAuth = (request: FastifyRequest): Auth => {
  if (!request.auth) throw unauthorized();
  return request.auth;
};

export const hasRole = ({ roles }: Auth, role: Role) => roles.includes('admin') || roles.includes(role);

/** Moderation oder Admin, mit zweitem Faktor. */
export const isStaff = (auth: Auth | null) => auth !== null && auth.mfaVerified && hasRole(auth, 'moderator');

export function requireCreator(request: FastifyRequest): Auth & { creatorId: string } {
  const auth = requireAuth(request);
  if (!auth.creatorId) throw new Problem(403, 'creator_required', 'Dafür braucht es eine Creator-Seite');
  return { ...auth, creatorId: auth.creatorId };
}

interface SessionRow {
  id: string;
  user_id: string;
  mfa_verified_at: Date | null;
  last_seen_at: Date;
  creator_id: string | null;
  is_guest: boolean;
  roles: string[];
  has_totp: boolean;
  has_passkey: boolean;
}

export const sessions = fp(async (app) => {
  const { db, env } = app.ctx;
  app.decorateRequest('auth', null);

  app.addHook('onRequest', async (request) => {
    const token = request.cookies.session;
    if (token) {
      const [row] = await db.$queryRaw<SessionRow[]>`
        select s.id, s.user_id, s.mfa_verified_at, s.last_seen_at, u.is_guest,
          (select c.id from creators c where c.owner_user_id = u.id and c.status <> 'deleted') as creator_id,
          array(select r.role from platform_roles r where r.user_id = u.id order by r.role) as roles,
          exists (select 1 from mfa_factors f where f.user_id = u.id and f.kind = 'totp' and f.confirmed_at is not null) as has_totp,
          exists (select 1 from passkeys p where p.user_id = u.id) as has_passkey
        from sessions s join users u on u.id = s.user_id
        where s.token_hash = ${hashToken(token)} and s.revoked_at is null and s.expires_at > now() and u.status = 'active'`;
      if (row) {
        request.auth = {
          sessionId: row.id,
          userId: row.user_id,
          creatorId: row.creator_id,
          roles: row.roles,
          isGuest: row.is_guest,
          hasTotp: row.has_totp,
          hasPasskey: row.has_passkey,
          mfaVerified: row.mfa_verified_at !== null,
        };
        if (Date.now() - row.last_seen_at.getTime() > TOUCH_AFTER) {
          await db.sessions.updateMany({
            where: { id: row.id },
            data: { last_seen_at: new Date(), expires_at: new Date(Date.now() + SESSION_LIFETIME) },
          });
        }
      }
    }

    const { access, crossSite, role, guests } = request.routeOptions.config;
    const { auth } = request;
    if (auth && !crossSite && !['GET', 'HEAD', 'OPTIONS'].includes(request.method)) {
      const sent = request.headers['x-csrf-token'];
      if (typeof sent !== 'string' || !safeEqual(sent, csrfToken(env, auth.sessionId))) {
        throw new Problem(403, 'csrf_token_invalid', 'Sicherheitsmerkmal fehlt oder ist abgelaufen');
      }
    }
    if (!access && !role) return;
    if (!auth || (auth.isGuest && !guests)) throw unauthorized();
    if (role) {
      if (!hasRole(auth, role)) throw new Problem(403, 'role_required', 'Dafür fehlt dir die Berechtigung');
      if (!auth.mfaVerified) throw mfaRequired();
    }
    if (access === 'second_factor' && !auth.mfaVerified) throw mfaRequired();
    if (access === 'user' && needsSecondFactor(auth)) throw mfaRequired();
  });
});

export const cookieBase = (request: FastifyRequest) => {
  const { env } = request.server.ctx;
  return {
    path: '/',
    sameSite: 'lax' as const,
    secure: env.WEB_ORIGIN.startsWith('https://'),
    ...(env.COOKIE_DOMAIN && { domain: env.COOKIE_DOMAIN }),
  };
};

/** Startet eine neue Sitzung und beendet die bisherige dieses Browsers. */
export async function startSession(
  request: FastifyRequest,
  reply: FastifyReply,
  userId: string,
  { secondFactor }: { secondFactor: boolean },
): Promise<Auth> {
  const { db, env } = request.server.ctx;
  const token = createToken();
  const now = new Date();
  if (request.auth) {
    await db.sessions.updateMany({ where: { id: request.auth.sessionId }, data: { revoked_at: now } });
  }
  const session = await db.sessions.create({
    data: {
      user_id: userId,
      token_hash: hashToken(token),
      mfa_verified_at: secondFactor ? now : null,
      ip: request.ip,
      user_agent: request.headers['user-agent']?.slice(0, 400),
      expires_at: new Date(now.getTime() + SESSION_LIFETIME),
    },
  });
  const [user, creator, roles, totp, passkeys] = await Promise.all([
    db.users.findUniqueOrThrow({ where: { id: userId }, select: { is_guest: true } }),
    db.creators.findFirst({
      where: { owner_user_id: userId, status: { not: 'deleted' } },
      select: { id: true },
    }),
    db.platform_roles.findMany({
      where: { user_id: userId },
      select: { role: true },
      orderBy: { role: 'asc' },
    }),
    db.mfa_factors.count({ where: { user_id: userId, kind: 'totp', confirmed_at: { not: null } } }),
    db.passkeys.count({ where: { user_id: userId } }),
  ]);
  // Das Cookie lebt lange, massgebend ist das Ablaufdatum in der Datenbank, das sich mit jeder Nutzung verschiebt.
  const cookie = { ...cookieBase(request), maxAge: (400 * DAY) / 1000 };
  reply.setCookie('session', token, { ...cookie, httpOnly: true });
  reply.setCookie('csrf', csrfToken(env, session.id), cookie);
  request.auth = {
    sessionId: session.id,
    userId,
    creatorId: creator?.id ?? null,
    roles: roles.map((r) => r.role),
    isGuest: user.is_guest,
    hasTotp: totp > 0,
    hasPasskey: passkeys > 0,
    mfaVerified: secondFactor,
  };
  return request.auth;
}

export async function endSession(request: FastifyRequest, reply: FastifyReply) {
  if (request.auth) {
    await request.server.ctx.db.sessions.updateMany({
      where: { id: request.auth.sessionId },
      data: { revoked_at: new Date() },
    });
  }
  reply.clearCookie('session', cookieBase(request));
  reply.clearCookie('csrf', cookieBase(request));
}
