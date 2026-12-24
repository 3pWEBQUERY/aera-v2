import {
  CHAT_DEFAULTS,
  FLAIR_MAX,
  FLAIRS_MAX,
  FORUM_ACTIONS,
  FORUM_DEFAULTS,
  FORUM_DESCRIPTION_MAX,
  FORUM_KINDS,
  FORUM_NAME_MAX,
  FORUM_RULES_MAX,
  FORUMS_MAX,
  LINK_RULES,
} from '@aera/core/forum';
import { toSlug } from '@aera/core/page';
import type { DbLike } from '@aera/db';
import { z } from 'zod';
import { editing, findPublicCreator, isOwner, requireOwnImage } from '../lib/creators';
import {
  authorViews,
  forumInclude,
  forumRights,
  forumSettings,
  forumsOpen,
  forumViewer,
  forumViews,
  moderates,
  openForum,
  requireModerator,
  viewerView,
} from '../lib/forum';
import { enableFeature } from '../lib/page';
import { invalidField, notFound, Problem } from '../lib/problem';
import { requireTiers } from '../lib/sales';
import { uniqueSlug } from '../lib/slug';
import { requireAuth, requireCreator } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .transform((text) => text || null);
const rule = z.discriminatedUnion('kind', [
  z.strictObject({
    action: z.enum(FORUM_ACTIONS),
    kind: z.literal(['public', 'follower']),
    tier_id: z.null().optional(),
  }),
  z.strictObject({ action: z.enum(FORUM_ACTIONS), kind: z.literal('tier'), tier_id: z.uuid() }),
]);
const fields = {
  name: z.string().trim().min(1).max(FORUM_NAME_MAX),
  description: optional(FORUM_DESCRIPTION_MAX),
  icon: optional(16),
  cover_media_id: z.uuid().nullable(),
  rules: optional(FORUM_RULES_MAX),
  titles_public: z.boolean(),
  show_ranking: z.boolean(),
  access: z
    .array(rule)
    .max(100)
    .refine((rules) => FORUM_ACTIONS.every((action) => rules.some((r) => r.action === action)), {
      message: 'Lesen, Themen und Antworten brauchen je mindestens eine Regel',
    }),
  auto: z
    .strictObject({
      approve_first: z.int().min(0).max(20),
      min_account_days: z.int().min(0).max(365),
      min_reputation: z.int().min(0).max(10_000),
      links: z.enum(LINK_RULES),
      seconds_between: z.int().min(0).max(86_400),
    })
    .partial(),
  flairs: z
    .array(
      z.strictObject({
        id: z.uuid().optional(),
        kind: z.enum(['thread', 'member']),
        label: z.string().trim().min(1).max(FLAIR_MAX),
        color: z.string().regex(/^#[0-9a-f]{6}$/),
      }),
    )
    .max(FLAIRS_MAX * 2),
};
const updateBody = z.strictObject(fields).partial();
const kind = z.enum(FORUM_KINDS).default('forum');
const createBody = z.strictObject({ ...updateBody.shape, name: fields.name, kind });
const kindQuery = z.object({ kind });
const params = z.object({ forumId: z.uuid() });

/** Foren einer Creator-Seite: Einstellungen für den Creator und die Übersicht für Besucher (FO-1, FO-2, FO-7, FO-10). */
export async function forumRoutes(app: App) {
  const { db, env } = app.ctx;
  const read = async (tx: DbLike, id: string) =>
    forumSettings(env, await tx.forums.findUniqueOrThrow({ where: { id }, include: forumInclude }));

  async function save(
    tx: DbLike,
    creator_id: string,
    forum_id: string,
    { access, auto, flairs, cover_media_id, ...data }: z.output<typeof updateBody>,
  ) {
    if (cover_media_id) await requireOwnImage(tx, creator_id, 'cover_media_id', cover_media_id);
    await tx.forums.update({
      where: { id: forum_id },
      data: { ...data, ...(cover_media_id !== undefined && { cover_media_id }), updated_at: new Date() },
    });
    // Meldungen und E-Mails nennen den Titel des verborgenen Themas.
    if (data.name)
      await tx.forum_threads.updateMany({ where: { forum_id, type: 'chat' }, data: { title: data.name } });
    if (access) {
      await requireTiers(
        tx,
        { id: creator_id },
        access.flatMap((r) => (r.kind === 'tier' ? [r.tier_id] : [])),
      );
      await tx.forum_access_rules.deleteMany({ where: { forum_id } });
      await tx.forum_access_rules.createMany({
        data: access.map(({ action, kind, tier_id }) => ({ creator_id, forum_id, action, kind, tier_id })),
        skipDuplicates: true,
      });
    }
    if (auto) await tx.forum_auto_rules.update({ where: { forum_id }, data: auto });
    if (flairs) {
      const kept = flairs.flatMap((flair) => flair.id ?? []);
      await tx.forum_flairs.deleteMany({ where: { forum_id, id: { notIn: kept } } });
      for (const [position, { id, ...flair }] of flairs.entries()) {
        if (!id) {
          await tx.forum_flairs.create({ data: { ...flair, position, creator_id, forum_id } });
          continue;
        }
        const { count } = await tx.forum_flairs.updateMany({
          where: { id, forum_id, kind: flair.kind },
          data: { ...flair, position },
        });
        if (!count) throw invalidField('flairs', 'not_found', 'Dieses Kennzeichen gibt es nicht');
      }
    }
  }

  app.get(
    '/forums',
    { config: { access: 'user', team: ['moderation'] }, schema: { querystring: kindQuery } },
    async (request) => {
      const { kind } = request.query;
      const rows = await db.forums.findMany({
        where: { creator_id: requireCreator(request).creatorId, kind, deleted_at: null },
        include: forumInclude,
        orderBy: [{ position: 'asc' }, { id: 'asc' }],
      });
      return { items: rows.map((row) => forumSettings(env, row)) };
    },
  );

  app.post(
    '/forums',
    { config: { access: 'user' }, schema: { body: createBody } },
    async (request, reply) => {
      const view = await editing(request, async (tx, { id: creator_id }) => {
        const { name, access, kind, ...rest } = request.body;
        const defaults = kind === 'chat' ? CHAT_DEFAULTS : FORUM_DEFAULTS;
        const position = await tx.forums.count({ where: { creator_id, kind, deleted_at: null } });
        if (position >= FORUMS_MAX) throw new Problem(409, 'limit_reached', 'Mehr Foren gehen nicht');
        // Unter /forum/moderation liegt die Moderation.
        const base = toSlug(name) || kind;
        const slug = await uniqueSlug(base === 'moderation' ? 'forum-moderation' : base, (startsWith) =>
          tx.forums.findMany({
            where: { creator_id, slug: { startsWith }, deleted_at: null },
            select: { slug: true },
          }),
        );
        const { id } = await tx.forums.create({
          data: { creator_id, kind, name, slug, position, forum_auto_rules: { create: defaults.auto } },
        });
        if (kind === 'chat')
          await tx.forum_threads.create({
            data: {
              creator_id,
              forum_id: id,
              user_id: requireAuth(request).userId,
              type: 'chat',
              title: name,
              slug: 'chat',
            },
          });
        await save(tx, creator_id, id, { ...rest, access: access ?? [...defaults.access] });
        if (!position) await enableFeature(tx, creator_id, 'forum');
        return read(tx, id);
      });
      return reply.code(201).send(view);
    },
  );

  app.put(
    '/forums/order',
    {
      config: { access: 'user' },
      schema: { body: z.strictObject({ forum_ids: z.array(z.uuid()).max(FORUMS_MAX) }) },
    },
    async (request, reply) => {
      await editing(request, async (tx, { id: creator_id }) => {
        const { forum_ids: ids } = request.body;
        const first = await tx.forums.findFirst({ where: { id: ids[0], creator_id } });
        const own = await tx.forums.findMany({
          where: { creator_id, kind: first?.kind ?? 'forum', deleted_at: null },
          select: { id: true },
        });
        if (own.length !== ids.length || own.some(({ id }) => !ids.includes(id)))
          throw invalidField('forum_ids', 'not_found', 'Die Liste nennt nicht genau die eigenen Foren');
        for (const [position, id] of ids.entries())
          await tx.forums.update({ where: { id }, data: { position } });
      });
      return reply.code(204).send();
    },
  );

  /** Die Adresse bleibt auch bei einem neuen Namen, damit geteilte Links gelten. */
  app.patch(
    '/forums/:forumId',
    { config: { access: 'user' }, schema: { params, body: updateBody } },
    (request) =>
      editing(request, async (tx, { id: creator_id }) => {
        const { forumId: id } = request.params;
        if (!(await tx.forums.count({ where: { id, creator_id, deleted_at: null } }))) throw notFound();
        await save(tx, creator_id, id, request.body);
        return read(tx, id);
      }),
  );

  app.delete(
    '/forums/:forumId',
    { config: { access: 'user' }, schema: { params } },
    async (request, reply) => {
      await editing(request, async (tx, { id: creator_id }) => {
        const { count } = await tx.forums.updateMany({
          where: { id: request.params.forumId, creator_id, deleted_at: null },
          data: { deleted_at: new Date() },
        });
        if (!count) throw notFound();
      });
      return reply.code(204).send();
    },
  );

  /** Übersicht für Besucher. Gesperrte Foren stehen mit dem Weg dorthin da. */
  app.get(
    '/creators/:handle/forums',
    { schema: { params: z.object({ handle: z.string().max(60) }), querystring: kindQuery } },
    async (request) => {
      const creator = await findPublicCreator(db, request.params.handle);
      const owner = isOwner(request.auth, creator.id);
      if (!owner && creator.status !== 'published') throw notFound();
      const viewer = await forumViewer(db, request, creator.id);
      const open = owner || (await forumsOpen(db, creator));
      const rows = open
        ? await db.forums.findMany({
            where: { creator_id: creator.id, kind: request.query.kind, deleted_at: null },
            include: forumInclude,
            orderBy: [{ position: 'asc' }, { id: 'asc' }],
          })
        : [];
      return {
        items: await forumViews(db, env, creator, rows, viewer),
        viewer: await viewerView(db, creator, viewer),
      };
    },
  );

  /** Vorschläge für Erwähnungen: wer in diesem Forum schon geschrieben hat, dazu der Creator. */
  app.get(
    '/forums/:forumId/members',
    {
      config: { access: 'user' },
      schema: { params, querystring: z.object({ query: z.string().trim().max(80).default('') }) },
    },
    async (request) => {
      const { forum, creator, viewer } = await openForum(db, request, { id: request.params.forumId });
      const rights = (await forumRights(db, viewer, [forum.id])).get(forum.id);
      if (!rights?.comment && !rights?.thread) throw notFound();
      const { query } = request.query;
      const members = await db.forum_members.findMany({
        where: {
          forum_id: forum.id,
          user_id: { notIn: [creator.owner_user_id, viewer.userId!] },
          users: { status: 'active', display_name: { startsWith: query, mode: 'insensitive' } },
        },
        orderBy: [{ reputation: 'desc' }, { user_id: 'asc' }],
        take: 8,
      });
      const people = members.map((m) => ({ forum_id: forum.id, user_id: m.user_id }));
      if (viewer.role !== 'creator' && creator.name.toLowerCase().startsWith(query.toLowerCase()))
        people.unshift({ forum_id: forum.id, user_id: creator.owner_user_id });
      const authorOf = await authorViews(db, env, creator, people);
      return { items: people.map(authorOf) };
    },
  );

  app.get('/forums/:forumId/ranking', { schema: { params } }, async (request) => {
    const { forum, creator, viewer } = await openForum(db, request, { id: request.params.forumId });
    const rights = (await forumRights(db, viewer, [forum.id])).get(forum.id);
    if (!rights?.read || (!forum.show_ranking && !moderates(viewer))) throw notFound();
    const members = await db.forum_members.findMany({
      where: {
        forum_id: forum.id,
        reputation: { gt: 0 },
        user_id: { not: creator.owner_user_id },
        users: { status: 'active' },
      },
      orderBy: [{ reputation: 'desc' }, { user_id: 'asc' }],
      take: 25,
    });
    const authorOf = await authorViews(db, env, creator, members);
    return { items: members.map(authorOf) };
  });

  app.put(
    '/forums/:forumId/members/:userId/flair',
    {
      config: { access: 'user', fromPages: true },
      schema: {
        params: params.extend({ userId: z.uuid() }),
        body: z.strictObject({ flair_id: z.uuid().nullable() }),
      },
    },
    async (request, reply) => {
      requireAuth(request);
      const { forumId, userId } = request.params;
      const { forum, creator } = await openForum(db, request, { id: forumId });
      await requireModerator(db, request, creator.id);
      const { flair_id } = request.body;
      if (flair_id && !forum.forum_flairs.some((f) => f.id === flair_id && f.kind === 'member'))
        throw invalidField('flair_id', 'not_found', 'Dieses Kennzeichen gibt es nicht');
      const { count } = await db.forum_members.updateMany({
        where: { forum_id: forum.id, user_id: userId },
        data: { flair_id },
      });
      if (!count) throw notFound();
      return reply.code(204).send();
    },
  );
}
