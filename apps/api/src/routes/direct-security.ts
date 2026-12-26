import { FAN_FILE_MAX_BYTES } from '@aera/core/inbox';
import { z } from 'zod';
import { directDirectory } from '../lib/direct-security';
import { blobPath } from '../lib/group-security';
import {
  attachmentsNotAllowed,
  delivered,
  fanMayAttach,
  openConversation,
  requireReachable,
} from '../lib/inbox';
import { notFound } from '../lib/problem';
import { requireFlag } from '../lib/platform';
import { rateLimit } from '../lib/rate-limit';
import { requireAuth, requireCreator } from '../plugins/sessions';
import type { App } from '../plugins/validation';

export async function directSecurityRoutes(app: App) {
  const { db, redis, storage } = app.ctx;
  const config = { access: 'user', team: ['inbox'] } as const;
  const target = z.union([
    z.strictObject({ conversation_id: z.uuid() }),
    z.strictObject({ creator_id: z.uuid() }),
    z.strictObject({ member_id: z.uuid() }),
  ]);
  app.get('/inbox/directory', { config, schema: { querystring: target } }, async (request, reply) => {
    const auth = requireAuth(request);
    const q = request.query;
    reply.header('cache-control', 'no-store');
    if ('conversation_id' in q) {
      const { creator, conversation } = await openConversation(db, auth, q.conversation_id);
      return directDirectory(db, creator, conversation.user_id, auth.userId);
    }
    if ('member_id' in q) {
      const creator_id = requireCreator(request).creatorId;
      if (
        !(await db.subscriptions.count({
          where: {
            creator_id,
            user_id: q.member_id,
            status: { in: ['active', 'past_due', 'paused'] },
            users: { status: 'active' },
          },
        }))
      )
        throw notFound();
      return directDirectory(
        db,
        await db.creators.findUniqueOrThrow({ where: { id: creator_id } }),
        q.member_id,
        auth.userId,
      );
    }
    const creator = await db.creators.findFirst({ where: { id: q.creator_id, status: 'published' } });
    if (!creator || creator.owner_user_id === auth.userId) throw notFound();
    return directDirectory(db, creator, auth.userId, auth.userId);
  });
  const params = z.object({ conversationId: z.uuid() });
  const url = '/conversations/:conversationId/files';
  app.post(
    url,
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
      const { conversation, creator, side } = await openConversation(db, auth, request.params.conversationId);
      if (side === 'creator') await requireReachable(db, creator, conversation);
      else if (!(await fanMayAttach(db, creator, conversation.id, auth.userId)))
        throw attachmentsNotAllowed();
      await requireFlag(db, 'uploads');
      await rateLimit(redis, 'sealed-upload:' + auth.userId, 60, 3600);
      const { bytes } = request.body;
      const { id } = await db.inbox_blobs.create({
        data: { conversation_id: conversation.id, user_id: auth.userId, bytes },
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
    url + '/:fileId',
    { config, schema: { params: params.extend({ fileId: z.uuid() }) } },
    async (request, reply) => {
      const { conversationId, fileId } = request.params;
      const { side, conversation } = await openConversation(db, requireAuth(request), conversationId);
      const blob = await db.inbox_blobs.findFirst({
        where: {
          id: fileId,
          conversation_id: conversationId,
          used: true,
          messages: { conversation_id: conversationId, seal: { not: null }, ...delivered },
        },
        select: { messages: { select: { message_unlocks: { select: { id: true } } } } },
      });
      if (!blob) throw notFound();
      const lock = blob.messages?.message_unlocks;
      if (side === 'fan' && lock) {
        const [access] = await db.$queryRaw<
          { ok: boolean }[]
        >`select can_access(${conversation.user_id}::uuid,'message_unlock',${lock.id}::uuid) as ok`;
        if (!access?.ok) throw notFound();
      }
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
