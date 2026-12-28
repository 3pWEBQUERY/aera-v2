import { COMMUNITY_REASON_MAX, entryPath, WORD_FILTERS_MAX, WORD_MAX } from '@aera/core/forum';
import type { creators, DbLike } from '@aera/db';
import type { FastifyRequest } from 'fastify';
import { z } from 'zod';
import { editing, findPublicCreator, isOwner } from '../lib/creators';
import { authorViews, canOpenThread, excerptOf, moderatorsAmong, requireModerator } from '../lib/forum';
import { announce, chatChanged, deliverNotices, forumBlocks, joinForum, recount } from '../lib/forum-write';
import { avatarView, loadedPackAvatars, memberImage, packImages, userImage } from '../lib/images';
import { page, pageArgs, pageQuery } from '../lib/pagination';
import { invalidField, notFound, Problem } from '../lib/problem';
import { rateLimit } from '../lib/rate-limit';
import { requireAuth } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const write = { access: 'user', fromPages: true } as const;
const params = z.object({ handle: z.string().max(60) });
const reason = z.string().trim().min(1).max(COMMUNITY_REASON_MAX);
const ids = z.array(z.uuid()).max(50).default([]);
/** Genau ein Thema oder eine Antwort. */
const target = { thread_id: z.uuid().optional(), comment_id: z.uuid().optional() };
const one = (body: { thread_id?: string; comment_id?: string }) => !body.thread_id !== !body.comment_id;

interface Entry {
  type: 'thread' | 'comment';
  id: string;
  thread_id: string;
  forum_id: string;
  user_id: string;
  status: string;
  blocks: unknown;
  parent_id: string | null;
}

