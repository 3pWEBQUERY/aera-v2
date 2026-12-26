import {
  ATTACHMENTS_MAX,
  GROUP_DESCRIPTION_MAX,
  GROUP_ICONS,
  GROUP_NAME_MAX,
  GROUP_SIZE,
  MESSAGE_REACTIONS,
} from '@aera/core/inbox';
import { notifyUsers } from '@aera/core/realtime';
import type { creators } from '@aera/db';
import { creatorUsers } from '@aera/db/team';
import type { FastifyRequest } from 'fastify';
import { z } from 'zod';
import { memberImages } from '../lib/images';
import { messageText, requireMessageFiles, writingNotAllowed } from '../lib/inbox';
import { contacts, invite, openGroup, requireGroupWriter, writable } from '../lib/inbox-groups';
import { mediaView } from '../lib/media';
import { invalidField, notFound } from '../lib/problem';
import { rateLimit } from '../lib/rate-limit';
import { actsFor, requireAuth, requireCreator } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const config = { access: 'user', team: ['inbox'] } as const;
const params = z.object({ groupId: z.uuid() });
const ids = z
  .array(z.uuid())
  .min(1)
  .max(GROUP_SIZE)
  .refine((a) => new Set(a).size === a.length);
const settings = {
  name: z
    .string()
    .trim()
    .min(1)
    .max(GROUP_NAME_MAX)
    .refine((s) => Array.from(s).every((c) => c.charCodeAt(0) >= 32)),
  description: z
    .string()
    .trim()
    .max(GROUP_DESCRIPTION_MAX)
    .refine((s) => !s.includes('\0'))
    .default(''),
  icon: z.enum(GROUP_ICONS).default('💬'),
  only_admins: z.boolean().default(false),
};
const seq = z.number().int().positive().max(2147483647);
const change = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('accept') }),
  z.strictObject({ action: z.literal('leave') }),
  z.strictObject({ action: z.literal('mute'), muted: z.boolean() }),
  z.strictObject({ action: z.literal('read'), seq }),
  z.strictObject({ action: z.literal('invite'), users: ids }),
  z.strictObject({ action: z.literal('remove'), user_id: z.uuid() }),
  z.strictObject({ action: z.literal('settings'), ...settings }),
  z.strictObject({ action: z.literal('edit'), seq, body: messageText }),
  z.strictObject({ action: z.literal('delete'), seq }),
  z.strictObject({ action: z.literal('react'), seq, emoji: z.enum(MESSAGE_REACTIONS).nullable() }),
]);
const path = '/inbox/groups/:groupId';

