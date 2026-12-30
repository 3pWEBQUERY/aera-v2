import {
  COMMENT_SORTS,
  FORUM_ALERTS,
  THREAD_IMAGES_MAX,
  THREAD_PERIODS,
  THREAD_SORTS,
  THREAD_TITLE_MAX,
  THREADS_PINNED_MAX,
  TREE_DEPTH,
  TREE_DEPTH_MAX,
} from '@aera/core/forum';
import { toSlug } from '@aera/core/page';
import { answerQuestion } from '@aera/db/forum';
import { POLL_OPTION_MAX, POLL_OPTIONS_MAX } from '@aera/core/uploads';
import { Prisma, type DbLike } from '@aera/db';
import type { FastifyRequest } from 'fastify';
import { z } from 'zod';
import { findPublicCreator, isOwner } from '../lib/creators';
import {
  canOpenThread,
  commentTreeViews,
  excerptOf,
  forumInclude,
  forumRights,
  forumsOpen,
  forumViewer,
  forumViews,
  listedThreads,
  moderates,
  openForum,
  plainText,
  seesComment,
  threadRows,
  threadViews,
  viewerView,
  type CommentRow,
  type ForumRow,
  type ForumViewer,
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
  recount,
  requireChatText,
  requireName,
  requireRight,
  requireUploads,
  vote,
} from '../lib/forum-write';
import { requirePaidContact } from '../lib/inbox';
import { pageQuery } from '../lib/pagination';
import { requireFlag } from '../lib/platform';
import { invalidField, notFound, Problem } from '../lib/problem';
import { rateLimit } from '../lib/rate-limit';
import { requireOpenRound, requireUnsold, roundBody, roundTimes } from '../lib/rounds';
import { newCode } from '../lib/short-code';
import { requestPageLocale } from '../lib/users';
import { requireAuth } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const write = { access: 'user', fromPages: true } as const;
const handleParams = z.object({ handle: z.string().max(60) });
const forumParams = z.object({ forumId: z.uuid() });
const threadParams = z.object({ threadId: z.uuid() });
const commentParams = z.object({ commentId: z.uuid() });
const title = z.string().trim().min(1).max(THREAD_TITLE_MAX);
const author_name = z.string().trim().min(1).max(80).optional();

const base = {
  announcement: z.boolean().optional(),
  title,
  blocks: forumBlocks.default([]),
  flair_id: z.uuid().nullable().optional(),
  author_name,
};
const threadBody = z.discriminatedUnion('type', [
  z.strictObject({ ...base, type: z.literal('text') }),
  z.strictObject({
    ...base,
    type: z.literal('image'),
    media_ids: z
      .array(z.uuid())
      .min(1)
      .max(THREAD_IMAGES_MAX)
      .transform((ids) => [...new Set(ids)]),
  }),
  z.strictObject({ ...base, type: z.literal('video'), media_ids: z.array(z.uuid()).length(1) }),
  z.strictObject({ ...base, type: z.literal('link'), link_url: z.url({ protocol: /^https?$/ }).max(2000) }),
  z.strictObject({
    ...base,
    type: z.literal('poll'),
    poll: z.strictObject({
      options: z
        .array(z.string().trim().min(1).max(POLL_OPTION_MAX))
        .min(2)
        .max(POLL_OPTIONS_MAX)
        .refine((list) => new Set(list).size === list.length, { message: 'Antworten sind doppelt' }),
      multiple_choice: z.boolean(),
      closes_at: z.iso.datetime({ offset: true }).nullable().optional(),
    }),
  }),
  z.strictObject({ ...base, type: z.literal('post'), post_id: z.uuid() }),
  z.strictObject({ ...base, type: z.literal('questions'), round: roundBody }),
]);

/** Wert der Reihenfolge und ID der letzten Zeile. */
const cursorOf = (value: unknown, id: string) => Buffer.from(`${value}|${id}`).toString('base64url');
function readCursor(cursor: string | undefined) {
  if (cursor === undefined) return null;
  const [value = '', id] = Buffer.from(cursor, 'base64url').toString().split('|');
  if (!z.uuid().safeParse(id).success || !/^-?\d+(\.\d+)?(e[+-]?\d+)?$/.test(value))
    throw new Problem(400, 'bad_request', 'Cursor ist ungültig');
  return { value: Number(value), id: id! };
}
interface Keyed {
  id: string;
  value: number;
}
const nextCursor = (rows: Keyed[], limit: number) =>
  rows.length > limit ? cursorOf(rows[limit - 1]!.value, rows[limit - 1]!.id) : null;

const THREAD_ORDER = { hot: 't.hot', new: '0', top: 't.score', controversial: 't.controversy' };
const PERIOD_DAYS = { day: 1, week: 7, month: 30 };
/** So viele Antworten auf dieselbe Antwort stehen gleich da; für den Rest gibt es den Fortsetzungs-Link. */
const REPLIES_SHOWN = 20;

