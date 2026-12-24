import { CHAT_IMAGES_MAX, CHAT_REACTIONS } from '@aera/core/forum';
import { Prisma } from '@aera/db';
import type { FastifyRequest } from 'fastify';
import { z } from 'zod';
import { chatMessageViews } from '../lib/chat';
import { findPublicCreator } from '../lib/creators';
import {
  activeBan,
  authorViews,
  forumRights,
  moderates,
  openForum,
  plainText,
  seesComment,
  forumViewer,
} from '../lib/forum';
import {
  announce,
  chatChanged,
  checkMentions,
  deliverNotices,
  forumBlocks,
  joinForum,
  judge,
  pace,
  requireChatText,
  requireName,
  requireRight,
  requireUploads,
} from '../lib/forum-write';
import { requireFlag } from '../lib/platform';
import { invalidField, notFound, Problem } from '../lib/problem';
import { rateLimit } from '../lib/rate-limit';
import { requireAuth } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const write = { access: 'user', fromPages: true } as const;
const params = z.object({ forumId: z.uuid() });
const messageParams = params.extend({ messageId: z.uuid() });

/** Kanäle in Echtzeit und das Profil der Mitglieder (C-1, C-2, C-4). Einrichten lassen sie sich über `/forums`. */
export async function chatRoutes(app: App) {
  const { db, env, redis } = app.ctx;

  async function openChat(request: FastifyRequest, id: string) {
    const open = await openForum(db, request, { id });
    if (open.forum.kind !== 'chat') throw notFound();
    const rights = (await forumRights(db, open.viewer, [id])).get(id);
    if (!rights?.read) throw new Problem(403, 'forum_locked', 'Dieser Kanal ist gesperrt');
    const thread = await db.forum_threads.findFirstOrThrow({ where: { forum_id: id, type: 'chat' } });
    // Was die Plattform gesperrt hat, bleibt zu.
    if (thread.status === 'blocked') throw notFound();
    return { ...open, thread };
  }

  /**
   * Nachrichten in der Reihenfolge, in der sie kamen. Ohne Angabe die neusten; `before` führt zurück, `from` beginnt
   * bei einer bestimmten Nachricht. Mit `parent_id` die Unterhaltung darunter.
   */
  app.get(
    '/chats/:forumId/messages',
    {
      schema: {
        params,
        querystring: z.object({
          parent_id: z.uuid().optional(),
          before: z.uuid().optional(),
          from: z.uuid().optional(),
          limit: z.coerce.number().int().min(1).max(100).default(50),
        }),
      },
    },
    async (request) => {
      const { creator, thread, viewer } = await openChat(request, request.params.forumId);
      const { parent_id = null, before, from, limit } = request.query;
      const ids = await db.$queryRaw<{ id: string }[]>`
        select c.id from forum_comments c
        where c.thread_id = ${thread.id}::uuid and c.parent_id is not distinct from ${parent_id}::uuid
          and ((c.deleted_at is null and (c.status = 'visible'
              or c.status in ('pending', 'removed') and (${moderates(viewer)} or c.user_id = ${viewer.userId}::uuid)))
            or exists (select 1 from forum_comments d where d.parent_id = c.id and d.status = 'visible' and d.deleted_at is null))
          ${before ? Prisma.sql`and c.id < ${before}::uuid` : Prisma.empty}
          ${from ? Prisma.sql`and c.id >= ${from}::uuid` : Prisma.empty}
        order by c.id ${from ? Prisma.sql`asc` : Prisma.sql`desc`} limit ${limit + 1}`;
      const more = ids.length > limit;
      const rows = await db.forum_comments.findMany({
        where: { id: { in: ids.slice(0, limit).map(({ id }) => id) } },
        orderBy: { id: 'asc' },
      });
      return { items: await chatMessageViews(db, env, creator, rows, viewer), more };
    },
  );

  async function openMessage(request: FastifyRequest) {
    const { forumId, messageId } = request.params as z.infer<typeof messageParams>;
    const open = await openChat(request, forumId);
    const message = await db.forum_comments.findFirst({
      where: { id: messageId, thread_id: open.thread.id },
    });
    if (!message) throw notFound();
    return { ...open, message };
  }

  /** Eine Nachricht, nachdem sie sich geändert hat. */
  app.get('/chats/:forumId/messages/:messageId', { schema: { params: messageParams } }, async (request) => {
    const { creator, viewer, message } = await openMessage(request);
    const [view] = await chatMessageViews(db, env, creator, [message], viewer);
    if (!seesComment(viewer, message) && !view!.reply_count) throw notFound();
    return view;
  });

  app.post(
    '/chats/:forumId/messages',
    {
      config: write,
      schema: {
        params,
        body: z
          .strictObject({
            blocks: forumBlocks.default([]),
            media_ids: z
              .array(z.uuid())
              .max(CHAT_IMAGES_MAX)
              .refine((ids) => new Set(ids).size === ids.length, 'Jedes Bild einmal')
              .default([]),
            parent_id: z.uuid().nullable().optional(),
            author_name: z.string().trim().min(1).max(80).optional(),
          })
          .refine((body) => plainText(body.blocks).trim() || body.media_ids.length, {
            path: ['blocks'],
            message: 'Die Nachricht ist leer',
          }),
      },
    },
    async (request, reply) => {
      await requireFlag(db, 'comments');
      const { userId: user_id } = requireAuth(request);
      const { forum, creator, thread, viewer } = await openChat(request, request.params.forumId);
      await requireRight(db, forum, viewer, 'comment');
      const { media_ids, parent_id, author_name } = request.body;
      requireChatText(request.body.blocks);
      if (parent_id) {
        const parent = await db.forum_comments.findFirst({
          where: {
            id: parent_id,
            thread_id: thread.id,
            parent_id: null,
            status: 'visible',
            deleted_at: null,
          },
        });
        if (!parent) throw invalidField('parent_id', 'not_found', 'Diese Nachricht gibt es nicht mehr');
      }
      if (media_ids.length) await requireUploads(db, user_id, media_ids, 'image');
      const blocks = await checkMentions(db, creator, forum.id, request.body.blocks);
      const status = await judge(db, forum, viewer, { kind: 'comment', blocks });
      await requireName(db, viewer, author_name);
      await pace(app.ctx, forum, viewer);
      const { row, notices } = await db.$transaction(async (tx) => {
        const [{ id } = { id: '' }] = await tx.$queryRaw<{ id: string }[]>`select uuid_v7() as id`;
        const row = await tx.forum_comments.create({
          data: {
            id,
            creator_id: creator.id,
            forum_id: forum.id,
            thread_id: thread.id,
            user_id,
            parent_id,
            path: parent_id ? [parent_id, id] : [id],
            blocks,
            search_text: plainText(blocks),
            status,
          },
        });
        await tx.forum_comment_media.createMany({
          data: media_ids.map((media_id, position) => ({
            creator_id: creator.id,
            comment_id: id,
            media_id,
            position,
          })),
        });
        await joinForum(tx, { creator_id: creator.id, forum_id: forum.id, user_id }, status === 'visible');
        const entry = { thread_id: thread.id, comment_id: id, user_id, blocks };
        return { row, notices: status === 'visible' ? await announce(tx, entry) : [] };
      });
      await chatChanged(app.ctx, request, forum, row);
      await deliverNotices(app.ctx, request, notices);
      return reply.code(201).send((await chatMessageViews(db, env, creator, [row], viewer))[0]);
    },
  );

  app.put(
    '/chats/:forumId/messages/:messageId/reactions',
    {
      config: write,
      schema: {
        params: messageParams,
        body: z.strictObject({ emoji: z.enum(CHAT_REACTIONS), on: z.boolean() }),
      },
    },
    async (request) => {
      const { userId: user_id } = requireAuth(request);
      const { forum, creator, viewer, message } = await openMessage(request);
      if (message.status !== 'visible' || message.deleted_at) throw notFound();
      await requireRight(db, forum, viewer, 'comment');
      await rateLimit(redis, `chat-reaction:${user_id}`, 60, 60);
      const { emoji, on } = request.body;
      const data = { comment_id: message.id, user_id, emoji };
      if (on) await db.forum_reactions.createMany({ data, skipDuplicates: true });
      else await db.forum_reactions.deleteMany({ where: data });
      await chatChanged(app.ctx, request, forum, message);
      return (await chatMessageViews(db, env, creator, [message], viewer))[0];
    },
  );

  /** Merkt sich, dass die Person den Kanal bis jetzt gesehen hat. */
  app.put('/chats/:forumId/read', { config: write, schema: { params } }, async (request, reply) => {
    const { userId: user_id } = requireAuth(request);
    const { forum } = await openChat(request, request.params.forumId);
    const read_at = new Date();
    await db.chat_reads.upsert({
      where: { forum_id_user_id: { forum_id: forum.id, user_id } },
      create: { forum_id: forum.id, user_id, read_at },
      update: { read_at },
    });
    return reply.code(204).send();
  });

  /** Profil eines Mitglieds mit Abzeichen für Stufe und Dauer (C-4). Nur für Personen, die hier geschrieben haben. */
  app.get(
    '/creators/:handle/community/members/:userId',
    {
      config: { access: 'user' },
      schema: { params: z.object({ handle: z.string().max(60), userId: z.uuid() }) },
    },
    async (request) => {
      const creator = await findPublicCreator(db, request.params.handle);
      const viewer = await forumViewer(db, request, creator.id);
      const { userId: user_id } = request.params;
      const joined = await db.forum_members.findMany({
        where: { creator_id: creator.id, user_id, users: { status: 'active' }, forums: { deleted_at: null } },
        include: { forum_flairs: true, forums: true },
        orderBy: { created_at: 'asc' },
      });
      // Wer selbst nichts davon lesen darf, erfährt auch nicht, wer dort schreibt.
      const rights = await forumRights(
        db,
        viewer,
        joined.map((member) => member.forum_id),
      );
      const members = joined.filter((member) => rights.get(member.forum_id)?.read);
      if (!members.length) throw notFound();
      const authorOf = await authorViews(db, env, creator, members.slice(0, 1));
      const visible = {
        user_id,
        forum_id: { in: members.map((member) => member.forum_id) },
        status: 'visible',
        deleted_at: null,
      };
      const [threads, comments, ban] = await Promise.all([
        db.forum_threads.count({ where: { ...visible, type: { not: 'chat' } } }),
        db.forum_comments.count({ where: visible }),
        moderates(viewer) ? activeBan(db, creator.id, user_id) : null,
      ]);
      const { flair: _flair, ...person } = authorOf(members[0]!);
      return {
        ...person,
        reputation: members.reduce((sum, member) => sum + member.reputation, 0),
        since: members[0]!.created_at,
        entry_count: threads + comments,
        flairs: members.flatMap(({ forum_flairs: flair, forums }) =>
          flair ? [{ forum: forums.name, label: flair.label, color: flair.color }] : [],
        ),
        ban: ban && { id: ban.id, kind: ban.kind, reason: ban.reason, ends_at: ban.ends_at },
      };
    },
  );
}
