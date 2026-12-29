import { z } from 'zod';
import { blueprint, starter } from '@aera/core/episodes';
import { enableFeature } from '../lib/page';
import {
  episodeContent,
  destination,
  type Desk,
  type Reading,
  type Signal,
  type Summary,
} from '@aera/core/episodes';
import { creatorUrl } from '@aera/core/page';
import { PROMO_CODES_MAX } from '@aera/core/promo';
import type { creator_episodes, DbLike } from '@aera/db';
import { editing, features, paidOffersVisible, requireOwnImage } from '../lib/creators';
import { catalog, tally, view, episodeRevenue } from '../lib/episodes';
import { dataSchema } from '../lib/onboarding';
import { notFound, Problem, invalidField } from '../lib/problem';
import { countable } from '../lib/daily';
import { episodeSponsors, publicCredit, eligible } from '../lib/sponsors';
import { partnerContent, releasePlacement } from '../lib/episode-partners';
import { participation } from '../lib/fan-pass';
import { episodePanelRoutes, studioPanel } from './episode-panel';
import { requireCreator, requireAuth, needsSecondFactor } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const owner = { access: 'user' } as const;
const handle = z.string().min(1).max(40);
const byCreator = z.object({ handle });
const publicId = byCreator.extend({ id: z.uuid() });
const revision = { id: z.uuid(), version: z.int().positive() };
const save = z.strictObject({
  content: episodeContent,
  prior: z.strictObject(revision).nullable(),
  publish: z.boolean(),
});
const control = z.strictObject({
  ...revision,
  action: z.enum(['start', 'end', 'pin', 'hide', 'delete']),
  offer: z.uuid().optional(),
  minutes: z.int().min(1).max(240).optional(),
  discount: z.int().min(5).max(90).optional(),
});
const conflict = (code = 'episode_changed') =>
  new Problem(409, code, 'Bitte prüfe den aktuellen Stand der Folge');
const online = { status: 'published' };
const visible = { published_at: { not: null }, creators: online };
const active = { started_at: { not: null }, ended_at: null };

