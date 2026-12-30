import { matchFilter } from '@aera/core/forum';
import { COMMENT_MAX, COMMENT_MEDIA_MAX, COMMENT_REACTIONS, REACTIONS } from '@aera/core/page';
import { notifyUsers } from '@aera/core/realtime';
import type { creators } from '@aera/db';
import type { FastifyRequest } from 'fastify';
import { z } from 'zod';
import {
  commentCounts,
  commentInclude,
  commentViews,
  mayTalk,
  openPost,
  requireNoBan,
  requireTalk,
  visibleComments,
  type CommentViewer,
} from '../lib/comments';
import { isOwner } from '../lib/creators';
import { activeBan } from '../lib/forum';
import { requireUploads } from '../lib/forum-write';
import { page, pageArgs, pageQuery } from '../lib/pagination';
import { readable } from '../lib/posts';
import { invalidField, notFound, Problem } from '../lib/problem';
import { rateLimit } from '../lib/rate-limit';
import { requireFlag } from '../lib/platform';
import { requireAuth, requireCreator } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const postParams = z.object({ postId: z.uuid() });
const commentParams = z.object({ commentId: z.uuid() });
/** Leer nur neben einem Bild oder Video. */
const text = z.string().trim().max(COMMENT_MAX);
/** Schreiben geht auch von der Adresse des Creators aus. */
const write = { access: 'user', fromPages: true } as const;

