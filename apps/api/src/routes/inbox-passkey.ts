import { kid } from '@aera/core/group-seal';
import { z } from 'zod';
import { changed } from '../lib/group-security';
import { notFound } from '../lib/problem';
import { requireAuth } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const slot = (session: string) => 'inbox:passkey:' + session;
const credential = z
  .string()
  .regex(/^[A-Za-z0-9_-]+$/)
  .max(2000);

// Only the passkey just verified for this specific session can access its envelope.
export async function rememberPasskey(app: App, session: string, id: string) {
  await app.ctx.redis.set(slot(session), id, 'EX', 300);
}

export function inboxPasskeyRoutes(app: App) {
  const { db, redis } = app.ctx;
  const config = { access: 'user', team: ['inbox'], perMinute: 20 } as const;
  const path = '/inbox/passkey';
  async function grant(auth: { sessionId: string; userId: string }) {
    const id = await redis.get(slot(auth.sessionId));
    if (!id) throw notFound();
    const passkey = await db.passkeys.findFirst({
      where: { id, user_id: auth.userId },
      select: { credential_id: true },
    });
    if (!passkey) throw notFound();
    return { id, credential: Buffer.from(passkey.credential_id).toString('base64url') };
  }
  app.get(path, { config }, async (request, reply) => {
    reply.header('cache-control', 'no-store');
    const auth = requireAuth(request);
    const { id, credential } = await grant(auth);
    const active = await db.inbox_keys.findFirst({
      where: { user_id: auth.userId, retired_at: null },
      select: {
        kid: true,
        enc: true,
        sign: true,
        passkey_copies: { where: { passkey_id: id }, select: { envelope: true } },
      },
    });
    const key = active && { kid: active.kid, enc: active.enc, sign: active.sign };
    return { owner: auth.userId, credential, key, envelope: active?.passkey_copies[0]?.envelope ?? null };
  });
  const body = z.strictObject({
    owner: z.uuid(),
    credential,
    kid,
    envelope: z
      .string()
      .regex(/^[A-Za-z0-9_-]+$/)
      .min(160)
      .max(4096),
  });
  app.put(path, { config, schema: { body } }, async (request, reply) => {
    const auth = requireAuth(request);
    const proof = await grant(auth);
    const { owner, credential, kid, envelope } = request.body;
    if (owner !== auth.userId || credential !== proof.credential) throw notFound();
    await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${owner}::uuid FOR UPDATE`;
      const key = await tx.inbox_keys.findFirst({ where: { kid, user_id: owner, retired_at: null } });
      if (!key) throw changed();
      // Keep a working recovery copy immutable while its key is current.
      await tx.inbox_passkey_copies.deleteMany({ where: { passkey_id: proof.id, kid: { not: kid } } });
      await tx.inbox_passkey_copies.createMany({
        data: [{ passkey_id: proof.id, kid, envelope }],
        skipDuplicates: true,
      });
    });
    return reply.code(204).send();
  });
}