async function owned(
  db: DbLike,
  creator_id: string,
  { id, version }: z.infer<typeof control> | NonNullable<z.infer<typeof save>['prior']>,
) {
  const row = await db.creator_episodes.findFirst({ where: { id, creator_id } });
  if (!row) throw notFound();
  if (row.version !== version) throw conflict();
  return row;
}
async function stopSale(db: DbLike, row: creator_episodes) {
  if (row.sale_id)
    await db.promo_codes.updateMany({
      where: { id: row.sale_id, creator_id: row.creator_id, archived_at: null },
      data: { archived_at: new Date() },
    });
}
export async function episodeRoutes(app: App) {
  const { db, env } = app.ctx;
  episodePanelRoutes(app);
  const home = (handle: string) => creatorUrl(env.WEB_ORIGIN, handle);
  app.post(
    '/episodes/template',
    { config: owner, schema: { body: z.strictObject({ blueprint, appearance: z.boolean() }) } },
    async (req) =>
      editing(req, async (tx, c) => {
        const plan = req.body.blueprint;
        const {
          theme: { color, ...theme },
          features: tools,
        } = starter(plan);
        const current = await features(tx, c.id);
        for (const feature of tools) if (!current.has(feature)) await enableFeature(tx, c.id, feature);
        if (req.body.appearance)
          await tx.themes.update({
            where: { creator_id: c.id },
            data: { ...theme, accent_color: color, background_color: null, text_color: null },
          });
        await tx.creators.update({
          where: { id: c.id },
          data: { onboarding_data: { ...dataSchema.parse(c.onboarding_data), blueprint: plan } },
        });
        return { blueprint: plan };
      }),
  );
  app.get(
    '/episodes/studio',
    { config: owner, schema: { querystring: z.object({ view: z.literal('remote').optional() }) } },
    async (req, reply) => {
      reply.header('cache-control', 'private, no-store');
      const { creatorId: creator_id } = requireCreator(req);
      const c = await db.creators.findUniqueOrThrow({ where: { id: creator_id } });
      // Mobile remotes refresh during a broadcast. Never load the catalogue, posts or revenue for them.
      if (req.query.view === 'remote') {
        const [live, on] = await Promise.all([
          db.creator_episodes.findFirst({ where: { creator_id, published_at: { not: null }, ...active } }),
          features(db, creator_id),
        ]);
        const [panel, counts, rows] = await Promise.all([
          studioPanel(db, live ?? undefined),
          live ? tally(db, [live.id]) : null,
          live
            ? [live]
            : db.creator_episodes.findMany({
                where: { creator_id, published_at: { not: null }, started_at: null, ended_at: null },
                orderBy: { updated_at: 'desc' },
              }),
        ]);
        const sponsors = await episodeSponsors(
          db,
          rows.map((row) => row.id),
        );
        const items = rows.map((row) => {
          const { id, version, content, live, votes, activeUntil } = view(row, counts?.get(row.id));
          const { title, question, choices, closed } = content;
          return {
            id,
            version,
            live,
            title,
            question,
            choices,
            closed,
            sponsor: sponsors.get(id),
            votes: live ? votes : [],
            activeUntil,
          };
        });
        return {
          panel,
          items,
          handle: c.handle,
          stream: on.has('stream_tools'),
          online: c.status === 'published',
        };
      }
      const [rows, offers, on, paid, posts] = await Promise.all([
        db.creator_episodes.findMany({ where: { creator_id }, orderBy: { updated_at: 'desc' } }),
        catalog(db, env, c),
        features(db, creator_id),
        paidOffersVisible(db, creator_id),
        db.posts.findMany({
          where: { creator_id, status: 'published', deleted_at: null },
          select: { id: true, title: true },
          orderBy: { published_at: 'desc' },
        }),
      ]);
      const ids = rows.map((r) => r.id);
      const [counts, revenue, panel, sponsors] = await Promise.all([
        tally(db, ids),
        episodeRevenue(db, creator_id, ids),
        studioPanel(
          db,
          rows.find((r) => r.started_at && !r.ended_at),
        ),
        episodeSponsors(db, ids),
      ]);
      return {
        panel,
        items: rows.map((r) => ({ ...view(r, counts.get(r.id)), sponsor: sponsors.get(r.id) })),
        offers,
        posts: posts.map((p) => ({ ...p, title: p.title ?? '–' })),
        url: home(c.handle),
        handle: c.handle,
        plan: dataSchema.parse(c.onboarding_data).blueprint ?? null,
        stream: on.has('stream_tools'),
        paid,
        online: c.status === 'published',
        revenue,
      } satisfies Desk;
    },
  );
  app.post('/episodes/save', { config: owner, schema: { body: save } }, async (req) =>
    editing(req, async (tx, c) => {
      const { content, prior, publish } = req.body;
      if (prior)
        await tx.$queryRaw`select id from creator_episodes where id=${prior.id}::uuid and creator_id=${c.id}::uuid for update`;
      const row = prior ? await owned(tx, c.id, prior) : null;
      if (row?.started_at && !row.ended_at) throw conflict('episode_live');
      if (row) {
        const before = view(row);
        if (
          (before.content.question !== content.question ||
            JSON.stringify(before.content.choices) !== JSON.stringify(content.choices)) &&
          (await tx.episode_votes.count({ where: { episode_id: row.id } }))
        )
          throw conflict('poll_locked');
        if (!publish || partnerContent(before.content) !== partnerContent(content))
          await releasePlacement(tx, row.id);
      }
      const images = new Set([content.cover, ...content.steps.map((s) => s.image)]);
      for (const img of images) if (img) await requireOwnImage(tx, c.id, 'image', img);
      if (
        content.extra &&
        !(await tx.posts.count({
          where: { id: content.extra, creator_id: c.id, status: 'published', deleted_at: null },
        }))
      )
        throw invalidField('extra', 'missing', 'Beitrag fehlt');
      if (content.offers.length) {
        const matches = await catalog(tx, env, c);
        if (content.offers.some((id) => !matches.some((o) => o.id === id)))
          throw invalidField('offers', 'missing', 'Angebot fehlt');
      }
      if (publish && c.status !== 'published') throw conflict('page_offline');
      if (
        publish &&
        !content.steps.length &&
        !content.question &&
        !content.offers.length &&
        !content.replay &&
        !content.extra
      )
        throw invalidField('steps', 'empty', 'Inhalt fehlt');
      const data = {
        content,
        published_at: publish ? (row?.published_at ?? new Date()) : null,
        updated_at: new Date(),
      };
      const result = row
        ? await tx.creator_episodes.update({
            where: { id: row.id },
            data: { ...data, version: { increment: 1 } },
          })
        : await tx.creator_episodes.create({ data: { ...data, creator_id: c.id } });
      return { id: result.id };
    }),
  );
  app.post('/episodes/control', { config: owner, schema: { body: control } }, async (req) =>
    editing(req, async (tx, c) => {
      const { action, minutes, discount, offer } = req.body;
      const row = await owned(tx, c.id, req.body);
      const item = view(row);
      const now = new Date();
      const where = { id: row.id };
      const changed = { version: { increment: 1 }, updated_at: now };
      if (action === 'delete') {
        if (item.live || item.published) throw conflict();
        await tx.creator_episodes.delete({ where });
        return { id: row.id };
      }
      if (action === 'start' || action === 'pin') {
        if (!item.published || c.status !== 'published' || !(await features(tx, c.id)).has('stream_tools'))
          throw conflict('stream_off');
      }
      if (action === 'start') {
        if (row.started_at || (await tx.creator_episodes.count({ where: { creator_id: c.id, ...active } })))
          throw conflict('episode_live');
        await tx.creator_episodes.update({ where, data: { ...changed, started_at: now } });
      } else {
        if (!item.live || !row.started_at) throw conflict();
        await stopSale(tx, row);
        if (action === 'pin') {
          if (
            !minutes ||
            !offer ||
            (!item.content.offers.includes(offer) && item.content.offers.length >= 30) ||
            item.moments.length >= 200
          )
            throw invalidField('offer', 'invalid', 'Angebot prüfen');
          const current = (await catalog(tx, env, c, [offer]))[0];
          if (!current || current.left === 0 || current.restricted) throw conflict('offer_unavailable');
          const active_until = new Date(now.getTime() + minutes * 60000);
          let sale_id: string | null = null;
          if (discount) {
            if (!current.fixed || current.kind === 'bundle') throw conflict('offer_unavailable');
            if (
              (await tx.promo_codes.count({ where: { creator_id: c.id, archived_at: null } })) >=
              PROMO_CODES_MAX
            )
              throw conflict('too_many_promo_codes');
            const sale = await tx.promo_codes.create({
              data: {
                creator_id: c.id,
                name: 'Live · ' + item.content.title.slice(0, 48),
                percent_off: discount * 100,
                applies_to: current.kind,
                ...(current.kind === 'tier' ? { tier_id: offer } : { product_id: offer }),
                starts_at: now,
                ends_at: active_until,
                duration_months: 1,
              },
            });
            sale_id = sale.id;
          }
          const moment = {
            id: offer,
            second: Math.max(0, Math.floor((now.getTime() - row.started_at.getTime()) / 1000)),
          };
          await tx.creator_episodes.update({
            where,
            data: {
              ...changed,
              active_until,
              sale_id,
              moments: [...item.moments, moment],
              ...(!item.content.offers.includes(offer) && {
                content: { ...item.content, offers: [...item.content.offers, offer] },
              }),
            },
          });
        } else
          await tx.creator_episodes.update({
            where,
            data: {
              ...changed,
              active_until: null,
              sale_id: null,
              ...(action === 'end' && { ended_at: now, live_panel: null }),
            },
          });
      }
      return { id: row.id };
    }),
  );

  app.get('/episodes/index', { schema: { querystring: byCreator } }, async (req) => {
    const rows = await db.creator_episodes.findMany({
      where: { ...visible, creators: { ...online, handle: req.query.handle } },
      orderBy: { published_at: 'desc' },
    });
    const sponsors = await episodeSponsors(
      db,
      rows.map((r) => r.id),
    );
    return {
      items: rows
        .map((row) => {
          const { content, id, live } = view(row);
          return {
            id,
            live,
            title: content.title,
            sponsor: sponsors.get(id),
            cover: content.cover,
            field: content.field,
          } satisfies Summary;
        })
        .sort((a, b) => Number(b.live) - Number(a.live)),
    };
  });

  // OBS und Zuschauer fragen dieselbe öffentliche Einblendung ab. Parallele
  // Abrufe teilen sich die laufende Abfrage, nie die Sitzung eines Fans.
  const inFlight = new Map<string, Promise<{ signal: Signal | null }>>();
  async function currentSignal(handle: string) {
    const row = await db.creator_episodes.findFirst({
      where: {
        ...visible,
        ...active,
        creators: {
          ...online,
          handle,
          creator_features: { some: { feature: 'stream_tools', enabled: true } },
        },
      },
      include: { creators: true },
    });
    if (!row) return { signal: null };
    const item = view(row);
    const c = row.creators;
    const id = item.moments.at(-1)?.id;
    const offer =
      id && row.active_until && row.active_until > new Date() ? (await catalog(db, env, c, [id]))[0] : null;
    const signal: Signal = {
      id: item.id,
      title: item.content.title,
      url:
        offer && offer.left !== 0 && !offer.restricted
          ? destination(home(c.handle), offer, item.id, true)
          : home(c.handle) + '/serie/' + item.id,
      offer: offer ?? null,
      until: item.activeUntil,
    };

    return { signal };
  }
  app.get(
    '/episodes/signal',
    { config: { perMinute: 180 }, schema: { querystring: byCreator } },
    async (req) => {
      const { handle } = req.query;
      const pending = inFlight.get(handle);
      if (pending) return pending;
      const next = currentSignal(handle).finally(() => inFlight.delete(handle));
      inFlight.set(handle, next);
      return next;
    },
  );
  app.get('/episodes/read', { schema: { querystring: publicId } }, async (req, reply): Promise<Reading> => {
    reply.header('cache-control', 'private, no-store');
    const userId = req.auth && !needsSecondFactor(req.auth) ? req.auth.userId : undefined;
    const { id, handle } = req.query;
    const row = await db.creator_episodes.findFirst({
      where: { id, ...visible, creators: { ...online, handle } },
      include: { creators: true },
    });
    if (!row) throw notFound();
    const { content } = view(row);
    const [counts, choice, offers, extra, engagement, credit] = await Promise.all([
      tally(db, [id]),
      userId
        ? db.episode_votes.findUnique({
            where: { episode_id_user_id: { episode_id: id, user_id: userId } },
          })
        : null,
      catalog(db, env, row.creators, content.offers),
      content.extra && (await features(db, row.creator_id)).has('posts')
        ? db.posts.findFirst({
            where: { creator_id: row.creator_id, id: content.extra, status: 'published', deleted_at: null },
            select: { slug: true },
          })
        : null,
      participation(db, row.creator_id, id, content, userId),
      publicCredit(db, id).then((link) => link?.credit),
    ]);
    return {
      ...engagement,
      episode: { ...view(row, counts.get(id)), sponsor: credit?.brand, credit },
      offers,
      choice: choice?.choice ?? null,
      extra: extra?.slug ?? null,
      home: home(handle),
      creator: row.creators.name,
    };
  });
  app.post(
    '/episodes/credit',
    {
      config: { perMinute: 30, fromPages: true },
      schema: {
        body: z.strictObject({
          episode: z.uuid(),
          since: z.iso.datetime(),
          event: z.enum(['view', 'click']),
        }),
      },
    },
    async (req, reply) => {
      const { episode, since, event } = req.body;
      const link = await publicCredit(db, episode);
      if (!link || link.credit.since !== since || (event === 'click' && !link.credit.destination))
        throw notFound();
      if (
        !countable(link.creatorId, req.auth, req.headers['user-agent']) ||
        req.headers.dnt === '1' ||
        req.headers['sec-gpc'] === '1'
      )
        return reply.code(204).send();
      // Bind delayed browser events to this approval only. Keep aggregate counts, no visitor ids.
      const result = await db.episode_partners.updateMany({
        where: {
          episode_id: episode,
          approved_at: new Date(since),
          creator_episodes: { published_at: { not: null } },
          brand_proposals: eligible,
        },
        data: event === 'click' ? { clicks: { increment: 1 } } : { impressions: { increment: 1 } },
      });
      if (!result.count) throw notFound();
      return reply.code(204).send();
    },
  );
  app.post(
    '/episodes/vote',
    {
      config: { access: 'user', perMinute: 30 },
      schema: { body: z.strictObject({ ...revision, choice: z.int().min(0).max(5) }) },
    },
    async (req) => {
      const { id, choice, version } = req.body;
      const user_id = requireAuth(req).userId;
      return db.$transaction(async (tx) => {
        await tx.$queryRaw`select id from creator_episodes where id=${id}::uuid for share`;
        const row = await tx.creator_episodes.findFirst({ where: { id, ...visible } });
        if (!row) throw notFound();
        const { content } = view(row);
        if (row.version !== version || content.closed || !content.choices[choice]) throw conflict();
        await tx.episode_votes.upsert({
          where: { episode_id_user_id: { episode_id: id, user_id } },
          create: { episode_id: id, user_id, choice },
          update: { choice },
        });
        return { choice };
      });
    },
  );
}