/** Kommentare und Reaktionen (I-7), nur für Leute mit Zugang zum Beitrag. */
export async function commentRoutes(app: App) {
  const { db, redis, env, sendReplyEmail, sendPush } = app.ctx;

  /** Kommentar samt Beitrag. Eine Antwort gibt es nur, solange auch der Kommentar darüber zu sehen ist. */
  async function openComment(request: FastifyRequest) {
    const { commentId } = request.params as z.infer<typeof commentParams>;
    const known = await db.comments.findUnique({ where: { id: commentId }, select: { post_id: true } });
    if (!known) throw notFound();
    const open = await openPost(db, request, known.post_id);
    const visible = visibleComments(open.viewer);
    const comment = await db.comments.findFirst({
      where: { id: commentId, ...visible, AND: { OR: [{ parent_id: null }, { comments: visible }] } },
    });
    if (!comment) throw notFound();
    return { ...open, comment };
  }

  /** Wortfilter der Seite (FO-14). Ergibt den Stand, mit dem der Text erscheint; Gesperrtes kommt gar nicht hinein. */
  async function judge(creator_id: string, body: string, { moderator }: CommentViewer) {
    if (moderator || !body) return 'visible';
    const hit = matchFilter(body, await db.word_filters.findMany({ where: { creator_id } }));
    if (hit === 'block') throw invalidField('body', 'word_blocked', 'Der Text enthält ein gesperrtes Wort');
    return hit === 'hold' ? 'hidden' : 'visible';
  }

  async function view(id: string, creator: creators, viewer: CommentViewer) {
    const row = await db.comments.findUniqueOrThrow({ where: { id }, include: commentInclude });
    return (await commentViews(db, env, creator, [row], viewer))[0];
  }

  /**
   * Mitteilung an den Creator (I-7), ausser er hat sie abgestellt. Bei einer Antwort auf seinen eigenen Kommentar
   * kommt aufs Gerät schon die Meldung dazu. Fällt etwas aus, steht der Kommentar trotzdem.
   */
  async function tellCreator(request: FastifyRequest, creator: creators, comment: string, answered: boolean) {
    const { owner_user_id: owner } = creator;
    try {
      const [notice] = await db.$queryRaw<{ id: string }[]>`
        insert into community_notices (creator_id, user_id, kind, actor_user_id, post_comment_id)
        select m.creator_id, ${owner}::uuid, 'post_comment', m.user_id, m.id from comments m
        where m.id = ${comment}::uuid and coalesce((
          select n.push_enabled from notification_prefs n
          where n.user_id = ${owner}::uuid and n.kind = 'post_comment'
            and (n.creator_id = m.creator_id or n.creator_id is null)
          order by n.creator_id nulls last limit 1), true)
        returning id`;
      if (!notice) return;
      await notifyUsers(redis, [owner], { type: 'community' });
      if (!answered) await sendPush({ kind: 'post_comment', id: notice.id });
    } catch (err) {
      request.log.error({ err, comment }, 'Kommentar liess sich dem Creator nicht melden');
    }
  }

  /** Eine Seite zählt Kommentare der obersten Ebene; ihre Antworten folgen jeweils direkt darauf, älteste zuerst. */
  app.get(
    '/posts/:postId/comments',
    {
      schema: {
        params: postParams,
        querystring: pageQuery.extend({
          preview_as: z.enum(['visitor', 'follower', 'tier']).optional(),
          tier_id: z.uuid().optional(),
        }),
      },
    },
    async (request) => {
      const { post, creator, viewer: actual } = await openPost(db, request, request.params.postId);
      const { preview_as, tier_id } = request.query;
      if (preview_as) {
        if (
          !isOwner(request.auth, creator.id) ||
          creator.status === 'suspended' ||
          post.status !== 'published'
        )
          throw notFound();
        if (
          preview_as === 'tier' &&
          (!tier_id || !(await db.tiers.count({ where: { id: tier_id, creator_id: creator.id } })))
        )
          throw notFound();
        const rules = await db.post_access_rules.findMany({ where: { post_id: post.id } });
        const access = await readable(
          db,
          creator,
          [{ id: post.id, post_access_rules: rules }],
          preview_as === 'tier' ? { kind: 'tier', tierId: tier_id! } : { kind: preview_as },
        );
        if (!access.has(post.id)) throw notFound();
      }
      // Die Rollenansicht erhält weder verborgene Kommentare noch Moderationsrechte.
      const viewer = preview_as ? { moderator: false, userId: null } : actual;
      const [user, ban, allowed] = await Promise.all([
        viewer.userId && !viewer.moderator
          ? db.users.findUnique({ where: { id: viewer.userId }, select: { display_name: true } })
          : null,
        viewer.moderator ? null : activeBan(db, creator.id, viewer.userId),
        preview_as ? false : mayTalk(db, post, viewer),
      ]);
      const extra = {
        viewer: {
          role: viewer.moderator
            ? 'creator'
            : viewer.userId || preview_as === 'follower' || preview_as === 'tier'
              ? 'fan'
              : 'visitor',
          needs_name: user !== null && user.display_name === null,
          may_write: allowed && !ban,
          ban: ban && { kind: ban.kind, reason: ban.reason, ends_at: ban.ends_at },
        },
        enabled: post.comments_enabled,
      };
      if (!post.comments_enabled) return { items: [], next_cursor: null, ...extra };
      const { cursor, limit } = request.query;
      const { where, ...args } = pageArgs(request.query);
      const base = { ...visibleComments(viewer), post_id: post.id, parent_id: null };
      const [rows, pinned, totals] = await Promise.all([
        db.comments.findMany({
          where: { ...base, ...where, pinned_at: null },
          include: commentInclude,
          ...args,
        }),
        cursor
          ? []
          : db.comments.findMany({
              where: { ...base, pinned_at: { not: null } },
              include: commentInclude,
              orderBy: { pinned_at: 'desc' },
            }),
        // Beim Wiedereinschalten fehlt der Stand im Beitrag. Die Moderation sieht auch
        // verborgene Einträge und die erste Seite umfasst nicht alle Gespräche.
        viewer.moderator && !cursor ? commentCounts(db, [post.id]) : null,
      ]);
      const list = page(rows, limit, (row) => row);
      const top = [...pinned, ...list.items];
      const replies = await db.comments.findMany({
        where: { ...visibleComments(viewer), parent_id: { in: top.map((row) => row.id) } },
        include: commentInclude,
        orderBy: { id: 'asc' },
      });
      const all = top.flatMap((row) => [row, ...replies.filter((reply) => reply.parent_id === row.id)]);
      return {
        items: await commentViews(db, env, creator, all, viewer),
        next_cursor: list.next_cursor,
        ...(totals && { total: totals.get(post.id) ?? 0 }),
        ...extra,
      };
    },
  );

  /** Schaltet das Kommentieren unter einem Beitrag aus oder ein. Was schon dasteht, ist danach wieder da. */
  app.patch(
    '/posts/:postId/comments',
    { config: write, schema: { params: postParams, body: z.strictObject({ enabled: z.boolean() }) } },
    async (request, reply) => {
      const { post, viewer } = await openPost(db, request, request.params.postId);
      if (!viewer.moderator) throw new Problem(403, 'forbidden', 'Das kann nur der Creator');
      await db.posts.update({
        where: { id: post.id },
        data: { comments_enabled: request.body.enabled },
      });
      return reply.code(204).send();
    },
  );

  /** Ein einzelner Kommentar, etwa um zu sehen, ob sein Video bereit ist. */
  app.get('/comments/:commentId', { schema: { params: commentParams } }, async (request) => {
    const { comment, post, creator, viewer } = await openComment(request);
    if (!post.comments_enabled && !viewer.moderator) throw notFound();
    return view(comment.id, creator, viewer);
  });

  /** Alle Kommentare der eigenen Beiträge für die Moderation im Studio (ST-9), der neuste zuerst. */
  app.get(
    '/comments',
    {
      config: { access: 'user', team: ['moderation'] },
      schema: { querystring: pageQuery.extend({ filter: z.enum(['all', 'open', 'hidden']).default('all') }) },
    },
    async (request) => {
      const { creatorId, userId } = requireCreator(request);
      const viewer = { userId, moderator: true };
      const { where, ...args } = pageArgs(request.query);
      const visible = visibleComments(viewer);
      const { filter } = request.query;
      const creator = await db.creators.findUniqueOrThrow({ where: { id: creatorId } });
      const byPage = { OR: [{ by_team: true }, { user_id: creator.owner_user_id }] };
      /** Neue Kommentare, zu denen die Seite noch nichts gesagt hat. */
      const open = {
        parent_id: null,
        status: 'visible',
        NOT: byPage,
        other_comments: { none: { ...byPage, status: 'visible', deleted_at: null } },
      };
      const rows = await db.comments.findMany({
        where: {
          ...where,
          ...visible,
          creator_id: creatorId,
          ...(filter === 'hidden' && { status: 'hidden' }),
          ...(filter === 'open' && open),
          posts: { deleted_at: null, status: { in: ['published', 'archived'] } },
          AND: { OR: [{ parent_id: null }, { comments: visible }] },
        },
        include: {
          ...commentInclude,
          posts: { select: { id: true, title: true, slug: true, comments_enabled: true } },
        },
        ...args,
      });
      const list = page(rows, request.query.limit, (row) => row);
      const views = await commentViews(db, env, creator, list.items, viewer);
      return {
        items: views.map((comment, i) => ({ comment, post: list.items[i]!.posts })),
        next_cursor: list.next_cursor,
      };
    },
  );

  app.post(
    '/posts/:postId/comments',
    {
      config: write,
      schema: {
        params: postParams,
        body: z
          .strictObject({
            body: text,
            parent_id: z.uuid().optional(),
            media_ids: z.array(z.uuid()).max(COMMENT_MEDIA_MAX).default([]),
            author_name: z.string().trim().min(1).max(80).optional(),
          })
          .refine(({ body, media_ids }) => body || media_ids.length, {
            message: 'Es fehlt ein Text oder ein Bild',
            path: ['body'],
          })
          .refine(({ media_ids }) => new Set(media_ids).size === media_ids.length, {
            message: 'Jede Datei nur einmal',
            path: ['media_ids'],
          }),
      },
    },
    async (request, reply) => {
      await requireFlag(db, 'comments');
      const { userId } = requireAuth(request);
      const { body, parent_id, media_ids, author_name } = request.body;
      const { post, creator, viewer } = await openPost(db, request, request.params.postId);
      await requireTalk(db, post, viewer);
      await rateLimit(redis, `comment:${userId}`, 10, 60);
      if (media_ids.length) await requireUploads(db, userId, media_ids, 'image', 'video');
      const status = await judge(creator.id, body, viewer);
      let parent: string | null = null;
      let reply_to_id: string | null = null;
      let notify: string | null = null;
      if (parent_id) {
        const visible = visibleComments(viewer);
        const target = await db.comments.findFirst({
          where: {
            id: parent_id,
            post_id: post.id,
            ...visible,
            AND: { OR: [{ parent_id: null }, { comments: visible }] },
          },
        });
        if (!target) throw invalidField('parent_id', 'not_found', 'Diesen Kommentar gibt es nicht mehr');
        // Es gibt nur eine Ebene: Wer auf eine Antwort antwortet, antwortet im selben Gespräch, und dabei steht, wem.
        parent = target.parent_id ?? target.id;
        if (target.parent_id) reply_to_id = target.id;
        const byPage = target.by_team || target.user_id === creator.owner_user_id;
        // Was das Team geschrieben hat, gehört zur Seite. Antwortet sie sich selbst, braucht es keine E-Mail.
        const writer = byPage ? creator.owner_user_id : target.user_id;
        if (writer !== userId && !(byPage && viewer.moderator)) notify = writer;
      }
      // Ein Name steht bei jedem Kommentar. Die eigene Seite des Creators hat schon einen.
      if (!viewer.moderator) {
        if (author_name)
          await db.users.updateMany({
            where: { id: userId, display_name: null },
            data: { display_name: author_name },
          });
        const named = await db.users.count({ where: { id: userId, display_name: { not: null } } });
        if (!named) throw invalidField('author_name', 'missing', 'Zum Kommentieren braucht es einen Namen');
      }
      const by_team = viewer.moderator && creator.owner_user_id !== userId;
      const id = await db.$transaction(async (tx) => {
        const row = await tx.comments.create({
          data: {
            creator_id: creator.id,
            post_id: post.id,
            user_id: userId,
            parent_id: parent,
            reply_to_id,
            body,
            status,
            by_team,
          },
        });
        await tx.comment_media.createMany({
          data: media_ids.map((media_id, position) => ({
            creator_id: creator.id,
            comment_id: row.id,
            media_id,
            position,
          })),
        });
        // Was das Team im Namen der Seite zeigt, bleibt, auch wenn das Mitglied sein Konto löscht.
        if (by_team)
          await tx.media_assets.updateMany({
            where: { id: { in: media_ids } },
            data: { uploaded_by: creator.owner_user_id },
          });
        return row.id;
      });
      if (notify) {
        // Der Kommentar steht. Fällt die Warteschlange aus, fehlt nur der Hinweis dazu.
        await Promise.all([
          sendReplyEmail({ id, user_id: notify }),
          sendPush({ kind: 'comment_reply', id, user_id: notify }),
        ]).catch((err) => request.log.error({ err, comment: id }, 'Antwort liess sich nicht melden'));
      }
      if (!viewer.moderator) await tellCreator(request, creator, id, notify === creator.owner_user_id);
      return reply.code(201).send(await view(id, creator, viewer));
    },
  );

  app.patch(
    '/comments/:commentId',
    {
      config: write,
      schema: {
        params: commentParams,
        body: z.strictObject({
          body: text.optional(),
          pinned: z.boolean().optional(),
          hidden: z.boolean().optional(),
        }),
      },
    },
    async (request) => {
      const { comment, post, creator, viewer } = await openComment(request);
      const { body, pinned, hidden } = request.body;
      const now = new Date();
      if (body !== undefined) {
        if (comment.user_id !== viewer.userId)
          throw new Problem(403, 'forbidden', 'Nur eigene Kommentare lassen sich ändern');
        await requireNoBan(db, creator.id, viewer);
        if (!body && !(await db.comment_media.count({ where: { comment_id: comment.id } })))
          throw invalidField('body', 'missing', 'Es fehlt ein Text');
      }
      const held = body !== undefined && (await judge(creator.id, body, viewer)) === 'hidden';
      if ((pinned !== undefined || hidden !== undefined) && !viewer.moderator)
        throw new Problem(403, 'forbidden', 'Das kann nur der Creator');
      if (pinned && (comment.parent_id || (hidden ?? comment.status === 'hidden')))
        throw invalidField('pinned', 'unsupported', 'Antworten und Verborgenes lassen sich nicht anpinnen');
      await db.$transaction(async (tx) => {
        // Wie bei Beiträgen ist höchstens einer angepinnt.
        if (pinned)
          await tx.comments.updateMany({
            where: { post_id: post.id, pinned_at: { not: null } },
            data: { pinned_at: null },
          });
        await tx.comments.update({
          where: { id: comment.id },
          data: {
            ...(body !== undefined && body !== comment.body && { body, edited_at: now }),
            ...(pinned !== undefined && { pinned_at: pinned ? now : null }),
            ...(hidden !== undefined && { status: hidden ? 'hidden' : 'visible' }),
            ...(held && { status: 'hidden' }),
            ...((hidden || held) && { pinned_at: null }),
          },
        });
      });
      return view(comment.id, creator, viewer);
    },
  );

  /** Löschen kann, wer es geschrieben hat, und der Creator jeden Kommentar unter seinen Beiträgen. */
  app.delete(
    '/comments/:commentId',
    { config: write, schema: { params: commentParams } },
    async (request, reply) => {
      const { comment, viewer } = await openComment(request);
      if (comment.user_id !== viewer.userId && !viewer.moderator)
        throw new Problem(403, 'forbidden', 'Nur eigene Kommentare lassen sich löschen');
      await db.comments.update({
        where: { id: comment.id },
        data: { deleted_at: new Date(), pinned_at: null },
      });
      return reply.code(204).send();
    },
  );

  for (const target of ['post_id', 'comment_id'] as const) {
    const url = target === 'post_id' ? '/posts/:postId/reaction' : '/comments/:commentId/reaction';
    const params = target === 'post_id' ? postParams : commentParams;
    const emoji = z.enum(target === 'post_id' ? REACTIONS : COMMENT_REACTIONS);
    /** Eigene Reaktion und der Beitrag, zu dem sie gehört. */
    const open = async (request: FastifyRequest) => {
      const user_id = requireAuth(request).userId;
      if (target === 'comment_id') {
        const { comment, viewer } = await openComment(request);
        return { viewer, data: { user_id, creator_id: comment.creator_id, comment_id: comment.id } };
      }
      const { postId } = request.params as z.infer<typeof postParams>;
      const { post, viewer } = await openPost(db, request, postId);
      return { viewer, data: { user_id, creator_id: post.creator_id, post_id: post.id } };
    };
    app.put(
      url,
      { config: write, schema: { params, body: z.strictObject({ emoji }) } },
      async (request, reply) => {
        const { data, viewer } = await open(request);
        await requireNoBan(db, data.creator_id, viewer);
        await db.reactions.createMany({
          data: { ...data, emoji: request.body.emoji },
          skipDuplicates: true,
        });
        return reply.code(204).send();
      },
    );
    app.delete(
      url,
      { config: write, schema: { params, querystring: z.object({ emoji }) } },
      async (request, reply) => {
        const { data } = await open(request);
        await db.reactions.deleteMany({ where: { ...data, emoji: request.query.emoji } });
        return reply.code(204).send();
      },
    );
  }
}
