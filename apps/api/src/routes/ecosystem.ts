import { z } from 'zod';
import { findPackages } from '../lib/sponsoring-packages';
import {
  packageQuery,
  appSchema,
  setupSchema,
  progressSchema,
  forgetSchema,
  sponsorSchema,
} from '@aera/core/ecosystem';
import { createToken, hashToken } from '@aera/core/tokens';
import { CREATOR_TYPES } from '@aera/core/onboarding';
import { creatorUrl, sponsoringUrl } from '@aera/core/page';
import { requireAuth, requireCreator } from '../plugins/sessions';
import { editing } from '../lib/creators';
import { invalidField, notFound, Problem, unauthorized } from '../lib/problem';
import { activity, kitPDF, mediaKit, publicKit, statistics, studioKit } from '../lib/ecosystem';
import { fanPass, guideId, progress } from '../lib/fan-pass';
import { view } from '../lib/episodes';
import { requestOffers } from '../lib/requests';
import type { App } from '../plugins/validation';

const config = { access: 'user' } as const;
const kitQuery = z.object({ handle: z.string().min(1).max(40) });
const conflict = () =>
  new Problem(409, 'revision_changed', 'Die Daten haben sich geändert. Bitte neu laden.');
export async function ecosystemRoutes(app: App) {
  const { db, env } = app.ctx;
  app.get('/me/fan-pass', { config }, async (req, reply) => {
    reply.header('cache-control', 'private, no-store');
    return fanPass(db, requireAuth(req).userId, env.WEB_ORIGIN);
  });
  app.post('/episodes/progress', { config, schema: { body: progressSchema } }, async (req) => {
    const user_id = requireAuth(req).userId;
    const { id: episode_id, version, revision, done, planned_on, servings, note } = req.body;
    return db.$transaction(async (tx) => {
      await tx.$queryRaw`select id from creator_episodes where id=${episode_id}::uuid for share`;
      const row = await tx.creator_episodes.findFirst({
        where: { id: episode_id, published_at: { not: null }, creators: { status: 'published' } },
      });
      if (!row) throw notFound();
      if (row.version !== version) throw conflict();
      const { content } = view(row);
      if (done.some((i) => i >= content.steps.length))
        throw invalidField('done', 'invalid', 'Unbekannter Schritt');
      const guide = guideId(content);
      const where = { user_id, episode_id };
      const prior = await tx.episode_progress.findUnique({ where: { user_id_episode_id: where } });
      if ((prior?.revision ?? 0) !== revision) throw conflict();
      const complete = content.steps.length > 0 && done.length === content.steps.length;
      const data = {
        guide,
        done,
        planned_on,
        note,
        servings: content.field === 'cooking' ? servings : content.servings,
        updated_at: new Date(),
        completed_at: complete
          ? prior?.guide === guide && prior.completed_at
            ? prior.completed_at
            : new Date()
          : null,
        revision: revision + 1,
      };
      const write = prior
        ? await tx.episode_progress.updateMany({ where: { ...where, revision }, data })
        : await tx.episode_progress.createMany({ data: [{ ...where, ...data }], skipDuplicates: true });
      if (!write.count) throw conflict();
      return { progress: progress({ ...where, ...data }, content) };
    });
  });
  app.post('/episodes/forget', { config, schema: { body: forgetSchema } }, async (req) => {
    const { id: episode_id, revision } = req.body;
    const { count } = await db.episode_progress.deleteMany({
      where: { episode_id, user_id: requireAuth(req).userId, revision },
    });
    if (!count) throw notFound();
    return { removed: true };
  });
  app.get('/ecosystem/studio', { config }, async (req, reply) => {
    reply.header('cache-control', 'private, no-store');
    const { creatorId: id } = requireCreator(req);
    return studioKit(db, await db.creators.findUniqueOrThrow({ where: { id } }));
  });
  app.put('/ecosystem/setup', { config, schema: { body: setupSchema } }, async (req) =>
    editing(req, async (tx, c) => {
      const { revision, ...data } = req.body;
      const creator_id = c.id;
      const prior = await tx.creator_ecosystems.findUnique({ where: { creator_id } });
      if ((prior?.revision ?? 0) !== revision) throw conflict();
      if (data.listed && !prior?.listed && c.status !== 'published')
        throw new Problem(409, 'page_offline', 'Veröffentliche zuerst deine Creator-Seite.');
      // Bereits gewählte Pakete können vorübergehend unverkäuflich sein. Nur neue Zuordnungen freigeben.
      const additions = data.package_ids.filter((id) => !prior?.package_ids.includes(id));
      if (additions.length) {
        const available = await requestOffers(tx, c);
        if (additions.some((id) => !available.some((row) => row.id === id))) throw notFound();
      }
      const next = { ...data, revision: revision + 1, updated_at: new Date() };
      await tx.creator_ecosystems.upsert({
        where: { creator_id },
        create: { creator_id, ...next },
        update: next,
      });
      return { revision: next.revision };
    }),
  );
  app.put('/ecosystem/disclosure', { config, schema: { body: sponsorSchema } }, async (req) =>
    editing(req, async (tx, c) => {
      const { post_id: id, name } = req.body;
      const { count } = await tx.posts.updateMany({
        where: { id, creator_id: c.id, status: 'published', deleted_at: null },
        data: { sponsor_name: name || null, updated_at: new Date() },
      });
      if (!count) throw notFound();
      return { id };
    }),
  );
  app.get(
    '/sponsoring',
    {
      schema: {
        querystring: z.object({
          q: z.string().trim().max(80).default(''),
          field: z.enum(CREATOR_TYPES).optional(),
          page: z.coerce.number().int().min(1).max(10000).default(1),
        }),
      },
    },
    async (req) => {
      const { page, field } = req.query;
      const q = req.query.q.replace(/^@/, '').replace(/[\\%_]/g, '\\$&');
      const rows = await db.creators.findMany({
        where: {
          status: 'published',
          creator_ecosystems: { listed: true },
          users_creators_owner_user_idTousers: {
            status: 'active',
            deletion_requests: { isNot: { status: 'scheduled' } },
          },
          ...(field && { creator_types: { has: field } }),
          ...(q && {
            OR: [
              { handle: { contains: q, mode: 'insensitive' } },
              { name: { contains: q, mode: 'insensitive' } },
              { creator_ecosystems: { pitch: { contains: q, mode: 'insensitive' } } },
            ],
          }),
        },
        select: {
          name: true,
          handle: true,
          creator_types: true,
          creator_ecosystems: { select: { pitch: true } },
        },
        orderBy: { handle: 'asc' },
        skip: (page - 1) * 18,
        take: 19,
      });
      return {
        items: rows.slice(0, 18).map((c) => ({
          handle: c.handle,
          name: c.name,
          fields: c.creator_types,
          pitch: c.creator_ecosystems!.pitch,
        })),
        more: rows.length > 18,
      };
    },
  );
  app.get('/sponsoring/packages', { schema: { querystring: packageQuery } }, async (req, reply) => {
    reply.header('cache-control', 'no-store');
    return findPackages(db, req.query);
  });
  app.get('/sponsoring/kit', { schema: { querystring: kitQuery } }, async (req) =>
    mediaKit(db, req.query.handle),
  );
  app.get(
    '/sponsoring/kit.pdf',
    {
      config: { perMinute: 15 },
      schema: { querystring: kitQuery.extend({ lang: z.enum(['de', 'en']).default('de') }) },
    },
    async (req, reply) => {
      const kit = await mediaKit(db, req.query.handle);
      const file = await kitPDF(kit, env.WEB_ORIGIN, req.query.lang === 'de');
      return reply
        .header('cache-control', 'no-store')
        .header('content-disposition', 'attachment; filename="Ovateo-Media-Kit.pdf"')
        .type('application/pdf')
        .send(file);
    },
  );
  app.post(
    '/extensions/create',
    { config: { ...config, perMinute: 10 }, schema: { body: appSchema } },
    async (req, reply) =>
      editing(req, async (tx, c) => {
        if ((await tx.creator_apps.count({ where: { creator_id: c.id } })) >= 12)
          throw new Problem(409, 'limit_reached', 'Höchstens zwölf Zugänge.');
        const token = 'ov_ext_' + createToken();
        const { id } = await tx.creator_apps.create({
          data: { creator_id: c.id, ...req.body, token_hash: hashToken(token) },
        });
        reply.header('cache-control', 'private, no-store');
        return { id, token };
      }),
  );
  app.post(
    '/extensions/rotate',
    { config: { ...config, perMinute: 10 }, schema: { body: z.strictObject({ id: z.uuid() }) } },
    async (req, reply) =>
      editing(req, async (tx, c) => {
        // Eine neue ID verhindert, dass ein zweites Fenster denselben Schlüssel erneut wechselt.
        const previous = await tx.creator_apps.findFirst({
          where: { id: req.body.id, creator_id: c.id },
          select: { name: true, scopes: true },
        });
        if (!previous) throw notFound();
        const token = 'ov_ext_' + createToken();
        await tx.creator_apps.delete({ where: { id: req.body.id } });
        const { id } = await tx.creator_apps.create({
          data: { ...previous, creator_id: c.id, token_hash: hashToken(token) },
        });
        reply.header('cache-control', 'private, no-store');
        return { id, token };
      }),
  );
  app.post(
    '/extensions/revoke',
    { config, schema: { body: z.strictObject({ id: z.uuid() }) } },
    async (req) =>
      editing(req, async (tx, c) => {
        const { count } = await tx.creator_apps.deleteMany({ where: { creator_id: c.id, id: req.body.id } });
        if (!count) throw notFound();
        return { removed: true };
      }),
  );
  app.get('/extensions/feed', { config: { perMinute: 90 } }, async (req, reply) => {
    reply.header('cache-control', 'private, no-store');
    const token = /^Bearer (ov_ext_[A-Za-z0-9_-]{43})$/.exec(req.headers.authorization ?? '')?.[1];
    if (!token) throw unauthorized();
    const key = await db.creator_apps.findUnique({
      where: { token_hash: hashToken(token) },
      include: { creators: { select: { handle: true, name: true, status: true } } },
    });
    if (!key || key.creators.status !== 'published') throw unauthorized();
    const { creator_id, scopes, creators: c } = key;
    const home = creatorUrl(env.WEB_ORIGIN, c.handle);
    const [episodes, metrics, kit] = await Promise.all([
      scopes.includes('episodes')
        ? db.creator_episodes.findMany({
            where: { creator_id, published_at: { not: null } },
            orderBy: { published_at: 'desc' },
          })
        : null,
      scopes.includes('activity')
        ? Promise.all([statistics(db, creator_id), activity(db, creator_id)])
        : null,
      scopes.includes('sponsoring') ? publicKit(db, c.handle, creator_id) : null,
    ]);
    if (!key.last_used_at || Date.now() - key.last_used_at.getTime() >= 60000)
      await db.creator_apps.updateMany({ where: { id: key.id }, data: { last_used_at: new Date() } });
    return {
      version: 1,
      ...(scopes.includes('profile') && { profile: { name: c.name, handle: c.handle, url: home } }),
      ...(scopes.includes('sponsoring') && {
        sponsoring: kit
          ? {
              url: sponsoringUrl(env.WEB_ORIGIN, c.handle),
              pitch: kit.pitch,
              fields: kit.fields,
              packages: kit.packages,
            }
          : null,
      }),
      ...(episodes && {
        episodes: episodes.map((row) => {
          const e = view(row);
          return {
            id: e.id,
            title: e.content.title,
            field: e.content.field,
            live: e.live,
            url: home + '/serie/' + e.id,
          };
        }),
      }),
      ...(metrics && {
        activity: {
          ...metrics[0],
          saved: metrics[1].reduce((n, x) => n + x.saved, 0),
          completed: metrics[1].reduce((n, x) => n + x.completed, 0),
        },
      }),
    };
  });
}
