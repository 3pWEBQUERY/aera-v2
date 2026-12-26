import { inboxSyncRoutes } from './inbox-sync';
import { kid, publicPart, sealed, verifyRegistration } from '@aera/core/group-seal';
import { FAN_FILE_MAX_BYTES } from '@aera/core/inbox';
import { notifyUsers } from '@aera/core/realtime';
import { creatorUsers } from '@aera/db/team';
import { z } from 'zod';
import { blobPath, changed, invalid } from '../lib/group-security';
import { openGroup, requireGroupWriter } from '../lib/inbox-groups';
import { notFound } from '../lib/problem';
import { requireFlag } from '../lib/platform';
import { rateLimit } from '../lib/rate-limit';
import { requireAuth, requireCreator } from '../plugins/sessions';
import type { App } from '../plugins/validation';

export async function groupSecurityRoutes(app: App) {
  await inboxSyncRoutes(app);
  const { db, redis, storage } = app.ctx;
  const config = { access: 'user', team: ['inbox'] } as const;
  const registrationBody = z.strictObject({
    owner: z.uuid(),
    previous: kid.nullable(),
    key: publicPart,
    proof: sealed.max(1500),
  });
  async function register(userId: string, body: z.infer<typeof registrationBody>) {
    const { owner, previous, key } = body;
    if (userId !== owner) throw notFound();
    await rateLimit(redis, 'group-key:' + userId, 12, 3600);
    await verifyRegistration(body).catch(() => {
      throw invalid();
    });
    await db.$transaction(async (tx) => {
      await tx.$queryRaw`select id from users where id=${userId}::uuid for update`;
      const old = await tx.inbox_keys.findFirst({ where: { user_id: userId, retired_at: null } });
      if (old?.kid === key.kid) return;
      if ((old?.kid ?? null) !== previous) throw changed();
      if (old) await tx.inbox_keys.update({ where: { kid: old.kid }, data: { retired_at: new Date() } });
      if (
        !(await tx.inbox_keys.createMany({ data: [{ ...key, user_id: userId }], skipDuplicates: true })).count
      )
        throw changed();
    });
  }
  app.get('/inbox/key', { config }, async (request, reply) => {
    const owner = requireAuth(request).userId;
    reply.header('cache-control', 'no-store');
    return {
      owner,
      key: await db.inbox_keys.findFirst({
        where: { user_id: owner, retired_at: null },
        select: { kid: true, enc: true, sign: true },
      }),
    };
  });
  app.put('/inbox/key', { config, schema: { body: registrationBody } }, async (request, reply) => {
    await register(requireAuth(request).userId, request.body);
    return reply.code(204).send();
  });
  const params = z.object({ groupId: z.uuid() });
  const url = '/inbox/groups/:groupId';
  app.put(
    url + '/key',
    {
      config,
      schema: {
        params,
        body: registrationBody,
      },
    },
    async (request, reply) => {
      const auth = requireAuth(request);
      const { userId } = auth;
      const { owner } = request.body;
      const open = await openGroup(db, auth, request.params.groupId);
      if (open.admin) requireCreator(request);
      if (owner !== userId || open.start === null) throw notFound();
      await register(userId, request.body);
      const { group } = open;
      await notifyUsers(
        redis,
        [
          ...(await creatorUsers(db, group.creator, 'inbox')),
          ...group.participants.filter((p) => p.start_seq !== null).map((p) => p.user_id),
        ],
        { type: 'message', conversation_id: group.id },
      ).catch((err) => request.log.error(err));
      return reply.code(204).send();
    },
  );
  app.post(
    url + '/files',
    {
      config,
      schema: {
        params,
        body: z.strictObject({
          bytes: z
            .number()
            .int()
            .min(17)
            .max(FAN_FILE_MAX_BYTES + 16),
        }),
      },
    },
    async (request, reply) => {
      const auth = requireAuth(request);
      const open = await openGroup(db, auth, request.params.groupId);
      if (open.admin) requireCreator(request);
      await requireGroupWriter(db, open);
      await requireFlag(db, 'uploads');
      await rateLimit(redis, 'sealed-upload:' + auth.userId, 60, 3600);
      const { bytes } = request.body;
      const { id } = await db.inbox_blobs.create({
        data: { group_id: open.group.id, user_id: auth.userId, bytes },
      });
      return reply.code(201).send({
        id,
        url: await storage.uploadUrl({
          key: blobPath(id),
          type: 'application/octet-stream',
          size: bytes,
          expiresIn: 600,
        }),
      });
    },
  );
  app.get(
    url + '/files/:fileId',
    { config, schema: { params: params.extend({ fileId: z.uuid() }) } },
    async (request, reply) => {
      const auth = requireAuth(request);
      const { fileId, groupId } = request.params;
      const { start, admin } = await openGroup(db, auth, groupId);
      if (admin) requireCreator(request);
      if (
        start === null ||
        !(await db.inbox_blobs.count({
          where: {
            id: fileId,
            group_id: groupId,
            used: true,
            inbox_posts: { group_id: groupId, deleted: false, seal: { not: null }, seq: { gte: start } },
          },
        }))
      )
        throw notFound();
      reply.header('cache-control', 'no-store');
      return {
        url: await storage.downloadUrl({
          key: blobPath(fileId),
          type: 'application/octet-stream',
          expiresIn: 90,
        }),
      };
    },
  );
}
