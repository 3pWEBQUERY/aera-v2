import { z } from 'zod';
import { toLocal } from '@aera/core/time';
import { addDaily, STATS_ZONE } from '../lib/daily';
import {
  website,
  imageIds,
  publicationIssue,
  type SavedTemplate,
  type Version,
  type Website,
} from '@aera/core/website';
import { Prisma, type DbLike, type creators, type creator_websites } from '@aera/db';
import { chatMessageViews } from '../lib/chat';
import { editing } from '../lib/creators';
import { commentTreeViews, forumRights, threadInclude, threadViews, type ForumViewer } from '../lib/forum';
import { Problem, invalidField, notFound } from '../lib/problem';
import { publishState } from '../lib/publish';
import { requestPageLocale } from '../lib/users';
import { destinations, previewReadsForum } from '../lib/website';
import { requireCreator } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const revision = z.number().int().nonnegative();
const patch = z.discriminatedUnion('action', [
  z.strictObject({ revision, action: z.literal('save'), site: website }),
  z.strictObject({
    revision,
    action: z.literal('template'),
    site: website,
    name: z.string().trim().min(1).max(64),
  }),
  z.strictObject({ revision, action: z.literal('remove'), id: z.uuid() }),
  z.strictObject({ revision, action: z.literal('discard') }),
]);
const publish = z.strictObject({ revision, basis: z.string().max(140), site: website.nullable() });
const changed = () => new Problem(409, 'page_changed', 'Diese Website wurde inzwischen bearbeitet.');
async function basis(db: DbLike, c: creators) {
  const creator_id = c.id;
  const home = await db.pages.findFirstOrThrow({
    where: { creator_id, kind: 'home' },
    select: { updated_at: true },
  });
  const theme = await db.themes.findUniqueOrThrow({ where: { creator_id }, select: { updated_at: true } });
  return [c.updated_at, theme.updated_at, home.updated_at].map((d) => d.toISOString()).join('/');
}
async function check(db: DbLike, c: creators, expected: number) {
  if (c.status === 'suspended' || c.status === 'deleted')
    throw new Problem(403, 'creator_suspended', 'Die Seite ist gesperrt.');
  const row = await db.creator_websites.findUnique({ where: { creator_id: c.id } });
  if ((row?.revision ?? 0) !== expected) throw changed();
  return row;
}
async function images(db: DbLike, creator_id: string, site?: Website) {
  const ids = site && imageIds(site);
  if (ids && !ids.length) return [];
  const rows = await db.media_assets.findMany({
    where: {
      creator_id,
      purpose: 'public_image',
      kind: 'image',
      status: 'ready',
      deleted_at: null,
      ...(ids && { id: { in: ids } }),
    },
    select: { id: true },
    orderBy: { id: 'desc' },
  });
  if (ids && rows.length !== ids.length)
    throw invalidField('img', 'not_found', 'Dieses Bild gehört nicht zur Seite oder ist nicht verfügbar.');
  return rows.map((r) => r.id);
}
const saved = (row: creator_websites | null) => (row?.templates ?? []) as unknown as SavedTemplate[];
const versions = (row: creator_websites | null) => (row?.history ?? []) as unknown as Version[];
const json = (value: unknown) => JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
async function put(
  tx: DbLike,
  id: string,
  data: Pick<
    Prisma.creator_websitesUncheckedCreateInput,
    'draft' | 'templates' | 'live' | 'history' | 'aliases'
  >,
) {
  return tx.creator_websites.upsert({
    where: { creator_id: id },
    create: { creator_id: id, revision: 1, ...data },
    update: { ...data, revision: { increment: 1 } },
  });
}
export async function websiteRoutes(app: App) {
  const url = '/creators/me/website';
  const { db, env } = app.ctx;
  // Der Editor meldet nur den Schritt, keine Kennungen von Besuchern oder Eingabedaten.
  app.post(
    url + '/social-events',
    {
      config: { access: 'user', perMinute: 30 },
      schema: { body: z.strictObject({ step: z.enum(['open', 'cancel', 'apply', 'within15', 'later']) }) },
    },
    async (req, reply) => {
      const { creatorId } = requireCreator(req);
      await addDaily(db, creatorId, toLocal(new Date(), STATS_ZONE).day, 'social_setup', req.body.step);
      return reply.code(204).send();
    },
  );
  // Keine Chat-Verbindung, Lesebestätigungen oder Moderationsdaten in der Vorschau.
  app.get(
    url + '/community/:forumId',
    {
      config: { access: 'user' },
      schema: {
        params: z.object({ forumId: z.uuid() }),
        querystring: z.object({
          thread_id: z.uuid().optional(),
          preview_as: z.enum(['visitor', 'follower', 'tier']).optional(),
          tier_id: z.uuid().optional(),
        }),
      },
    },
    async (request, reply) => {
      const { creatorId: creator_id, userId } = requireCreator(request);
      const { forumId: forum_id } = request.params;
      const { thread_id, preview_as, tier_id } = request.query;
      reply.header('Cache-Control', 'private, no-store');
      const forum = await db.forums.findFirst({
        where: {
          creator_id,
          id: forum_id,
          deleted_at: null,
          kind: thread_id ? 'forum' : 'chat',
          creators: {
            status: { in: ['draft', 'published'] },
            creator_features: { some: { feature: 'forum', enabled: true } },
          },
        },
        select: {
          creators: true,
          forum_access_rules: { where: { action: 'read' }, select: { kind: true, tier_id: true } },
        },
      });
      if (!forum) throw notFound();
      if (preview_as) {
        if (
          preview_as === 'tier' &&
          (!tier_id || !(await db.tiers.count({ where: { id: tier_id, creator_id } })))
        )
          throw notFound();
        const view = preview_as === 'tier' ? { kind: preview_as, tierId: tier_id! } : { kind: preview_as };
        if (!previewReadsForum(view, forum.forum_access_rules)) throw notFound();
      } else {
        const owner: ForumViewer = { role: 'creator', userId, readerId: userId };
        if (!(await forumRights(db, owner, [forum_id])).get(forum_id)?.read) throw notFound();
      }
      const thread = await db.forum_threads.findFirst({
        where: {
          creator_id,
          forum_id,
          deleted_at: null,
          post_id: null,
          status: 'visible',
          ...(thread_id ? { id: thread_id, type: { not: 'chat' } } : { type: 'chat' }),
        },
        include: threadInclude,
      });
      if (!thread) throw notFound();
      const visible = { status: 'visible', deleted_at: null };
      const rows = await db.forum_comments.findMany({
        where: { creator_id, forum_id, thread_id: thread.id, ...visible },
        orderBy: { id: 'desc' },
        take: 50,
        include: { _count: { select: { other_forum_comments: { where: visible } } } },
      });
      rows.reverse();
      const viewer: ForumViewer = { role: 'visitor', readerId: null, userId: null };
      const creator = forum.creators;
      if (!thread_id) return { messages: await chatMessageViews(db, env, creator, rows, viewer) };
      const [[detail], comments] = await Promise.all([
        threadViews(db, env, creator, [thread], viewer, {
          readable: new Set([forum_id]),
          full: true,
          locale: requestPageLocale(request),
        }),
        commentTreeViews(
          db,
          env,
          creator,
          rows.map((row) => ({ ...row, reply_count: row._count.other_forum_comments })),
          viewer,
        ),
      ]);
      return { thread: detail, comments };
    },
  );
  app.get(
    url,
    {
      config: { access: 'user' },
      schema: { querystring: z.object({ existing: z.literal('true').optional() }) },
    },
    async (req) => {
      const { creatorId: creator_id } = requireCreator(req);
      const row = await db.creator_websites.findUnique({ where: { creator_id } });
      // Bei klassischen Profilen braucht «Meine Seite» weder den Inhaltskatalog noch die Mediathek.
      if (req.query.existing && !row?.draft && !row?.live) throw notFound();
      const c = await db.creators.findUniqueOrThrow({ where: { id: creator_id } });
      const [targets, media, baseline] = await Promise.all([
        destinations(db, c),
        images(db, creator_id),
        basis(db, c),
      ]);
      return {
        revision: row?.revision ?? 0,
        basis: baseline,
        draft: row?.draft ?? null,
        live: row?.live ?? null,
        templates: saved(row),
        history: versions(row),
        targets,
        images: media,
      };
    },
  );
  app.patch(url, { config: { access: 'user' }, schema: { body: patch } }, (req) =>
    editing(req, async (tx, c) => {
      const body = req.body,
        row = await check(tx, c, body.revision);
      if ('site' in body) await images(tx, c.id, body.site);
      const list = saved(row);
      if (body.action === 'template') {
        if (list.length >= 16) throw invalidField('name', 'limit', 'Bis zu 16 eigene Vorlagen.');
        if (list.some((item) => item.name === body.name))
          throw invalidField('name', 'duplicate', 'Dieser Name ist belegt.');
        list.unshift({ id: crypto.randomUUID(), name: body.name, site: body.site });
      }
      const templates = body.action === 'remove' ? list.filter((v) => v.id !== body.id) : list;
      const stored = await put(
        tx,
        c.id,
        body.action === 'save'
          ? { draft: json(body.site) }
          : body.action === 'discard'
            ? { draft: Prisma.DbNull }
            : { templates: json(templates) },
      );
      return {
        revision: stored.revision,
        ...((body.action === 'template' || body.action === 'remove') && { templates }),
      };
    }),
  );
  app.post(url + '/publish', { config: { access: 'second_factor' }, schema: { body: publish } }, (req) =>
    editing(
      req,
      async (tx, c) => {
        const { revision, site } = req.body;
        const row = await check(tx, c, revision);
        if (!row?.live && (!site || req.body.basis !== (await basis(tx, c)))) throw changed();
        const usesProfile = (doc: Website) =>
          doc.pages.some((p) => p.blocks.some((b) => b.visible && b.social));
        const before = row?.live && usesProfile(website.parse(row.live));
        const after = site && usesProfile(site);
        const aliases = { ...((row?.aliases ?? {}) as Record<string, string>) };
        if (site) {
          const pilot = env.SOCIAL_CREATOR_HANDLES?.trim();
          if (pilot && after && !pilot.split(',').some((v) => v.trim() === c.handle) && !before)
            throw invalidField(
              'site',
              'invalid',
              'Dein Social-Profil bleibt bis zur Freigabe als Entwurf verfügbar.',
            );
          await images(tx, c.id, site);
          const issue = publicationIssue(site, await destinations(tx, c));
          if (issue) throw invalidField('site', 'invalid', issue);
          const old = row?.live ? website.parse(row.live) : null;
          // Nur noch vorhandene Unterseiten reservieren ihre früheren Adressen.
          const slugs = new Map(site.pages.map((p) => [p.id, p.slug]));
          for (const [slug, id] of Object.entries(aliases)) if (!slugs.has(id)) delete aliases[slug];
          for (const p of old?.pages ?? [])
            if (p.slug && slugs.has(p.id) && slugs.get(p.id) !== p.slug) aliases[p.slug] = p.id;
          for (const p of site.pages) {
            if (Object.hasOwn(aliases, p.slug) && aliases[p.slug] !== p.id)
              throw invalidField(
                'slug',
                'reserved',
                'Diese Adresse leitet noch auf eine andere Seite weiter.',
              );
            delete aliases[p.slug];
          }
          if (c.status === 'draft') {
            const { missing } = await publishState(tx, c);
            if (missing.length)
              throw new Problem(
                409,
                'publish_incomplete',
                'Die Einrichtung ist noch nicht abgeschlossen.',
                missing.map((field) => ({ field, code: 'missing', message: 'Noch offen' })),
              );
            await tx.creators.update({
              where: { id: c.id },
              data: { status: 'published', published_at: c.published_at ?? new Date() },
            });
          }
        }
        if (Boolean(before) !== Boolean(after))
          await addDaily(
            tx,
            c.id,
            toLocal(new Date(), STATS_ZONE).day,
            'social_setup',
            after ? 'activated' : 'restored',
          );
        const history = [{ date: new Date().toISOString(), site: row?.live ?? null }, ...versions(row)].slice(
          0,
          20,
        );
        const stored = await put(tx, c.id, {
          live: site ? json(site) : Prisma.DbNull,
          ...(site && { draft: Prisma.DbNull }),
          history: json(history),
          aliases: json(aliases),
        });
        return {
          revision: stored.revision,
          history,
          basis: await basis(tx, await tx.creators.findUniqueOrThrow({ where: { id: c.id } })),
        };
      },
      { timeout: 15000 },
    ),
  );
}
