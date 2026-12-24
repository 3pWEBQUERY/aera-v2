import { createHash, randomBytes } from 'node:crypto';
import type { DbLike } from '@aera/db';
import { Secret, TOTP } from 'otpauth';
import { z } from 'zod';
import { Problem } from '../lib/problem';
import { rateLimit } from '../lib/rate-limit';
import { decrypt, encrypt, safeEqual } from '../lib/secrets';
import { userView } from '../lib/users';
import { requireAuth } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const SETUP_SECONDS = 15 * 60;
const ISSUER = 'Ovateo';
const codeBody = z.strictObject({ code: z.string().trim().min(6).max(40) });

const invalidCode = () => new Problem(422, 'code_invalid', 'Der Code stimmt nicht');
const setupKey = (userId: string) => `mfa-setup:${userId}`;

// 60 Bit Zufall je Code, ohne leicht verwechselbare Zeichen.
const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789x';
const createRecoveryCode = () =>
  [...randomBytes(12)].map((b, i) => (i && i % 4 === 0 ? '-' : '') + ALPHABET[b % 32]).join('');
const hashCode = (code: string) =>
  createHash('sha256')
    .update(code.toLowerCase().replace(/[^a-z0-9]/g, ''))
    .digest('hex');

export async function mfaRoutes(app: App) {
  const { db, redis, env } = app.ctx;

  /** Prüft einen Code der App. Jeder Code gilt nur einmal, auch innerhalb seiner 30 Sekunden. */
  async function checkTotp(userId: string, secret: string, code: string) {
    if (!/^\d{6}$/.test(code)) return false;
    const delta = new TOTP({ secret: Secret.fromBase32(secret) }).validate({ token: code, window: 1 });
    if (delta === null) return false;
    const step = Math.floor(Date.now() / 30_000) + delta;
    return (await redis.set(`totp-used:${userId}:${step}`, '1', 'EX', 120, 'NX')) === 'OK';
  }

  async function redeemRecoveryCode(tx: DbLike, userId: string, code: string) {
    // Die Sperre verhindert, dass zwei gleichzeitige Anfragen denselben Code einlösen.
    const [row] = await tx.$queryRaw<{ id: string; secret_encrypted: Uint8Array }[]>`
      select id, secret_encrypted from mfa_factors where user_id = ${userId}::uuid and kind = 'recovery_codes' for update`;
    if (!row) return false;
    const context = `${userId}:recovery_codes`;
    const hashes: string[] = JSON.parse(decrypt(env, context, row.secret_encrypted));
    const wanted = hashCode(code);
    const rest = hashes.filter((h) => !safeEqual(h, wanted));
    if (rest.length === hashes.length) return false;
    await tx.mfa_factors.update({
      where: { id: row.id },
      data: { secret_encrypted: encrypt(env, context, JSON.stringify(rest)) },
    });
    return true;
  }

  app.post(
    '/auth/mfa/verify',
    { config: { access: 'partial' }, schema: { body: codeBody } },
    async (request) => {
      const auth = requireAuth(request);
      await rateLimit(redis, `mfa:${auth.userId}`, 10, 15 * 60);
      const { code } = request.body;
      const factor = await db.mfa_factors.findFirst({
        where: { user_id: auth.userId, kind: 'totp', confirmed_at: { not: null } },
      });
      if (!factor) throw new Problem(409, 'mfa_not_enabled', 'Für dieses Konto ist keine App eingerichtet');
      const valid =
        (await checkTotp(auth.userId, decrypt(env, `${auth.userId}:totp`, factor.secret_encrypted), code)) ||
        (await db.$transaction((tx) => redeemRecoveryCode(tx, auth.userId, code)));
      if (!valid) throw invalidCode();
      await db.sessions.update({ where: { id: auth.sessionId }, data: { mfa_verified_at: new Date() } });
      return userView(db, env, { ...auth, mfaVerified: true });
    },
  );

  // Bis zur Bestätigung liegt die Einrichtung nur in Redis. Ein bestehender Faktor gilt so lange weiter,
  // darum lässt sich die App auch auf ein neues Gerät umziehen.
  app.post('/me/mfa', { config: { access: 'user' } }, async (request, reply) => {
    const auth = requireAuth(request);
    const user = await db.users.findUniqueOrThrow({ where: { id: auth.userId }, select: { email: true } });
    const secret = new Secret({ size: 20 }).base32;
    const codes = Array.from({ length: 10 }, createRecoveryCode);
    await redis.set(
      setupKey(auth.userId),
      Buffer.from(
        encrypt(env, setupKey(auth.userId), JSON.stringify({ secret, hashes: codes.map(hashCode) })),
      ).toString('base64'),
      'EX',
      SETUP_SECONDS,
    );
    const otpauth_url = new TOTP({ issuer: ISSUER, label: user.email ?? auth.userId, secret }).toString();
    return reply.code(201).send({ otpauth_url, recovery_codes: codes });
  });

  app.post('/me/mfa/confirm', { config: { access: 'user' }, schema: { body: codeBody } }, async (request) => {
    const auth = requireAuth(request);
    const { userId } = auth;
    await rateLimit(redis, `mfa:${userId}`, 10, 15 * 60);
    const pending = await redis.get(setupKey(userId));
    if (!pending)
      throw new Problem(409, 'mfa_setup_expired', 'Die Einrichtung ist abgelaufen, bitte neu beginnen');
    const { secret, hashes } = JSON.parse(decrypt(env, setupKey(userId), Buffer.from(pending, 'base64')));
    if (!(await checkTotp(userId, secret, request.body.code))) throw invalidCode();

    const now = new Date();
    const save = (kind: string, value: string) => {
      const data = { secret_encrypted: encrypt(env, `${userId}:${kind}`, value), confirmed_at: now };
      return db.mfa_factors.upsert({
        where: { user_id_kind: { user_id: userId, kind } },
        create: { user_id: userId, kind, ...data },
        update: data,
      });
    };
    await db.$transaction([
      save('totp', secret),
      save('recovery_codes', JSON.stringify(hashes)),
      db.sessions.update({ where: { id: auth.sessionId }, data: { mfa_verified_at: now } }),
    ]);
    await redis.del(setupKey(userId));
    return userView(db, env, { ...auth, hasTotp: true, mfaVerified: true });
  });
}