/** Themen, Antworten und Stimmen in den Foren (FO-3 bis FO-8, FO-11 bis FO-13, FO-16, FO-17, M-13). */
export async function forumThreadRoutes(app: App) {
  const { db, redis, env, fetchLinkPreview } = app.ctx;

  // ───────────────────────────── Lesen ─────────────────────────────

  /** Forum, dessen Themen diese Person wenigstens dem Titel nach sieht. */
  async function listable(request: FastifyRequest, forumId: string) {
    const open = await openForum(db, request, { id: forumId });
    if (open.forum.kind !== 'forum') throw notFound();
    const rights = (await forumRights(db, open.viewer, [forumId])).get(forumId)!;
    if (!rights.read && !open.forum.titles_public)
      throw new Problem(403, 'forum_locked', 'Dieses Forum ist gesperrt');
    return { ...open, rights };
  }

  app.get(
    '/forums/:forumId/threads',
    {
      schema: {
        params: forumParams,
        querystring: pageQuery.extend({
          sort: z.enum(THREAD_SORTS).default('hot'),
          period: z.enum(THREAD_PERIODS).default('all'),
          flair_id: z.uuid().optional(),
          view: z.literal('wall').optional(),
        }),
      },
    },
    async (request) => {
      const { forum, creator, viewer, rights } = await listable(request, request.params.forumId);
      const { sort, period, flair_id, limit } = request.query;
      // Auf der Pinnwand stehen nur freigegebene Themen, auch für ihre Autoren und die Moderation.
      const wall = request.query.view === 'wall';
      const after = readCursor(request.query.cursor);
      const order = Prisma.raw(THREAD_ORDER[sort]);
      const days = sort === 'top' && period !== 'all' ? PERIOD_DAYS[period] : null;
      const filter = Prisma.sql`t.forum_id = ${forum.id}::uuid and ${listedThreads(viewer)}
        ${rights.read && !wall ? Prisma.empty : Prisma.sql`and t.status = 'visible'`}
        ${flair_id ? Prisma.sql`and t.flair_id = ${flair_id}::uuid` : Prisma.empty}`;
      const [rows, pinned] = await Promise.all([
        db.$queryRaw<Keyed[]>`
          select t.id, ${order}::float8 as value from forum_threads t
          where ${filter} and t.pinned_at is null
            ${days ? Prisma.sql`and t.created_at > now() - ${days} * interval '1 day'` : Prisma.empty}
            ${sort === 'controversial' ? Prisma.sql`and t.controversy > 0` : Prisma.empty}
            ${after ? Prisma.sql`and (${order}::float8, t.id) < (${after.value}::float8, ${after.id}::uuid)` : Prisma.empty}
          order by ${order}::float8 desc, t.id desc limit ${limit + 1}`,
        after
          ? []
          : db.$queryRaw<{ id: string }[]>`
              select t.id from forum_threads t where ${filter} and t.pinned_at is not null
              order by t.pinned_at desc`,
      ]);
      const ids = [...pinned, ...rows.slice(0, limit)].map((row) => row.id);
      const threads = await threadRows(db, ids);
      const current = threads.filter(
        (row) => row.forum_id === forum.id && !row.deleted_at && (!wall || row.status === 'visible'),
      );
      return {
        items: await threadViews(db, env, creator, current, viewer, {
          readable: new Set(rights.read ? [forum.id] : []),
          locale: requestPageLocale(request),
          full: wall,
        }),
        next_cursor: nextCursor(rows, limit),
      };
    },
  );

  /** Ein Thema mit seinem Forum. Wer nicht lesen darf, sieht den Titel und das Milchglas (M-13). */
  app.get(
    '/creators/:handle/forums/:forumSlug/threads/:threadSlug',
    {
      schema: {
        params: handleParams.extend({ forumSlug: z.string().max(100), threadSlug: z.string().max(100) }),
      },
    },
    async (request) => {
      const { handle, forumSlug: slug, threadSlug } = request.params;
      const { forum, creator, viewer } = await openForum(db, request, {
        slug,
        kind: 'forum',
        creators: { handle },
      });
      const [row] = await db.$queryRaw<{ id: string }[]>`
        select t.id from forum_threads t
        where t.forum_id = ${forum.id}::uuid and t.slug = ${threadSlug} and ${listedThreads(viewer)}`;
      const [view] = await forumViews(db, env, creator, [forum], viewer);
      if (!row || (!view!.can_read && !forum.titles_public)) throw notFound();
      const rows = await threadRows(db, [row.id]);
      if (!view!.can_read && rows[0]!.status !== 'visible') throw notFound();
      const [thread] = await threadViews(db, env, creator, rows, viewer, {
        readable: new Set(view!.can_read ? [forum.id] : []),
        locale: requestPageLocale(request),
        full: true,
      });
      return { thread, forum: view, viewer: await viewerView(db, creator, viewer) };
    },
  );

  /** Suche über Themen und Antworten eines Forums oder aller, die diese Person lesen darf (FO-13), sowie die gespeicherten. */
  app.get(
    '/creators/:handle/threads',
    {
      schema: {
        params: handleParams,
        querystring: pageQuery.extend({
          query: z.string().trim().max(120).optional(),
          forum_id: z.uuid().optional(),
          saved: z.stringbool().optional(),
        }),
      },
    },
    async (request) => {
      const creator = await findPublicCreator(db, request.params.handle);
      const viewer = await forumViewer(db, request, creator.id);
      const { query, forum_id, saved, limit } = request.query;
      const after = readCursor(request.query.cursor);
      const words = query?.match(/[\p{L}\p{N}]+/gu)?.slice(0, 8) ?? [];
      const none = { items: [], next_cursor: null };
      if (!isOwner(request.auth, creator.id) && !(await forumsOpen(db, creator))) return none;
      if ((!words.length && !saved) || (saved && !viewer.userId)) return none;
      const all = await db.forums.findMany({
        where: { creator_id: creator.id, kind: 'forum', deleted_at: null, id: forum_id },
        select: { id: true },
      });
      const rights = await forumRights(
        db,
        viewer,
        all.map((f) => f.id),
      );
      const readable = [...rights.values()].filter((r) => r.read).map((r) => r.id);
      // Jedes Wort zählt ab seinem Anfang: «kamera» findet auch «Kameras».
      const search = words.map((word) => `${word}:*`).join(' & ');
      const rows = await db.$queryRaw<(Keyed & { comment_id: string | null })[]>`
        select t.id, 0::float8 as value, hit.id as comment_id from forum_threads t
        left join lateral (
          select c.id from forum_comments c
          where ${words.length > 0} and c.thread_id = t.id and c.status = 'visible' and c.deleted_at is null
            and c.search_vector @@ to_tsquery('simple', ${search})
          order by c.score desc, c.id limit 1
        ) hit on t.post_id is null or can_access(${viewer.readerId}::uuid, 'post', t.post_id)
        where t.forum_id = any(${readable}::uuid[]) and ${listedThreads(viewer)}
          ${words.length ? Prisma.sql`and (hit.id is not null or t.search_vector @@ to_tsquery('simple', ${search}))` : Prisma.empty}
          ${saved ? Prisma.sql`and exists (select 1 from forum_thread_follows s where s.thread_id = t.id and s.user_id = ${viewer.userId}::uuid and s.saved_at is not null)` : Prisma.empty}
          ${after ? Prisma.sql`and t.id < ${after.id}::uuid` : Prisma.empty}
        order by t.id desc limit ${limit + 1}`;
      const shown = rows.slice(0, limit);
      const [threads, comments] = await Promise.all([
        threadRows(
          db,
          shown.map((row) => row.id),
        ).then((found) =>
          threadViews(db, env, creator, found, viewer, {
            readable: new Set(readable),
            locale: requestPageLocale(request),
          }),
        ),
        db.forum_comments.findMany({ where: { id: { in: shown.flatMap((row) => row.comment_id ?? []) } } }),
      ]);
      return {
        items: threads.map((thread) => {
          const hit = comments.find((c) => c.thread_id === thread.id);
          return { thread, comment: hit ? { id: hit.id, excerpt: excerptOf(hit.blocks) } : null };
        }),
        next_cursor: nextCursor(rows, limit),
      };
    },
  );

  // ───────────────────────────── Schreiben ─────────────────────────────

  async function requireFlair(tx: DbLike, forum_id: string, id: string | null | undefined) {
    if (id && !(await tx.forum_flairs.count({ where: { id, forum_id, kind: 'thread' } })))
      throw invalidField('flair_id', 'not_found', 'Dieses Kennzeichen gibt es nicht');
  }

  /** Nur der Creator macht aus einem Beitrag ein Thema. Zugang und Preis bleiben beim Beitrag (FO-16). */
  async function requirePost(viewer: ForumViewer, forum: ForumRow, id: string) {
    const post =
      viewer.role === 'creator' &&
      (await db.posts.findFirst({
        where: { id, creator_id: forum.creator_id, status: 'published', deleted_at: null },
      }));
    if (!post) throw invalidField('post_id', 'not_found', 'Diesen Beitrag gibt es nicht');
    const used = await db.forum_threads.count({
      where: { forum_id: forum.id, post_id: id, deleted_at: null },
    });
    if (used) throw new Problem(409, 'already_exists', 'Diesen Beitrag gibt es in diesem Forum schon');
  }

  const threadView = async (request: FastifyRequest, id: string, viewer: ForumViewer) => {
    const rows = await threadRows(db, [id]);
    const creator = await db.creators.findUniqueOrThrow({ where: { id: rows[0]!.creator_id } });
    const [view] = await threadViews(db, env, creator, rows, viewer, {
      readable: new Set([rows[0]!.forum_id]),
      locale: requestPageLocale(request),
      full: true,
    });
    return view;
  };

  app.put(
    '/forums/:forumId/notifications',
    {
      config: write,
      schema: { params: forumParams, body: z.strictObject({ notifications: z.enum(FORUM_ALERTS) }) },
    },
    async (request, reply) => {
      const { userId: user_id } = requireAuth(request);
      const { forum, viewer } = await openForum(db, request, { id: request.params.forumId });
      if (forum.kind !== 'forum' || !viewer.userId) throw notFound();
      if (!(await forumRights(db, viewer, [forum.id])).get(forum.id)?.read) throw notFound();
      const { notifications } = request.body;
      const key = { forum_id: forum.id, user_id };
      if (notifications === 'personal') {
        await db.forum_members.updateMany({ where: key, data: { notifications } });
      } else {
        await db.forum_members.upsert({
          where: { forum_id_user_id: key },
          create: { ...key, creator_id: forum.creator_id, notifications },
          update: { notifications },
        });
      }
      return reply.code(204).send();
    },
  );

  app.post(
    '/forums/:forumId/threads',
    { config: write, schema: { params: forumParams, body: threadBody } },
    async (request, reply) => {
      await requireFlag(db, 'comments');
      const { userId } = requireAuth(request);
      const { body } = request;
      const { forum, creator, viewer } = await openForum(db, request, { id: request.params.forumId });
      if (forum.kind !== 'forum') throw notFound();
      if (body.announcement && viewer.role !== 'creator')
        throw new Problem(403, 'forbidden', 'Nur der Creator kann eine Ankündigung veröffentlichen');
      await requireRight(db, forum, viewer, 'thread');
      await requireFlair(db, forum.id, body.flair_id);
      const media = 'media_ids' in body ? body.media_ids : [];
      if (media.length) await requireUploads(db, userId, media, body.type);
      if (body.type === 'post') await requirePost(viewer, forum, body.post_id);
      if (body.type === 'poll' && body.poll.closes_at && new Date(body.poll.closes_at) <= new Date())
        throw invalidField('poll.closes_at', 'in_past', 'Das Ende liegt in der Vergangenheit');
      if (body.type === 'questions') {
        if (viewer.role !== 'creator')
          throw new Problem(403, 'forbidden', 'Eine Fragerunde eröffnet nur der Creator');
        if (body.round.prices.length) await requirePaidContact(db, creator);
      }
      const round = body.type === 'questions' ? { ...body.round, ...roundTimes(body.round) } : null;
      const link_url = body.type === 'link' ? body.link_url : null;
      const options = body.type === 'poll' ? body.poll.options : [];
      const blocks = await checkMentions(db, creator, forum.id, body.blocks);
      const status = await judge(db, forum, viewer, {
        kind: 'thread',
        title: body.title,
        blocks,
        link_url,
        labels: options,
      });
      await requireName(db, viewer, body.author_name);
      await pace(app.ctx, forum, viewer);
      const { id, notices } = await db.$transaction(async (tx) => {
        const row = await tx.forum_threads.create({
          data: {
            creator_id: creator.id,
            forum_id: forum.id,
            user_id: userId,
            type: body.type,
            title: body.title,
            is_announcement: body.announcement,
            slug: `${toSlug(body.title) || 'thema'}-${newCode()}`,
            blocks,
            search_text: [plainText(blocks), ...options].join('\n').trim(),
            link_url,
            post_id: body.type === 'post' ? body.post_id : null,
            flair_id: body.flair_id,
            status,
            ...(body.type === 'poll' && {
              poll_multiple: body.poll.multiple_choice,
              poll_closes_at: body.poll.closes_at,
              forum_poll_options: { create: options.map((label, position) => ({ label, position })) },
            }),
            ...(round && {
              forum_question_rounds: {
                create: {
                  starts_at: round.starts_at,
                  ends_at: round.ends_at,
                  forum_question_prices: { create: round.prices },
                },
              },
            }),
          },
        });
        await tx.forum_thread_media.createMany({
          data: media.map((media_id, position) => ({
            creator_id: creator.id,
            thread_id: row.id,
            media_id,
            position,
          })),
        });
        await tx.$executeRaw`select forum_recount_thread(${row.id}::uuid)`;
        await joinForum(
          tx,
          { creator_id: creator.id, forum_id: forum.id, user_id: userId },
          status === 'visible',
        );
        await tx.forum_thread_follows.create({
          data: { thread_id: row.id, user_id: userId, creator_id: creator.id, followed_at: new Date() },
        });
        const entry = { thread_id: row.id, user_id: userId, blocks };
        return { id: row.id, notices: status === 'visible' ? await announce(tx, entry) : [] };
      });
      await deliverNotices(app.ctx, request, notices);
      // Ohne Vorschau steht die Adresse allein da.
      if (link_url)
        await fetchLinkPreview({ id }).catch((err) =>
          request.log.error({ err, thread: id }, 'Vorschau zum Link nicht eingereiht'),
        );
      return reply.code(201).send(await threadView(request, id, viewer));
    },
  );

  /**
   * Thema, das diese Person öffnen darf. Hinter einem gekauften Beitrag zählt auch dessen Zugang. Das verborgene Thema
   * eines Kanals öffnet sich nur auf dem Weg über eine seiner Nachrichten.
   */
  async function openThread(request: FastifyRequest, id: string, chat = false) {
    if (!(await canOpenThread(db, request.auth?.userId ?? null, id))) throw notFound();
    const thread = await db.forum_threads.findUniqueOrThrow({ where: { id } });
    if (thread.type === 'chat' && !chat) throw notFound();
    return { thread, ...(await openForum(db, request, { id: thread.forum_id })) };
  }

  app.patch(
    '/threads/:threadId',
    {
      config: write,
      schema: {
        params: threadParams,
        body: z
          .strictObject({
            title,
            blocks: forumBlocks,
            flair_id: z.uuid().nullable(),
            answer_comment_id: z.uuid().nullable(),
            pinned: z.boolean(),
            closed: z.boolean(),
            announcement: z.boolean(),
            forum_id: z.uuid(),
          })
          .partial(),
      },
    },
    async (request) => {
      const { thread, forum, creator, viewer } = await openThread(request, request.params.threadId);
      const { title, blocks, flair_id, answer_comment_id, pinned, closed, announcement, forum_id } =
        request.body;
      const own = thread.user_id === viewer.userId;
      const moderator = moderates(viewer);
      if ((title !== undefined || blocks) && !own)
        throw new Problem(403, 'forbidden', 'Nur eigene Themen lassen sich ändern');
      if ([pinned, closed, announcement, forum_id].some((v) => v !== undefined) && !moderator)
        throw new Problem(403, 'forbidden', 'Das kann nur die Moderation');
      if (!own && !moderator) throw new Problem(403, 'forbidden', 'Nur eigene Themen lassen sich ändern');
      if (blocks && thread.type === 'post')
        throw invalidField('blocks', 'unsupported', 'Der Text gehört zum Beitrag');
      if (answer_comment_id) {
        const where = { id: answer_comment_id, thread_id: thread.id, status: 'visible', deleted_at: null };
        if (!(await db.forum_comments.count({ where })))
          throw invalidField('answer_comment_id', 'not_found', 'Diese Antwort gibt es nicht');
      }
      let target = forum;
      if (forum_id && forum_id !== forum.id) {
        const other = await db.forums.findFirst({
          where: { id: forum_id, creator_id: creator.id, kind: 'forum', deleted_at: null },
          include: { ...forumInclude, creators: true },
        });
        if (!other) throw invalidField('forum_id', 'not_found', 'Dieses Forum gibt es nicht');
        target = other;
      }
      const moved = target.id !== forum.id;
      await requireFlair(db, target.id, flair_id);
      if (pinned && !thread.pinned_at) {
        const count = await db.forum_threads.count({
          where: { forum_id: target.id, pinned_at: { not: null }, deleted_at: null },
        });
        if (count >= THREADS_PINNED_MAX)
          throw new Problem(409, 'limit_reached', 'Mehr Themen lassen sich nicht anpinnen');
      }
      const changed = title !== undefined || blocks !== undefined;
      const text = blocks && (await checkMentions(db, creator, forum.id, blocks));
      if (changed) {
        await requireRight(db, forum, viewer, 'thread');
        await rateLimit(redis, `forum:${viewer.userId}`, 10, 60);
      }
      // Sonst käme ein gefiltertes Wort über eine Änderung doch noch hinein.
      const held =
        changed &&
        (await judge(
          db,
          forum,
          viewer,
          { kind: 'thread', title: title ?? thread.title, blocks: text ?? forumBlocks.parse(thread.blocks) },
          { editing: true },
        )) === 'pending';
      const now = new Date();
      const at = (on: boolean | undefined, known: Date | null) =>
        on === undefined ? undefined : on ? (known ?? now) : null;
      await db.$transaction(async (tx) => {
        await tx.forum_threads.update({
          where: { id: thread.id },
          data: {
            title,
            ...(text && {
              blocks: text,
              search_text: [plainText(text), ...(await optionLabels(tx, thread.id))].join('\n').trim(),
            }),
            ...(changed && { edited_at: now }),
            flair_id: moved && flair_id === undefined ? null : flair_id,
            answer_comment_id,
            pinned_at: at(pinned, thread.pinned_at),
            locked_at: at(closed, thread.locked_at),
            is_announcement: announcement,
            updated_at: now,
          },
        });
        if (held)
          await tx.forum_threads.updateMany({
            where: { id: thread.id, status: 'visible' },
            data: { status: 'pending' },
          });
        if (moved) await move(tx, thread.id, creator.id, forum.id, target.id);
        else if (held) await recount(tx, { threadId: thread.id, authors: [thread.user_id] });
        const actions = Object.entries({ pinned, closed, announcement, moved: moved || undefined }).filter(
          ([, value]) => value !== undefined,
        );
        if (!own || moved)
          await tx.community_log.createMany({
            data: actions.map(([name, on]) => ({
              creator_id: creator.id,
              actor_user_id: viewer.userId!,
              action: on ? name : `${name}_off`,
              thread_id: thread.id,
              target_user_id: thread.user_id,
            })),
          });
      });
      return threadView(request, thread.id, viewer);
    },
  );
  const optionLabels = async (tx: DbLike, thread_id: string) =>
    (await tx.forum_poll_options.findMany({ where: { thread_id }, orderBy: { position: 'asc' } })).map(
      (o) => o.label,
    );

  /** Verschiebt ein Thema samt Antworten. Das Ansehen zieht mit. */
  async function move(tx: DbLike, id: string, creator_id: string, from: string, to: string) {
    await tx.forum_threads.update({ where: { id }, data: { forum_id: to } });
    await tx.forum_comments.updateMany({ where: { thread_id: id }, data: { forum_id: to } });
    await tx.$executeRaw`
      insert into forum_members (forum_id, user_id, creator_id)
      select ${to}::uuid, x.user_id, ${creator_id}::uuid from (
        select user_id from forum_threads where id = ${id}::uuid
        union select user_id from forum_comments where thread_id = ${id}::uuid) x
      on conflict do nothing`;
    await tx.$executeRaw`
      select forum_recount_member(f.id, x.user_id) from unnest(array[${from}, ${to}]::uuid[]) as f(id), (
        select user_id from forum_threads where id = ${id}::uuid
        union select user_id from forum_comments where thread_id = ${id}::uuid) x`;
  }

  app.delete(
    '/threads/:threadId',
    { config: write, schema: { params: threadParams } },
    async (request, reply) => {
      const { thread, viewer } = await openThread(request, request.params.threadId);
      if (thread.user_id !== viewer.userId)
        throw new Problem(403, 'forbidden', 'Nur eigene Themen lassen sich löschen');
      await requireUnsold(db, { thread_id: thread.id });
      await db.$transaction(async (tx) => {
        await tx.forum_threads.update({
          where: { id: thread.id },
          data: { deleted_at: new Date(), pinned_at: null },
        });
        await recount(tx, { threadId: thread.id, authors: [thread.user_id] });
      });
      return reply.code(204).send();
    },
  );

  app.put(
    '/threads/:threadId/subscription',
    {
      config: write,
      schema: {
        params: threadParams,
        body: z.strictObject({ saved: z.boolean(), following: z.boolean() }).partial(),
      },
    },
    async (request, reply) => {
      const { thread } = await openThread(request, request.params.threadId);
      const { saved, following } = request.body;
      const now = new Date();
      const data = {
        ...(saved !== undefined && { saved_at: saved ? now : null }),
        ...(following !== undefined && { followed_at: following ? now : null }),
      };
      const key = { thread_id: thread.id, user_id: requireAuth(request).userId };
      await db.forum_thread_follows.upsert({
        where: { thread_id_user_id: key },
        create: { ...key, creator_id: thread.creator_id, ...data },
        update: data,
      });
      return reply.code(204).send();
    },
  );

  app.put(
    '/threads/:threadId/poll-vote',
    {
      config: write,
      schema: {
        params: threadParams,
        body: z.strictObject({ option_ids: z.array(z.uuid()).min(1).max(POLL_OPTIONS_MAX) }),
      },
    },
    async (request) => {
      const { userId: user_id } = requireAuth(request);
      const { thread, forum, viewer } = await openThread(request, request.params.threadId);
      await requireRight(db, forum, viewer, 'comment');
      const ids = [...new Set(request.body.option_ids)];
      const known = await db.forum_poll_options.count({ where: { thread_id: thread.id, id: { in: ids } } });
      if (known !== ids.length) throw invalidField('option_ids', 'not_found', 'Diese Antwort gibt es nicht');
      if (ids.length > 1 && !thread.poll_multiple)
        throw invalidField('option_ids', 'too_many', 'Nur eine Antwort ist möglich');
      if (
        thread.status !== 'visible' ||
        thread.locked_at ||
        (thread.poll_closes_at && thread.poll_closes_at <= new Date())
      )
        throw new Problem(409, 'poll_closed', 'Diese Umfrage ist beendet');
      await db.$transaction(async (tx) => {
        await tx.$queryRaw`select id from forum_threads where id = ${thread.id}::uuid for update`;
        await tx.forum_poll_votes.deleteMany({ where: { thread_id: thread.id, user_id } });
        await tx.forum_poll_votes.createMany({
          data: ids.map((option_id) => ({ thread_id: thread.id, option_id, user_id })),
        });
      });
      return threadView(request, thread.id, viewer);
    },
  );

  // ───────────────────────────── Antworten ─────────────────────────────

  const COMMENT_ORDER = { best: Prisma.sql`best desc, id`, new: Prisma.sql`id desc`, old: Prisma.sql`id` };
  /** Bezahlte Fragen stehen immer vor den anderen (FO-18). «best» liegt unter 2, darum bleibt es darunter gültig. */
  const PAID_FIRST = Prisma.sql`case when exists (select 1 from forum_paid_questions q
    where q.comment_id = c.id and q.status in ('open', 'answered')) then 2 else 0 end`;

  /**
   * Antworten als flache Liste: jede Antwort der obersten Ebene, gefolgt von ihrem Ast bis zu einer festen Tiefe
   * (FO-5). Mit `parent_id` beginnt die Liste bei dieser Antwort, sie steht dann zuerst.
   */
  app.get(
    '/threads/:threadId/comments',
    {
      schema: {
        params: threadParams,
        querystring: pageQuery.extend({
          limit: z.coerce.number().int().min(1).max(50).default(20),
          sort: z.enum(COMMENT_SORTS).default('best'),
          parent_id: z.uuid().optional(),
          questions: z.enum(['open', 'answered']).optional(),
        }),
      },
    },
    async (request) => {
      const { thread, creator, viewer } = await openThread(request, request.params.threadId);
      const { sort, parent_id = null, questions, limit } = request.query;
      const after = readCursor(request.query.cursor);
      const parent = parent_id
        ? await db.forum_comments.findFirst({ where: { id: parent_id, thread_id: thread.id } })
        : null;
      if (parent_id && !parent) throw notFound();
      const depth = parent?.path.length ?? 0;
      // Sichtbar ist auch ein Platzhalter, solange darunter noch etwas steht.
      const shown = Prisma.sql`(c.deleted_at is null and (c.status = 'visible'
          or c.status in ('pending', 'removed') and (${moderates(viewer)} or c.user_id = ${viewer.userId}::uuid))
        or exists (select 1 from forum_comments d where d.path @> array[c.id] and d.id <> c.id
          and d.status = 'visible' and d.deleted_at is null))`;
      const asks = thread.type === 'questions' && !parent;
      const value = Prisma.sql`(${sort === 'best' ? Prisma.sql`c.best` : Prisma.sql`0`}
        + ${asks ? PAID_FIRST : Prisma.sql`0`})::float8`;
      const newest = sort === 'new';
      const beyond = after
        ? Prisma.sql`and (${value} < ${after.value}::float8 or ${value} = ${after.value}::float8
            and c.id ${Prisma.raw(newest ? '<' : '>')} ${after.id}::uuid)`
        : Prisma.empty;
      const answered = Prisma.sql`exists (select 1 from forum_comments a where a.parent_id = c.id
        and a.user_id = ${creator.owner_user_id}::uuid and a.status = 'visible' and a.deleted_at is null)`;
      const only =
        asks && questions
          ? questions === 'answered'
            ? Prisma.sql`and ${answered}`
            : Prisma.sql`and c.status = 'visible' and c.deleted_at is null and not ${answered}`
          : Prisma.empty;
      const roots = await db.$queryRaw<Keyed[]>`
        select c.id, ${value} as value from forum_comments c
        where c.thread_id = ${thread.id}::uuid and c.parent_id is not distinct from ${parent_id}::uuid and ${shown}
          ${beyond} ${only}
        order by value desc, c.id ${Prisma.raw(newest ? 'desc' : 'asc')} limit ${limit + 1}`;
      const top = roots.slice(0, limit).map((row) => row.id);
      const below = await db.$queryRaw<{ id: string; parent_id: string; rank: number }[]>`
        select * from (
          select c.id, c.parent_id, row_number() over (partition by c.parent_id order by ${COMMENT_ORDER[sort]})::int as rank
          from forum_comments c
          where c.thread_id = ${thread.id}::uuid and c.path[${depth + 1}::int] = any(${top}::uuid[])
            and cardinality(c.path) between ${depth + 2} and ${depth + TREE_DEPTH} and ${shown}
        ) ranked where rank <= ${REPLIES_SHOWN} order by rank`;
      const order: string[] = parent && !after ? [parent.id] : [];
      const walk = (id: string) => {
        order.push(id);
        for (const child of below) if (child.parent_id === id) walk(child.id);
      };
      top.forEach(walk);
      const [rows, counts] = await Promise.all([
        db.forum_comments.findMany({ where: { id: { in: order } } }),
        db.$queryRaw<{ parent_id: string; count: number }[]>`
          select c.parent_id, count(*)::int as count from forum_comments c
          where c.parent_id = any(${order}::uuid[]) and ${shown} group by c.parent_id`,
      ]);
      const list = order.flatMap((id) => {
        const row = rows.find((r) => r.id === id);
        return row ? [{ ...row, reply_count: counts.find((c) => c.parent_id === id)?.count ?? 0 }] : [];
      });
      return {
        items: await commentTreeViews(db, env, creator, list, viewer),
        next_cursor: nextCursor(roots, limit),
      };
    },
  );

  const commentView = async (row: CommentRow, viewer: ForumViewer) => {
    const creator = await db.creators.findUniqueOrThrow({ where: { id: row.creator_id } });
    const reply_count = await db.forum_comments.count({
      where: { parent_id: row.id, status: 'visible', deleted_at: null },
    });
    return (await commentTreeViews(db, env, creator, [{ ...row, reply_count }], viewer))[0];
  };

  app.post(
    '/threads/:threadId/comments',
    {
      config: write,
      schema: {
        params: threadParams,
        body: z.strictObject({
          blocks: forumBlocks.min(1),
          parent_id: z.uuid().nullable().optional(),
          author_name,
        }),
      },
    },
    async (request, reply) => {
      await requireFlag(db, 'comments');
      const { userId } = requireAuth(request);
      const { thread, forum, creator, viewer } = await openThread(request, request.params.threadId);
      await requireRight(db, forum, viewer, 'comment');
      if (!moderates(viewer) && (thread.locked_at || thread.status !== 'visible'))
        throw new Problem(409, 'thread_closed', 'Dieses Thema nimmt keine Antworten mehr an');
      const { parent_id, author_name } = request.body;
      let parent: CommentRow | null = null;
      if (parent_id) {
        parent = await db.forum_comments.findFirst({ where: { id: parent_id, thread_id: thread.id } });
        if (!parent || !seesComment(viewer, parent) || parent.status !== 'visible')
          throw invalidField('parent_id', 'not_found', 'Diese Antwort gibt es nicht mehr');
      }
      if (thread.type === 'questions' && !parent) {
        if (viewer.role === 'creator')
          throw new Problem(409, 'answer_below', 'Antworten gehören unter eine Frage');
        await requireOpenRound(db, thread);
      }
      const blocks = await checkMentions(db, creator, forum.id, request.body.blocks);
      const status = await judge(db, forum, viewer, { kind: 'comment', blocks });
      await requireName(db, viewer, author_name);
      await pace(app.ctx, forum, viewer);
      // Ganz unten kommt die Antwort neben die letzte statt darunter.
      const path = (parent?.path ?? []).slice(0, TREE_DEPTH_MAX - 1);
      const { row, notices } = await db.$transaction(async (tx) => {
        const [{ id } = { id: '' }] = await tx.$queryRaw<{ id: string }[]>`select uuid_v7() as id`;
        const row = await tx.forum_comments.create({
          data: {
            id,
            creator_id: creator.id,
            forum_id: forum.id,
            thread_id: thread.id,
            user_id: userId,
            parent_id: path.at(-1),
            path: [...path, id],
            blocks,
            search_text: plainText(blocks),
            status,
          },
        });
        await tx.$executeRaw`select forum_recount_comment(${id}::uuid)`;
        await joinForum(
          tx,
          { creator_id: creator.id, forum_id: forum.id, user_id: userId },
          status === 'visible',
        );
        await recount(tx, { threadId: thread.id, authors: [] });
        if (thread.type === 'questions' && viewer.role === 'creator' && parent && !parent.parent_id)
          await answerQuestion(tx, parent.id, id);
        const entry = { thread_id: thread.id, comment_id: id, user_id: userId, blocks };
        return { row, notices: status === 'visible' ? await announce(tx, entry) : [] };
      });
      await deliverNotices(app.ctx, request, notices);
      return reply.code(201).send(await commentView(row, viewer));
    },
  );

  async function openComment(request: FastifyRequest, id: string) {
    const comment = await db.forum_comments.findUnique({ where: { id } });
    if (!comment) throw notFound();
    const open = await openThread(request, comment.thread_id, true);
    if (!seesComment(open.viewer, comment)) throw notFound();
    return { ...open, comment };
  }

  app.patch(
    '/forum-comments/:commentId',
    {
      config: write,
      schema: { params: commentParams, body: z.strictObject({ blocks: forumBlocks.min(1) }) },
    },
    async (request) => {
      const { comment, thread, forum, creator, viewer } = await openComment(
        request,
        request.params.commentId,
      );
      if (comment.user_id !== viewer.userId)
        throw new Problem(403, 'forbidden', 'Nur eigene Antworten lassen sich ändern');
      await requireRight(db, forum, viewer, 'comment');
      await rateLimit(redis, `forum:${viewer.userId}`, 10, 60);
      if (forum.kind === 'chat') requireChatText(request.body.blocks);
      const blocks = await checkMentions(db, creator, forum.id, request.body.blocks);
      const held =
        (await judge(db, forum, viewer, { kind: 'comment', blocks }, { editing: true })) === 'pending';
      const row = await db.$transaction(async (tx) => {
        await tx.forum_comments.update({
          where: { id: comment.id },
          data: { blocks, search_text: plainText(blocks), edited_at: new Date() },
        });
        if (held) {
          await tx.forum_comments.updateMany({
            where: { id: comment.id, status: 'visible' },
            data: { status: 'pending' },
          });
          await recount(tx, { threadId: thread.id, authors: [comment.user_id] });
        }
        return tx.forum_comments.findUniqueOrThrow({ where: { id: comment.id } });
      });
      await chatChanged(app.ctx, request, forum, comment);
      return commentView(row, viewer);
    },
  );

  app.delete(
    '/forum-comments/:commentId',
    { config: write, schema: { params: commentParams } },
    async (request, reply) => {
      const { comment, thread, forum, viewer } = await openComment(request, request.params.commentId);
      if (comment.user_id !== viewer.userId)
        throw new Problem(403, 'forbidden', 'Nur eigene Antworten lassen sich löschen');
      await requireUnsold(db, { answer_comment_id: comment.id });
      await db.$transaction(async (tx) => {
        await tx.forum_comments.update({ where: { id: comment.id }, data: { deleted_at: new Date() } });
        await tx.forum_threads.updateMany({
          where: { id: thread.id, answer_comment_id: comment.id },
          data: { answer_comment_id: null },
        });
        await recount(tx, { threadId: thread.id, authors: [comment.user_id] });
      });
      await chatChanged(app.ctx, request, forum, comment);
      return reply.code(204).send();
    },
  );

  /** Werten darf, wer auch antworten darf (FO-4). Die eigene Stimme zählt nicht für Eigenes. */
  app.put(
    '/votes',
    {
      config: write,
      schema: {
        body: z
          .strictObject({
            thread_id: z.uuid().optional(),
            comment_id: z.uuid().optional(),
            value: z.literal([-1, 0, 1]),
          })
          .refine((body) => !body.thread_id !== !body.comment_id, {
            path: ['thread_id'],
            message: 'Genau ein Thema oder eine Antwort',
          }),
      },
    },
    async (request) => {
      const { userId } = requireAuth(request);
      const { thread_id, comment_id, value } = request.body;
      const { comment, thread, forum, viewer } = comment_id
        ? await openComment(request, comment_id)
        : { comment: null, ...(await openThread(request, thread_id!)) };
      const entry = comment ?? thread;
      if (entry.status !== 'visible' || forum.kind === 'chat') throw notFound();
      await requireRight(db, forum, viewer, 'comment');
      if (entry.user_id === userId)
        throw new Problem(409, 'own_entry', 'Eigene Einträge lassen sich nicht werten');
      await rateLimit(redis, `forum-vote:${userId}`, 60, 60);
      const score = await db.$transaction((tx) =>
        vote(
          tx,
          { creator_id: thread.creator_id, thread_id: thread.id, comment_id, author: entry.user_id },
          userId,
          value,
        ),
      );
      return { score, vote: value };
    },
  );
}