export async function inboxGroupRoutes(app: App) {
  const { db, env, redis } = app.ctx;
  // Nur eine ID an die berechtigten Postfächer schicken. Die aktuelle Berechtigung prüft jeder Abruf neu.
  async function notify(
    request: FastifyRequest,
    creator: creators,
    id: string,
    users: string[],
    seen = false,
  ) {
    try {
      const admins = await creatorUsers(db, creator, 'inbox');
      await notifyUsers(redis, [...new Set([...admins, ...users])], {
        type: seen ? 'seen' : 'message',
        conversation_id: id,
      });
    } catch (err) {
      request.log.error({ err }, 'Gruppenhinweis fehlgeschlagen');
    }
  }

  app.get(
    '/inbox/contacts',
    {
      config,
      schema: {
        querystring: z.object({ q: z.string().trim().max(80).default(''), group: z.uuid().optional() }),
      },
    },
    async (request) => {
      const { creatorId } = requireCreator(request);
      const creator = await db.creators.findUniqueOrThrow({ where: { id: creatorId } });
      const { group, q } = request.query;
      if (group && !(await db.inbox_groups.count({ where: { id: group, creator_id: creatorId } })))
        throw notFound();
      const rows = await contacts(db, creator, q, undefined, group);
      const avatar = await memberImages(
        db,
        env,
        creatorId,
        rows.map((u) => u.id),
      );
      return { items: rows.map((u) => ({ ...u, avatar: avatar(u.id) })) };
    },
  );

  app.post(
    '/inbox/groups',
    { config, schema: { body: z.strictObject({ ...settings, users: ids }) } },
    async (request, reply) => {
      const { creatorId } = requireCreator(request);
      const creator = await db.creators.findUniqueOrThrow({ where: { id: creatorId } });
      if (!(await writable(db, creator))) throw writingNotAllowed();
      await rateLimit(redis, `group-create:${creatorId}`, 20, 3600);
      const { users, ...data } = request.body;
      const group = await db.$transaction(async (tx) => {
        const created = await tx.inbox_groups.create({ data: { ...data, creator_id: creatorId } });
        await invite(tx, creator, created.id, users);
        return created;
      });
      await notify(request, creator, group.id, users);
      return reply.code(201).send({ id: group.id });
    },
  );

  app.get(
    path,
    {
      config,
      schema: {
        params,
        querystring: z.object({
          before: z.coerce.number().int().positive().max(2147483647).optional(),
          limit: z.coerce.number().int().min(1).max(100).default(40),
        }),
      },
    },
    async (request) => {
      const auth = requireAuth(request);
      const { group, admin, member, start } = await openGroup(db, auth, request.params.groupId);
      if (admin) requireCreator(request);
      const { id, name, description, icon, only_admins, creator, participants } = group;
      const on = await writable(db, creator);
      const meta = {
        id,
        name,
        description,
        icon,
        only_admins,
        admin,
        creator: creator.name,
        muted: member?.muted ?? false,
        enabled: on,
        invited: start === null,
      };
      if (start === null) return { ...meta, members: [], items: [], more: false, last: 0 };
      const { before, limit } = request.query;
      const rows = await db.inbox_posts.findMany({
        where: { group_id: id, seq: { gte: start, lt: before, lte: group.last_seq } },
        orderBy: { seq: 'desc' },
        take: limit + 1,
        include: {
          author: { select: { display_name: true } },
          reactions: true,
          files: { orderBy: { position: 'asc' }, include: { media: true } },
        },
      });
      const people = participants.filter((p) => admin || p.start_seq !== null);
      const names = await db.users.findMany({
        where: { id: { in: people.map((m) => m.user_id) } },
        select: { id: true, display_name: true },
      });
      const avatar = await memberImages(
        db,
        env,
        creator.id,
        people.map((m) => m.user_id),
      );
      const quotes = await db.inbox_posts.findMany({
        where: {
          group_id: id,
          deleted: false,
          seq: { gte: start, in: rows.flatMap((r) => r.reply_seq ?? []) },
        },
        select: { seq: true, body: true },
      });
      const members = people.map((p) => ({
        id: admin ? p.user_id : null,
        name: names.find((u) => u.id === p.user_id)?.display_name ?? null,
        avatar: avatar(p.user_id),
        pending: p.start_seq === null,
        me: p.user_id === auth.userId,
      }));
      return {
        ...meta,
        members,
        last: group.last_seq,
        more: rows.length > limit,
        items: rows.slice(0, limit).map((m) => {
          const quote = quotes.find((q) => q.seq === m.reply_seq);
          return {
            id: m.id,
            seq: m.seq,
            created_at: m.created_at,
            edited: !!m.edited_at,
            deleted: m.deleted,
            author: m.from_creator ? creator.name : m.author.display_name,
            from_creator: m.from_creator,
            mine: admin ? m.from_creator : !m.from_creator && m.author_id === auth.userId,
            body: m.body,
            reply: quote ? { seq: quote.seq, body: quote.body?.slice(0, 140) ?? null } : null,
            attachments: m.files.map(({ media }) => ({
              kind: media.kind,
              media: mediaView(media),
              locked: false,
              blurred: null,
            })),
            reactions: m.reactions.map((r) => ({ emoji: r.emoji, mine: r.user_id === auth.userId })),
          };
        }),
      };
    },
  );

  app.post(
    path + '/messages',
    {
      config,
      schema: {
        params,
        body: z
          .strictObject({
            body: messageText.optional(),
            reply_seq: seq.optional(),
            media_ids: z
              .array(z.uuid())
              .max(ATTACHMENTS_MAX)
              .refine((a) => new Set(a).size === a.length)
              .default([]),
          })
          .refine((b) => b.body || b.media_ids.length),
      },
    },
    async (request, reply) => {
      const auth = requireAuth(request);
      const id = request.params.groupId;
      const { body, reply_seq, media_ids } = request.body;
      await rateLimit(redis, `group-message:${auth.userId}`, 60, 60);
      const group = await db.$transaction(async (tx) => {
        const open = await openGroup(tx, auth, id, true);
        const { group, admin, start } = open;
        if (admin) requireCreator(request);
        await requireGroupWriter(tx, open);
        if (
          reply_seq &&
          (reply_seq < start! ||
            !(await tx.inbox_posts.count({ where: { group_id: id, seq: reply_seq, deleted: false } })))
        )
          throw notFound();
        if (
          media_ids.length &&
          (await requireMessageFiles(
            tx,
            admin ? { creator_id: group.creator_id } : { creator_id: null, uploaded_by: auth.userId },
            media_ids,
          ))
        )
          throw invalidField('media_ids', 'upload_failed', 'Das Video ist noch nicht bereit');
        const next = group.last_seq + 1;
        await tx.inbox_posts.create({
          data: {
            group_id: id,
            author_id: auth.userId,
            seq: next,
            from_creator: admin,
            body,
            reply_seq,
            files: { create: media_ids.map((media_id, position) => ({ media_id, position })) },
          },
        });
        await tx.inbox_groups.update({
          where: { id },
          data: { last_seq: next, updated_at: new Date(), ...(admin && { creator_read: next }) },
        });
        if (!admin)
          await tx.inbox_participants.update({
            where: { group_id_user_id: { group_id: id, user_id: auth.userId } },
            data: { read_seq: next },
          });
        return group;
      });
      await notify(
        request,
        group.creator,
        id,
        group.participants.filter((p) => p.start_seq !== null).map((p) => p.user_id),
      );
      return reply.code(204).send();
    },
  );

  app.patch(path, { config, schema: { params, body: change } }, async (request, reply) => {
    const auth = requireAuth(request);
    const id = request.params.groupId;
    const cmd = request.body;
    await rateLimit(redis, `group-change:${auth.userId}`, 160, 60);
    if (cmd.action === 'invite') await rateLimit(redis, `group-invite:${auth.userId}`, 60, 3600);
    const result = await db.$transaction(async (tx) => {
      const { group, admin, member, start } = await openGroup(tx, auth, id, true);
      if (admin) requireCreator(request);
      const where = { group_id_user_id: { group_id: id, user_id: auth.userId } };
      if (cmd.action === 'leave' && member) await tx.inbox_participants.delete({ where });
      else if (cmd.action === 'accept' && member && start === null) {
        if (!(await writable(tx, group.creator))) throw writingNotAllowed();
        await tx.inbox_participants.update({
          where,
          data: { start_seq: group.last_seq + 1, read_seq: group.last_seq },
        });
      } else if (start === null) throw notFound();
      else if (cmd.action === 'mute' && member)
        await tx.inbox_participants.update({ where, data: { muted: cmd.muted } });
      else if (cmd.action === 'read') {
        if (cmd.seq > group.last_seq) throw notFound();
        if (admin)
          await tx.inbox_groups.updateMany({
            where: { id, creator_read: { lt: cmd.seq } },
            data: { creator_read: cmd.seq },
          });
        else
          await tx.inbox_participants.updateMany({
            where: { group_id: id, user_id: auth.userId, read_seq: { lt: cmd.seq } },
            data: { read_seq: cmd.seq },
          });
      } else if (cmd.action === 'remove' && admin) {
        const removed = await tx.inbox_participants.deleteMany({
          where: { group_id: id, user_id: cmd.user_id },
        });
        if (!removed.count) throw notFound();
      } else if (cmd.action === 'invite' && admin) {
        if (!(await writable(tx, group.creator))) throw writingNotAllowed();
        await invite(tx, group.creator, id, cmd.users);
      } else if (cmd.action === 'settings' && admin) {
        const { name, description, only_admins, icon } = cmd;
        await tx.inbox_groups.update({ where: { id }, data: { name, description, only_admins, icon } });
      } else if (cmd.action === 'react' || cmd.action === 'delete' || cmd.action === 'edit') {
        const post = await tx.inbox_posts.findFirst({
          where: { group_id: id, seq: cmd.seq, deleted: false },
        });
        if (!post || post.seq < start) throw notFound();
        if (
          cmd.action !== 'delete' &&
          (!(await writable(tx, group.creator)) || (!admin && group.only_admins))
        )
          throw writingNotAllowed();
        if (cmd.action === 'react') {
          const key = { post_id: post.id, user_id: auth.userId };
          if (cmd.emoji)
            await tx.inbox_emojis.upsert({
              where: { post_id_user_id: key },
              create: { ...key, emoji: cmd.emoji },
              update: { emoji: cmd.emoji },
            });
          else await tx.inbox_emojis.deleteMany({ where: key });
        } else if (cmd.action === 'edit') {
          if (admin ? !post.from_creator : post.author_id !== auth.userId || post.from_creator)
            throw notFound();
          await tx.inbox_posts.update({
            where: { id: post.id },
            data: { body: cmd.body, edited_at: new Date() },
          });
        } else {
          if (!admin && (post.author_id !== auth.userId || post.from_creator)) throw notFound();
          await tx.inbox_posts.update({
            where: { id: post.id },
            data: {
              body: null,
              deleted: true,
              reply_seq: null,
              files: { deleteMany: {} },
              reactions: { deleteMany: {} },
            },
          });
        }
      } else throw notFound();
      return group;
    });
    if (cmd.action === 'read' || cmd.action === 'mute') {
      const readers = result.creator;
      await notifyUsers(
        redis,
        actsFor(auth, readers.id, ['inbox']) ? await creatorUsers(db, readers, 'inbox') : [auth.userId],
        { type: 'seen', conversation_id: id },
      ).catch((err) => request.log.error(err));
    } else {
      const ids = result.participants
        .filter((p) => p.start_seq !== null || p.user_id === auth.userId || cmd.action === 'settings')
        .map((p) => p.user_id);
      if (cmd.action === 'invite') ids.push(...cmd.users);
      if (cmd.action === 'remove') ids.push(cmd.user_id);
      await notify(request, result.creator, id, ids);
    }
    return reply.code(204).send();
  });
  app.delete(path, { config, schema: { params } }, async (request, reply) => {
    const auth = requireCreator(request);
    const id = request.params.groupId;
    const group = await db.$transaction(async (tx) => {
      const { group, admin } = await openGroup(tx, auth, id, true);
      if (!admin) throw notFound();
      await tx.inbox_groups.delete({ where: { id } });
      return group;
    });
    await notify(
      request,
      group.creator,
      id,
      group.participants.map((p) => p.user_id),
    );
    return reply.code(204).send();
  });
}
