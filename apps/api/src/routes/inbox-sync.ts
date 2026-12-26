import { randomUUID } from 'node:crypto';
import { checkKey, kid, publicPart, sealed, verifyTransfer, type InboxPairing } from '@aera/core/group-seal';
import { z } from 'zod';
import { changed, invalid } from '../lib/group-security';
import { notFound } from '../lib/problem';
import { rateLimit } from '../lib/rate-limit';
import { requireAuth } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const lifetime = 180;
type Pending = InboxPairing & {
  kid: string;
  session: string;
  transfer: string | null;
};
// Do not extend the lifetime on approval, or overwrite a newer invitation after a race.
const change = `
if redis.call('GET', KEYS[1]) ~= ARGV[1] then return 0 end
if ARGV[2] == '' then return redis.call('DEL', KEYS[1]) end
redis.call('SET', KEYS[1], ARGV[2], 'KEEPTTL')
return 1`;

export async function inboxSyncRoutes(app: App) {
  const { redis, db } = app.ctx;
  const config = { access: 'user', team: ['inbox'] } as const;
  const params = z.object({ id: z.uuid() });
  const start = z.strictObject({ owner: z.uuid(), kid, target: publicPart });
  const approve = z.strictObject({ transfer: sealed.max(6400) });
  const keyFor = (owner: string, key: string) => 'inbox:sync:' + owner + ':' + key;
  const active = (owner: string) =>
    db.inbox_keys.findFirst({
      where: { user_id: owner, retired_at: null },
      select: { kid: true, enc: true, sign: true },
    });
  const present = (value: Pending, sessionId: string) => {
    const { session, transfer, ...pairing } = value;
    const mine = session === sessionId;
    return { pending: transfer && !mine ? null : { ...pairing, mine, transfer: mine ? transfer : null } };
  };

  app.get('/inbox/sync', { config }, async (request, reply) => {
    const { userId, sessionId } = requireAuth(request);
    reply.header('cache-control', 'no-store');
    await rateLimit(redis, 'sync-read:' + sessionId, 60, 60);
    const key = await active(userId);
    const raw = key && (await redis.get(keyFor(userId, key.kid)));
    return raw ? present(JSON.parse(raw), sessionId) : { pending: null };
  });

  app.post('/inbox/sync', { config, schema: { body: start } }, async (request, reply) => {
    const { userId, sessionId } = requireAuth(request);
    const { owner, target, kid } = request.body;
    if (userId !== owner) throw notFound();
    await rateLimit(redis, 'sync-start:' + userId, 10, 600);
    if ((await active(owner))?.kid !== kid) throw changed();
    if (target.kid === kid) throw invalid();
    await checkKey(target).catch(() => {
      throw invalid();
    });
    const value: Pending = { id: randomUUID(), owner, kid, target, session: sessionId, transfer: null };
    if (!(await redis.set(keyFor(owner, kid), JSON.stringify(value), 'EX', lifetime, 'NX'))) throw changed();
    reply.header('cache-control', 'no-store');
    return present(value, sessionId);
  });

  async function find(userId: string, id: string) {
    const key = await active(userId);
    if (!key) throw notFound();
    const slot = keyFor(userId, key.kid);
    const raw = await redis.get(slot);
    if (!raw) throw notFound();
    const value: Pending = JSON.parse(raw);
    if (value.id !== id || value.owner !== userId || value.kid !== key.kid) throw notFound();
    return { key, slot, raw, value };
  }

  app.put('/inbox/sync/:id', { config, schema: { params, body: approve } }, async (request, reply) => {
    const { userId, sessionId } = requireAuth(request);
    await rateLimit(redis, 'sync-confirm:' + userId, 15, 600);
    const { key, slot, raw, value } = await find(userId, request.params.id);
    if (sessionId === value.session || value.transfer) throw changed();
    const { transfer } = request.body;
    await verifyTransfer(transfer, key, value).catch(() => {
      throw invalid();
    });
    if (!(await redis.eval(change, 1, slot, raw, JSON.stringify({ ...value, transfer })))) throw changed();
    return reply.code(204).send();
  });

  app.delete('/inbox/sync/:id', { config, schema: { params } }, async (request, reply) => {
    const { userId, sessionId } = requireAuth(request);
    const { slot, raw, value } = await find(userId, request.params.id);
    if (value.transfer && value.session !== sessionId) throw notFound();
    if (!(await redis.eval(change, 1, slot, raw, ''))) throw changed();
    return reply.code(204).send();
  });
}