/** Moderation der Community (C-3, FO-14) und Mitteilungen (FO-12). Kanäle nutzen dieselben Wege. */
export async function communityRoutes(app: App) {
  const { db, env, redis } = app.ctx;

  async function moderation(request: FastifyRequest) {
    const { handle } = request.params as z.infer<typeof params>;
    const creator = await findPublicCreator(db, handle);
    return { creator, viewer: await requireModerator(db, request, creator.id) };
  }
  const log = (
    tx: DbLike,
    creator_id: string,
    actor_user_id: string,
    entry: {
      action: string;
      target_user_id?: string;
      thread_id?: string;
      comment_id?: string;
      reason?: string;
    },
  ) => tx.community_log.create({ data: { creator_id, actor_user_id, ...entry } });

  /** Gegen den Creator und unter sich entscheidet die Moderation nichts. Das kann nur der Creator. */
  async function requirePower(creator: creators, role: string, userIds: string[]) {
    if (role === 'creator') return;
    if ((await moderatorsAmong(db, creator.id, userIds)).length)
      throw new Problem(409, 'target_is_staff', 'Das kann nur der Creator entscheiden');
  }

  // ───────────────────────────── Warteschlange ─────────────────────────────

  app.get(
    '/creators/:handle/moderation/queue',
    {
      config: { access: 'user' },
      schema: {
        params,
        querystring: pageQuery.extend({
          channel: z.enum(['forum', 'chat']).optional(),
          status: z.enum(['pending', 'reported', 'removed']).default('pending'),
        }),
      },
    },
    async (request) => {
      const { creator } = await moderation(request);
      const { status, limit, channel } = request.query;
      const forums = { deleted_at: null, kind: channel };
      const { where, ...args } = pageArgs(request.query);
      const reports = { some: { resolved_at: null } };
      const filter = {
        ...where,
        creator_id: creator.id,
        deleted_at: null,
        ...(status === 'reported' ? { status: 'visible', community_reports: reports } : { status }),
      };
      const include = {
        community_reports: {
          where: { resolved_at: null },
          orderBy: { id: 'asc' },
          include: { users: { select: { display_name: true } } },
        },
      } as const;
      const [threads, comments] = await Promise.all([
        db.forum_threads.findMany({
          where: { ...filter, type: { not: 'chat' }, forums },
          include: { ...include, forums: true },
          ...args,
        }),
        db.forum_comments.findMany({
          where: {
            ...filter,
            forum_threads_forum_comments_creator_id_thread_idToforum_threads: { deleted_at: null, forums },
          },
          include: {
            ...include,
            forum_comment_media: true,
            forum_threads_forum_comments_creator_id_thread_idToforum_threads: { include: { forums: true } },
          },
          ...args,
        }),
      ]);
      const rows = [
        ...threads.map((row) => ({ ...row, type: 'thread' as const, thread: row })),
        ...comments.map((row) => ({
          ...row,
          type: 'comment' as const,
          thread: row.forum_threads_forum_comments_creator_id_thread_idToforum_threads,
        })),
      ].sort((a, b) => (a.id < b.id ? 1 : -1));
      const authorOf = await authorViews(db, env, creator, rows);
      return page(rows, limit, (row) => ({
        type: row.type,
        id: row.id,
        status: row.status,
        status_reason: row.status_reason,
        thread: { id: row.thread.id, title: row.thread.title, slug: row.thread.slug },
        forum: { id: row.thread.forums.id, name: row.thread.forums.name, slug: row.thread.forums.slug },
        path: entryPath(row.thread, row.type === 'comment' ? row.id : null),
        author: authorOf(row),
        excerpt: excerptOf(row.blocks),
        images: 'forum_comment_media' in row ? row.forum_comment_media.length : 0,
        created_at: row.created_at,
        reports: row.community_reports.map((r) => ({
          reason: r.reason,
          reporter: r.users.display_name,
          created_at: r.created_at,
        })),
      }));
    },
  );

  const find = async (tx: DbLike, creator_id: string, threadIds: string[], commentIds: string[]) => {
    const [threads, comments] = await Promise.all([
      tx.forum_threads.findMany({ where: { creator_id, id: { in: threadIds }, deleted_at: null } }),
      tx.forum_comments.findMany({ where: { creator_id, id: { in: commentIds }, deleted_at: null } }),
    ]);
    return [
      ...threads.map((row): Entry => ({ ...row, type: 'thread', thread_id: row.id, parent_id: null })),
      ...comments.map((row): Entry => ({ ...row, type: 'comment' })),
    ];
  };

  /**
   * Freigeben oder entfernen, auch mehrere auf einmal. Freigeben erledigt zugleich die Meldungen. Was die Plattform
   * gesperrt hat, bleibt gesperrt.
   */
  app.post(
    '/creators/:handle/moderation/decisions',
    {
      config: write,
      schema: {
        params,
        body: z
          .strictObject({
            action: z.enum(['approve', 'remove']),
            thread_ids: ids,
            comment_ids: ids,
            reason: reason.optional(),
          })
          .refine((body) => body.thread_ids.length + body.comment_ids.length > 0, {
            path: ['thread_ids'],
            message: 'Mindestens ein Eintrag',
          })
          .refine((body) => body.action === 'approve' || body.reason, {
            path: ['reason'],
            message: 'Entfernen braucht einen Grund',
          }),
      },
    },
    async (request, reply) => {
      const { creator, viewer } = await moderation(request);
      const { action, thread_ids, comment_ids, reason } = request.body;
      const entries = await find(db, creator.id, thread_ids, comment_ids);
      if (entries.length !== new Set([...thread_ids, ...comment_ids]).size)
        throw invalidField('thread_ids', 'not_found', 'Diesen Eintrag gibt es nicht mehr');
      if (action === 'remove')
        await requirePower(
          creator,
          viewer.role,
          entries.map((e) => e.user_id).filter((id) => id !== viewer.userId),
        );
      const notices = await db.$transaction(async (tx) => {
        const all: { id: string; user_id: string }[] = [];
        for (const entry of entries) {
          const { type, id, thread_id, forum_id, user_id } = entry;
          const ref = type === 'thread' ? { thread_id: id } : { thread_id, comment_id: id };
          const change = {
            where: {
              id,
              status: { in: action === 'approve' ? ['pending', 'removed'] : ['visible', 'pending'] },
            },
            data: {
              status: action === 'approve' ? 'visible' : 'removed',
              status_reason: action === 'approve' ? null : reason,
            },
          };
          const { count } =
            type === 'thread'
              ? await tx.forum_threads.updateMany(change)
              : await tx.forum_comments.updateMany(change);
          await tx.community_reports.updateMany({
            where: { ...(type === 'thread' ? { thread_id: id } : { comment_id: id }), resolved_at: null },
            data: { resolved_at: new Date() },
          });
          await log(tx, creator.id, viewer.userId, { action, target_user_id: user_id, reason, ...ref });
          if (!count) continue;
          await recount(tx, { threadId: thread_id, authors: [user_id] });
          if (action === 'approve') {
            const first = entry.status === 'pending';
            await joinForum(tx, { creator_id: creator.id, forum_id, user_id }, first);
            if (first)
              all.push(...(await announce(tx, { ...ref, user_id, blocks: forumBlocks.parse(entry.blocks) })));
          }
          if (user_id !== viewer.userId)
            all.push(
              await tx.community_notices.create({
                data: {
                  creator_id: creator.id,
                  user_id,
                  kind: action === 'approve' ? 'approved' : 'removed',
                  ...ref,
                },
              }),
            );
        }
        return all;
      });
      await deliverNotices(app.ctx, request, notices);
      const chats = await db.forums.findMany({
        where: { id: { in: entries.map((entry) => entry.forum_id) }, kind: 'chat' },
      });
      for (const entry of entries) {
        const chat = chats.find((forum) => forum.id === entry.forum_id);
        if (chat) await chatChanged(app.ctx, request, chat, entry);
      }
      return reply.code(204).send();
    },
  );

  // ───────────────────────────── Personen ─────────────────────────────

  app.get(
    '/creators/:handle/moderation/bans',
    { config: { access: 'user' }, schema: { params, querystring: pageQuery } },
    async (request) => {
      const { creator } = await moderation(request);
      const { where, ...args } = pageArgs(request.query);
      const rows = await db.community_bans.findMany({
        where: {
          ...where,
          creator_id: creator.id,
          lifted_at: null,
          OR: [{ ends_at: null }, { ends_at: { gt: new Date() } }],
        },
        include: { users_community_bans_user_idTousers: { select: { display_name: true } } },
        ...args,
      });
      return page(rows, request.query.limit, (row) => ({
        id: row.id,
        user_id: row.user_id,
        name: row.users_community_bans_user_idTousers.display_name ?? '',
        kind: row.kind,
        reason: row.reason,
        ends_at: row.ends_at,
        created_at: row.created_at,
      }));
    },
  );

  app.post(
    '/creators/:handle/moderation/bans',
    {
      config: write,
      schema: {
        params,
        body: z.strictObject({
          user_id: z.uuid(),
          kind: z.enum(['mute', 'ban']),
          reason,
          days: z.int().min(1).max(3650).nullable(),
        }),
      },
    },
    async (request, reply) => {
      const { creator, viewer } = await moderation(request);
      const { user_id, kind, reason, days } = request.body;
      const person = { creator_id: creator.id, user_id };
      const known =
        (await db.forum_members.count({ where: person })) || (await db.comments.count({ where: person }));
      if (!known) throw invalidField('user_id', 'not_found', 'Diese Person gibt es hier nicht');
      if (user_id === viewer.userId) throw invalidField('user_id', 'unsupported', 'Das bist du selbst');
      await requirePower(creator, viewer.role, [user_id]);
      await db.$transaction(async (tx) => {
        await tx.community_bans.updateMany({
          where: { creator_id: creator.id, user_id, lifted_at: null },
          data: { lifted_at: new Date() },
        });
        await tx.community_bans.create({
          data: {
            creator_id: creator.id,
            user_id,
            kind,
            reason,
            ends_at: days ? new Date(Date.now() + days * 86_400_000) : null,
            created_by: viewer.userId,
          },
        });
        await tx.$executeRaw`select forum_recount_votes(${user_id}::uuid)`;
        await log(tx, creator.id, viewer.userId, { action: kind, target_user_id: user_id, reason });
      });
      return reply.code(204).send();
    },
  );

  app.delete(
    '/creators/:handle/moderation/bans/:banId',
    { config: write, schema: { params: params.extend({ banId: z.uuid() }) } },
    async (request, reply) => {
      const { creator, viewer } = await moderation(request);
      const ban = await db.community_bans.findFirst({
        where: { id: request.params.banId, creator_id: creator.id, lifted_at: null },
      });
      if (!ban) throw notFound();
      await db.$transaction(async (tx) => {
        await tx.community_bans.update({ where: { id: ban.id }, data: { lifted_at: new Date() } });
        await tx.$executeRaw`select forum_recount_votes(${ban.user_id}::uuid)`;
        await log(tx, creator.id, viewer.userId, { action: 'lift', target_user_id: ban.user_id });
      });
      return reply.code(204).send();
    },
  );

  const moderatorList = async (creator_id: string) => ({
    items: (
      await db.forum_moderators.findMany({
        where: { creator_id },
        include: { users: { select: { display_name: true } } },
        orderBy: { created_at: 'asc' },
      })
    ).map((row) => ({
      user_id: row.user_id,
      name: row.users.display_name ?? '',
      created_at: row.created_at,
    })),
  });
  app.get(
    '/creators/:handle/moderation/moderators',
    { config: { access: 'user' }, schema: { params } },
    async (request) => moderatorList((await moderation(request)).creator.id),
  );

  /** Ernennen und absetzen kann nur der Creator selbst. */
  app.put(
    '/creators/:handle/moderation/moderators/:userId',
    {
      config: write,
      schema: {
        params: params.extend({ userId: z.uuid() }),
        body: z.strictObject({ moderator: z.boolean() }),
      },
    },
    async (request) => {
      const { creator } = await moderation(request);
      if (!isOwner(request.auth, creator.id)) throw new Problem(403, 'forbidden', 'Das kann nur der Creator');
      const key = { creator_id: creator.id, user_id: request.params.userId };
      const { moderator } = request.body;
      if (moderator) {
        const known = await db.forum_members.count({ where: { ...key, users: { status: 'active' } } });
        if (!known || key.user_id === creator.owner_user_id)
          throw invalidField('user_id', 'not_found', 'Diese Person gibt es hier nicht');
      }
      await editing(request, async (tx, _creator, auth) => {
        const { count } = moderator
          ? await tx.forum_moderators.createMany({ data: key, skipDuplicates: true })
          : await tx.forum_moderators.deleteMany({ where: key });
        if (count)
          await log(tx, creator.id, auth.userId, {
            action: moderator ? 'moderator' : 'moderator_off',
            target_user_id: key.user_id,
          });
      });
      return moderatorList(creator.id);
    },
  );

  // ───────────────────────────── Wortfilter und Verlauf ─────────────────────────────

  const filterList = async (creator_id: string) => ({
    items: (await db.word_filters.findMany({ where: { creator_id }, orderBy: { word: 'asc' } })).map(
      ({ word, action }) => ({ word, action }),
    ),
  });
  app.get(
    '/creators/:handle/moderation/word-filters',
    { config: { access: 'user' }, schema: { params } },
    async (request) => filterList((await moderation(request)).creator.id),
  );
  app.put(
    '/creators/:handle/moderation/word-filters',
    {
      config: write,
      schema: {
        params,
        body: z.strictObject({
          items: z
            .array(
              z.strictObject({
                word: z.string().trim().min(2).max(WORD_MAX),
                action: z.enum(['hold', 'block']),
              }),
            )
            .max(WORD_FILTERS_MAX),
        }),
      },
    },
    async (request) => {
      const { creator, viewer } = await moderation(request);
      const words = new Map(request.body.items.map((item) => [item.word.toLowerCase(), item]));
      await db.$transaction(async (tx) => {
        await tx.$queryRaw`select id from creators where id = ${creator.id}::uuid for update`;
        await tx.word_filters.deleteMany({ where: { creator_id: creator.id } });
        await tx.word_filters.createMany({
          data: [...words.values()].map((item) => ({ ...item, creator_id: creator.id })),
        });
        await log(tx, creator.id, viewer.userId, { action: 'word_filters' });
      });
      return filterList(creator.id);
    },
  );

  app.get(
    '/creators/:handle/moderation/log',
    { config: { access: 'user' }, schema: { params, querystring: pageQuery } },
    async (request) => {
      const { creator } = await moderation(request);
      const { where, ...args } = pageArgs(request.query);
      const rows = await db.community_log.findMany({
        where: { ...where, creator_id: creator.id },
        include: {
          users_community_log_actor_user_idTousers: { select: { display_name: true } },
          users_community_log_target_user_idTousers: { select: { display_name: true } },
          forum_threads: {
            select: { title: true, slug: true, forums: { select: { slug: true, kind: true } } },
          },
        },
        ...args,
      });
      const name = (id: string | null, user: { display_name: string | null } | null) =>
        id === creator.owner_user_id ? creator.name : (user?.display_name ?? null);
      return page(rows, request.query.limit, (row) => ({
        id: row.id,
        action: row.action,
        actor: name(row.actor_user_id, row.users_community_log_actor_user_idTousers),
        target: name(row.target_user_id, row.users_community_log_target_user_idTousers),
        reason: row.reason,
        thread: row.forum_threads && {
          title: row.forum_threads.title,
          path: entryPath(
            row.forum_threads,
            row.forum_threads.forums.kind === 'chat' ? row.comment_id : null,
          ),
        },
        created_at: row.created_at,
      }));
    },
  );

  // ───────────────────────────── Meldungen und Mitteilungen ─────────────────────────────

  /** Meldung an die Moderation der Community. Rechtswidriges geht über /reports an die Plattform. */
  app.post(
    '/community-reports',
    {
      config: write,
      schema: {
        body: z
          .strictObject({ ...target, reason: reason.optional() })
          .refine(one, { path: ['thread_id'], message: 'Genau ein Thema oder eine Antwort' }),
      },
    },
    async (request, reply) => {
      const { userId } = requireAuth(request);
      const { thread_id, comment_id, reason } = request.body;
      await rateLimit(redis, `community-report:${userId}`, 20, 3600);
      const entry = comment_id
        ? await db.forum_comments.findFirst({
            where: { id: comment_id, status: 'visible', deleted_at: null },
          })
        : await db.forum_threads.findFirst({ where: { id: thread_id, status: 'visible', deleted_at: null } });
      const at = entry && ('thread_id' in entry ? entry.thread_id : entry.id);
      if (!entry || ('type' in entry && entry.type === 'chat') || !(await canOpenThread(db, userId, at!)))
        throw notFound();
      const ref = comment_id ? { comment_id } : { thread_id };
      const { count } = await db.community_reports.createMany({
        data: { ...ref, creator_id: entry.creator_id, user_id: userId, reason },
        skipDuplicates: true,
      });
      if (!count) throw new Problem(409, 'already_reported', 'Das hast du schon gemeldet');
      return reply.code(204).send();
    },
  );

  app.get(
    '/community-notices',
    {
      config: { access: 'user' },
      schema: { querystring: pageQuery.extend({ status: z.enum(['read', 'unread']).optional() }) },
    },
    async (request) => {
      const { userId: user_id } = requireAuth(request);
      const { where, ...args } = pageArgs(request.query);
      const shown = {
        user_id,
        creators: { status: 'published' },
        OR: [
          { forum_threads: { deleted_at: null } },
          { comments: { deleted_at: null, status: { not: 'blocked' }, posts: { deleted_at: null } } },
        ],
      };
      const { status } = request.query;
      const [rows, unread] = await Promise.all([
        db.community_notices.findMany({
          where: {
            ...where,
            ...shown,
            read_at: status === 'read' ? { not: null } : status === 'unread' ? null : undefined,
          },
          include: {
            creators: {
              select: {
                id: true,
                name: true,
                handle: true,
                owner_user_id: true,
                avatar_pack: true,
                media_assets_creators_id_avatar_media_idTomedia_assets: true,
                avatar_packs_creators_own_avatar_pack_idToavatar_packs: { select: packImages },
              },
            },
            users_community_notices_actor_user_idTousers: {
              select: { id: true, display_name: true, ...userImage },
            },
            forum_threads: { include: { forums: { select: { slug: true, name: true, kind: true } } } },
            forum_comments: true,
            comments: { include: { posts: { select: { id: true, title: true, slug: true } } } },
          },
          ...args,
        }),
        db.community_notices.count({ where: { ...shown, read_at: null } }),
      ]);
      return {
        ...page(rows, request.query.limit, (row) => {
          const creator = row.creators;
          const actor = row.users_community_notices_actor_user_idTousers;
          const byCreator = row.actor_user_id === creator.owner_user_id;
          const avatarOf = loadedPackAvatars(
            env,
            creator.avatar_pack,
            creator.avatar_packs_creators_own_avatar_pack_idToavatar_packs,
          );
          const head = {
            id: row.id,
            kind: row.kind,
            creator: { id: creator.id, name: creator.name, handle: creator.handle },
            actor: byCreator ? creator.name : actor ? (actor.display_name ?? '') : null,
            actor_avatar: byCreator
              ? avatarView(env, creator.media_assets_creators_id_avatar_media_idTomedia_assets)
              : actor
                ? memberImage(env, avatarOf, actor)
                : null,
            read: row.read_at !== null,
            created_at: row.created_at,
          };
          if (row.comments) {
            const { posts: post, body } = row.comments;
            return {
              ...head,
              thread: null,
              post: { id: post.id, title: post.title },
              path: `/beitrag/${post.slug}#kommentare`,
              excerpt: body.slice(0, 200),
              reason: null,
            };
          }
          const thread = row.forum_threads!;
          const entry = row.forum_comments ?? thread;
          // Was inzwischen entfernt oder gelöscht ist, erscheint nur noch bei der Person, die es geschrieben hat.
          const open = entry.user_id === user_id || (entry.status === 'visible' && entry.deleted_at === null);
          return {
            ...head,
            thread: { id: thread.id, title: thread.title },
            post: null,
            path: entryPath(thread, row.comment_id),
            excerpt: open ? excerptOf(entry.blocks) : '',
            reason: row.kind === 'removed' && entry.status === 'removed' ? entry.status_reason : null,
          };
        }),
        unread,
      };
    },
  );

  /** Als gelesen markieren: alle, oder die eines Themas, eines Beitrags oder zu allen Beiträgen, sobald jemand sie öffnet. */
  app.post(
    '/community-notices/read',
    {
      config: write,
      schema: {
        body: z.strictObject({
          thread_id: z.uuid().optional(),
          post_id: z.uuid().optional(),
          kind: z.literal('post_comment').optional(),
        }),
      },
    },
    async (request, reply) => {
      const { thread_id, post_id, kind } = request.body;
      await db.community_notices.updateMany({
        where: {
          user_id: requireAuth(request).userId,
          read_at: null,
          thread_id,
          kind,
          ...(post_id && { comments: { post_id } }),
        },
        data: { read_at: new Date() },
      });
      return reply.code(204).send();
    },
  );
}
