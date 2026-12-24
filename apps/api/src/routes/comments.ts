import { COMMENT_MAX, REACTIONS } from '@aera/core/page';
import { rulesOf } from '@aera/core/sales-rules';
import type { creators, posts } from '@aera/db';
import type { FastifyRequest } from 'fastify';
import { z } from 'zod';
import { commentInclude, commentViews, visibleComments, type CommentViewer } from '../lib/comments';
import { page, pageArgs, pageQuery } from '../lib/pagination';
import { invalidField, notFound, Problem } from '../lib/problem';
import { hasPaid } from '../lib/post-rules';
import { rateLimit } from '../lib/rate-limit';
import { requireFlag } from '../lib/platform';
import { actsFor, requireAuth, requireCreator } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const postParams = z.object({ postId: z.uuid() });
const commentParams = z.object({ commentId: z.uuid() });
const text = z.string().trim().min(1).max(COMMENT_MAX);
const emoji = z.enum(REACTIONS);
/** Schreiben geht auch von der Adresse des Creators aus. */
const write = { access: 'user', fromPages: true } as const;

/** Kommentare und Reaktionen (I-7), nur für Leute mit Zugang zum Beitrag. */
export async function commentRoutes(app: App) {
  const { db, redis, env, sendReplyEmail, sendPush } = app.ctx;

  async function openPost(request: FastifyRequest, id: string) {
    const userId = request.auth?.userId ?? null;
    const [access] = await db.$queryRaw<{ ok: boolean }[]>`
      select can_access(${userId}::uuid, 'post', ${id}::uuid) as ok`;
    const post = await db.posts.findFirst({ where: { id, deleted_at: null }, include: { creators: true } });
    if (!post) throw notFound();
    const moderator = actsFor(request.auth, post.creator_id, ['moderation']);
    // Wer im Team moderiert, braucht keinen eigenen Zugang. Entwürfe bleiben ihm verborgen.
    if (!access?.ok && !(moderator && ['published', 'archived'].includes(post.status))) throw notFound();
    // Gäste lesen mit, zum Mitreden braucht es ein Konto mit bestätigter E-Mail.
    const viewer = {
      userId: request.auth?.isGuest ? null : userId,
      moderator,
    };
    return { post, creator: post.creators, viewer };
  }
  const requireComments = (post: posts) => {
    if (!post.comments_enabled)
      throw new Problem(409, 'comments_closed', 'Zu diesem Beitrag gibt es keine Kommentare');
  };

  /** Auf Wunsch des Creators schreiben nur, die den Beitrag bezahlt haben (V-14). Mitlesen dürfen alle. */
  const mayTalk = async (post: posts, { userId, moderator }: CommentViewer) =>
    moderator || !rulesOf(post).comments_buyers_only || hasPaid(db, post.id, userId);

  /** Kommentar samt Beitrag. Eine Antwort gibt es nur, solange auch der Kommentar darüber zu sehen ist. */
  async function openComment(request: FastifyRequest) {
    const { commentId } = request.params as z.infer<typeof commentParams>;
    const known = await db.comments.findUnique({ where: { id: commentId }, select: { post_id: true } });
    if (!known) throw notFound();
    const open = await openPost(request, known.post_id);
    const visible = visibleComments(open.viewer);
    const comment = await db.comments.findFirst({
      where: { id: commentId, ...visible, AND: { OR: [{ parent_id: null }, { comments: visible }] } },
    });
    if (!comment) throw notFound();
    return { ...open, comment };
  }

  async function view(id: string, creator: creators, viewer: CommentViewer) {
    const row = await db.comments.findUniqueOrThrow({ where: { id }, include: commentInclude });
    return (await commentViews(db, env, creator, [row], viewer))[0];
  }

  /** Eine Seite zählt Kommentare der obersten Ebene; ihre Antworten folgen jeweils direkt darauf, älteste zuerst. */
  app.get(
    '/posts/:postId/comments',
    { schema: { params: postParams, querystring: pageQuery } },
    async (request) => {
      const { post, creator, viewer } = await openPost(request, request.params.postId);
      const user =
        viewer.userId && !viewer.moderator
          ? await db.users.findUnique({ where: { id: viewer.userId }, select: { display_name: true } })
          : null;
      const extra = {
        viewer: {
          role: viewer.moderator ? 'creator' : viewer.userId ? 'fan' : 'visitor',
          needs_name: user !== null && user.display_name === null,
          may_write: await mayTalk(post, viewer),
        },
      };
      if (!post.comments_enabled) return { items: [], next_cursor: null, ...extra };
      const { cursor, limit } = request.query;
      const { where, ...args } = pageArgs(request.query);
      const base = { ...visibleComments(viewer), post_id: post.id, parent_id: null };
      const [rows, pinned] = await Promise.all([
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
        ...extra,
      };
    },
  );

  /** Alle Kommentare der eigenen Beiträge für die Moderation im Studio (ST-9), der neuste zuerst. */
  app.get(
    '/comments',
    {
      config: { access: 'user', team: ['moderation'] },
      schema: { querystring: pageQuery.extend({ filter: z.enum(['all', 'hidden']).default('all') }) },
    },
    async (request) => {
      const { creatorId, userId } = requireCreator(request);
      const viewer = { userId, moderator: true };
      const { where, ...args } = pageArgs(request.query);
      const visible = visibleComments(viewer);
      const [creator, rows] = await Promise.all([
        db.creators.findUniqueOrThrow({ where: { id: creatorId } }),
        db.comments.findMany({
          where: {
            ...where,
            ...visible,
            creator_id: creatorId,
            ...(request.query.filter === 'hidden' && { status: 'hidden' }),
            posts: { deleted_at: null, status: { in: ['published', 'archived'] } },
            AND: { OR: [{ parent_id: null }, { comments: visible }] },
          },
          include: { ...commentInclude, posts: { select: { id: true, title: true, slug: true } } },
          ...args,
        }),
      ]);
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
        body: z.strictObject({
          body: text,
          parent_id: z.uuid().optional(),
          author_name: z.string().trim().min(1).max(80).optional(),
        }),
      },
    },
    async (request, reply) => {
      await requireFlag(db, 'comments');
      const { userId } = requireAuth(request);
      const { body, parent_id, author_name } = request.body;
      const { post, creator, viewer } = await openPost(request, request.params.postId);
      requireComments(post);
      if (!(await mayTalk(post, viewer)))
        throw new Problem(403, 'comments_buyers_only', 'Hier reden nur Käufer mit');
      await rateLimit(redis, `comment:${userId}`, 10, 60);
      let parent: string | null = null;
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
        // Es gibt nur eine Ebene: Wer auf eine Antwort antwortet, antwortet im selben Gespräch.
        parent = target.parent_id ?? target.id;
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
      const { id } = await db.comments.create({
        data: {
          creator_id: creator.id,
          post_id: post.id,
          user_id: userId,
          parent_id: parent,
          body,
          by_team: viewer.moderator && creator.owner_user_id !== userId,
        },
      });
      if (notify) {
        // Der Kommentar steht. Fällt die Warteschlange aus, fehlt nur der Hinweis dazu.
        await Promise.all([
          sendReplyEmail({ id, user_id: notify }),
          sendPush({ kind: 'comment_reply', id, user_id: notify }),
        ]).catch((err) => request.log.error({ err, comment: id }, 'Antwort liess sich nicht melden'));
      }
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
      if (body !== undefined && comment.user_id !== viewer.userId)
        throw new Problem(403, 'forbidden', 'Nur eigene Kommentare lassen sich ändern');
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
            ...(hidden && { pinned_at: null }),
          },
        });
      });
      return view(comment.id, creator, viewer);
    },
  );

  /** Der Creator verbirgt fremde Kommentare; löschen kann sie nur, wer sie geschrieben hat. */
  app.delete(
    '/comments/:commentId',
    { config: write, schema: { params: commentParams } },
    async (request, reply) => {
      const { comment, viewer } = await openComment(request);
      if (comment.user_id !== viewer.userId)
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
    /** Eigene Reaktion und der Beitrag, zu dem sie gehört. */
    const open = async (request: FastifyRequest) => {
      const user_id = requireAuth(request).userId;
      if (target === 'comment_id') {
        const { comment } = await openComment(request);
        return { user_id, creator_id: comment.creator_id, comment_id: comment.id };
      }
      const { post } = await openPost(request, (request.params as z.infer<typeof postParams>).postId);
      return { user_id, creator_id: post.creator_id, post_id: post.id };
    };
    app.put(
      url,
      { config: write, schema: { params, body: z.strictObject({ emoji }) } },
      async (request, reply) => {
        const data = { ...(await open(request)), emoji: request.body.emoji };
        await db.reactions.createMany({ data, skipDuplicates: true });
        return reply.code(204).send();
      },
    );
    app.delete(
      url,
      { config: write, schema: { params, querystring: z.object({ emoji }) } },
      async (request, reply) => {
        await db.reactions.deleteMany({ where: { ...(await open(request)), emoji: request.query.emoji } });
        return reply.code(204).send();
      },
    );
  }
}
