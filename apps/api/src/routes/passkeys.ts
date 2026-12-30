import { randomUUID } from 'node:crypto';
import type { Prisma } from '@aera/db';
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
} from '@simplewebauthn/server';
import { z } from 'zod';
import { page, pageArgs, pageQuery } from '../lib/pagination';
import { notFound, Problem } from '../lib/problem';
import { accountUnavailable, userView } from '../lib/users';
import { requireAuth, startSession } from '../plugins/sessions';
import { inboxPasskeyRoutes, rememberPasskey } from './inbox-passkey';
import type { App } from '../plugins/validation';

const CHALLENGE_SECONDS = 5 * 60;
const MAX_PASSKEYS = 20;
const responseBody = z.strictObject({
  challenge_id: z.uuid(),
  credential: z.looseObject({ id: z.string().max(2000), response: z.looseObject({}) }),
  label: z.string().trim().min(1).max(60).optional(),
});
type Purpose = 'sign_in' | `register:${string}`;

const passkeyInvalid = () => new Problem(422, 'passkey_invalid', 'Der Passkey liess sich nicht prüfen');

export async function passkeyRoutes(app: App) {
  const { db, redis, env } = app.ctx;
  inboxPasskeyRoutes(app);
  const rpID = new URL(env.WEB_ORIGIN).hostname;
  const key = (id: string) => `webauthn:${id}`;

  async function remember(purpose: Purpose, challenge: string) {
    const id = randomUUID();
    await redis.set(key(id), JSON.stringify({ purpose, challenge }), 'EX', CHALLENGE_SECONDS);
    return id;
  }
  /** Jede Aufgabe gilt einmal und nur für ihren Zweck. */
  async function redeem(id: string, purpose: Purpose): Promise<string> {
    const stored = await redis.getdel(key(id));
    const value = stored ? JSON.parse(stored) : null;
    if (value?.purpose !== purpose) {
      throw new Problem(409, 'challenge_expired', 'Die Anfrage ist abgelaufen, bitte neu beginnen');
    }
    return value.challenge;
  }

  app.post('/auth/passkeys/challenge', { config: { perMinute: 30 } }, async () => {
    const public_key = await generateAuthenticationOptions({ rpID, userVerification: 'required' });
    return { challenge_id: await remember('sign_in', public_key.challenge), public_key };
  });

  app.post(
    '/auth/passkeys/verify',
    { config: { perMinute: 20 }, schema: { body: responseBody } },
    async (request, reply) => {
      const expectedChallenge = await redeem(request.body.challenge_id, 'sign_in');
      const credential = request.body.credential as unknown as AuthenticationResponseJSON;
      const passkey = await db.passkeys.findUnique({
        where: { credential_id: new Uint8Array(Buffer.from(credential.id, 'base64url')) },
        include: { users: { select: { status: true } } },
      });
      if (!passkey) throw new Problem(422, 'passkey_unknown', 'Dieser Passkey gehört zu keinem Konto');

      const { verified, authenticationInfo } = await verifyAuthenticationResponse({
        response: credential,
        expectedChallenge,
        expectedOrigin: env.WEB_ORIGIN,
        expectedRPID: rpID,
        requireUserVerification: true,
        credential: {
          id: credential.id,
          publicKey: passkey.public_key,
          counter: Number(passkey.sign_count),
        },
      }).catch((err) => {
        request.log.info({ err }, 'Passkey abgelehnt');
        throw passkeyInvalid();
      });
      if (!verified) throw passkeyInvalid();
      if (passkey.users.status !== 'active') throw accountUnavailable();

      await db.passkeys.update({
        where: { id: passkey.id },
        data: { sign_count: authenticationInfo.newCounter, last_used_at: new Date() },
      });
      const auth = await startSession(request, reply, passkey.user_id, { secondFactor: true });
      await rememberPasskey(app, auth.sessionId, passkey.id);
      return userView(db, env, auth);
    },
  );

  app.post('/me/passkeys/challenge', { config: { access: 'user' } }, async (request) => {
    const { userId } = requireAuth(request);
    const user = await db.users.findUniqueOrThrow({
      where: { id: userId },
      select: { email: true, display_name: true, passkeys: { select: { credential_id: true } } },
    });
    if (user.passkeys.length >= MAX_PASSKEYS) {
      throw new Problem(409, 'passkey_limit_reached', `Mehr als ${MAX_PASSKEYS} Passkeys sind nicht möglich`);
    }
    const public_key = await generateRegistrationOptions({
      rpName: 'Ovateo',
      rpID,
      userID: new TextEncoder().encode(userId),
      userName: user.email ?? userId,
      userDisplayName: user.display_name ?? user.email ?? '',
      excludeCredentials: user.passkeys.map((p) => ({
        id: Buffer.from(p.credential_id).toString('base64url'),
      })),
      authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
    });
    return { challenge_id: await remember(`register:${userId}`, public_key.challenge), public_key };
  });

  const view = (p: Prisma.passkeysGetPayload<object>) => ({
    id: p.id,
    label: p.label,
    last_used_at: p.last_used_at,
    created_at: p.created_at,
  });

  app.post(
    '/me/passkeys',
    { config: { access: 'user' }, schema: { body: responseBody } },
    async (request, reply) => {
      const auth = requireAuth(request);
      const expectedChallenge = await redeem(request.body.challenge_id, `register:${auth.userId}`);
      const result = await verifyRegistrationResponse({
        response: request.body.credential as unknown as RegistrationResponseJSON,
        expectedChallenge,
        expectedOrigin: env.WEB_ORIGIN,
        expectedRPID: rpID,
        requireUserVerification: true,
      }).catch((err) => {
        request.log.info({ err }, 'Passkey abgelehnt');
        throw passkeyInvalid();
      });
      if (!result.verified) throw passkeyInvalid();
      const { credential } = result.registrationInfo;
      const now = new Date();
      // Wer den Passkey eben mit Fingerabdruck, Gesicht oder PIN angelegt hat, hat den zweiten Faktor damit gezeigt.
      const [passkey] = await db.$transaction([
        db.passkeys.create({
          data: {
            user_id: auth.userId,
            credential_id: new Uint8Array(Buffer.from(credential.id, 'base64url')),
            public_key: credential.publicKey,
            sign_count: credential.counter,
            label: request.body.label ?? null,
            last_used_at: now,
          },
        }),
        db.sessions.update({ where: { id: auth.sessionId }, data: { mfa_verified_at: now } }),
      ]);
      await rememberPasskey(app, auth.sessionId, passkey.id);
      return reply.code(201).send(view(passkey));
    },
  );

  app.get(
    '/me/passkeys',
    { config: { access: 'user' }, schema: { querystring: pageQuery } },
    async (request) => {
      const { where, ...args } = pageArgs(request.query);
      const rows = await db.passkeys.findMany({
        where: { ...where, user_id: requireAuth(request).userId },
        ...args,
      });
      return page(rows, request.query.limit, view);
    },
  );

  app.delete(
    '/me/passkeys/:passkeyId',
    { config: { access: 'second_factor' }, schema: { params: z.object({ passkeyId: z.uuid() }) } },
    async (request, reply) => {
      const auth = requireAuth(request);
      await db.$transaction(async (tx) => {
        // Sperrt das Konto, damit zwei gleichzeitige Anfragen nicht die letzten zwei Passkeys löschen.
        await tx.$queryRaw`select id from users where id = ${auth.userId}::uuid for update`;
        const own = await tx.passkeys.findMany({ where: { user_id: auth.userId }, select: { id: true } });
        if (!own.some((p) => p.id === request.params.passkeyId)) throw notFound();
        const mustKeepFactor = auth.creatorId !== null || auth.roles.length > 0;
        if (mustKeepFactor && !auth.hasTotp && own.length === 1) {
          throw new Problem(409, 'last_factor', 'Creator und Admins brauchen immer einen zweiten Faktor');
        }
        await tx.passkeys.delete({ where: { id: request.params.passkeyId } });
      });
      return reply.code(204).send();
    },
  );
}
