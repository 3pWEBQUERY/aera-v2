import type { creators, Prisma } from '@aera/db';
import type { FastifyRequest } from 'fastify';
import { z } from 'zod';
import {
  creatorImages,
  features,
  findPublicCreator,
  isOwner,
  paidOffersVisible,
  themeView,
} from '../lib/creators';
import { pageInclude, pageView } from '../lib/page';
import { pageQuery } from '../lib/pagination';
import { postInclude, postViews, type Viewer } from '../lib/posts';
import { currentPrices, priceView } from '../lib/prices';
import { notFound, Problem } from '../lib/problem';
import { byPrice, tierInclude, tierViews } from '../lib/tiers';
import { requestLocale } from '../lib/users';
import { requireAuth } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const handleParams = z.object({ handle: z.string().max(60) });
const preview = {
  preview_as: z.enum(['visitor', 'follower', 'tier']).optional(),
  tier_id: z.uuid().optional(),
};
type Preview = { preview_as?: 'visitor' | 'follower' | 'tier'; tier_id?: string };

/** Zeitpunkt und ID des letzten Beitrags; die ID allein reicht nicht, weil Entwürfe später erscheinen. */
const postCursor = z
  .string()
  .transform((v) => Buffer.from(v, 'base64url').toString().split('|'))
  .pipe(z.tuple([z.iso.datetime(), z.uuid()]));

export async function publicPageRoutes(app: App) {
  const { db, env } = app.ctx;

  /** Entwürfe sieht nur der Inhaber, und nur in der Ansicht als Fan (MB-3). */
  async function open(request: FastifyRequest, handle: string, { preview_as, tier_id }: Preview) {
    const creator = await findPublicCreator(db, handle);
    const { auth } = request;
    if (preview_as) {
      if (!isOwner(auth, creator.id) || creator.status === 'suspended') throw notFound();
      if (preview_as !== 'tier') return { creator, viewer: { kind: preview_as } satisfies Viewer };
      const tier = await db.tiers.count({ where: { id: tier_id ?? '', creator_id: creator.id } });
      if (!tier_id || !tier) throw notFound();
      return { creator, viewer: { kind: 'tier', tierId: tier_id } satisfies Viewer };
    }
    if (creator.status !== 'published') throw notFound();
    return { creator, viewer: { kind: 'user', userId: auth?.userId ?? null } satisfies Viewer };
  }

  const membership = (creator: creators, viewer: Viewer) =>
    viewer.kind === 'user' && viewer.userId
      ? db.entitlements.findFirst({
          where: {
            creator_id: creator.id,
            user_id: viewer.userId,
            resource_type: 'tier',
            revoked_at: null,
            starts_at: { lte: new Date() },
            OR: [{ ends_at: null }, { ends_at: { gt: new Date() } }],
          },
          orderBy: { created_at: 'desc' },
        })
      : null;

  app.get(
    '/creators/:handle',
    {
      schema: {
        params: handleParams,
        querystring: z.object({ page: z.enum(['home', 'links']).default('home'), ...preview }),
      },
    },
    async (request) => {
      const { creator, viewer } = await open(request, request.params.handle, request.query);
      const creator_id = creator.id;
      const [page, theme, images, on, paid, plan, follow, member] = await Promise.all([
        db.pages.findUnique({
          where: { creator_id_kind: { creator_id, kind: request.query.page } },
          include: pageInclude,
        }),
        db.themes.findUniqueOrThrow({ where: { creator_id } }),
        creatorImages(db, env, creator),
        features(db, creator_id),
        paidOffersVisible(db, creator_id),
        db.creator_plans.findFirst({ where: { creator_id, ended_at: null } }),
        viewer.kind === 'user' && viewer.userId
          ? db.follows.count({ where: { creator_id, user_id: viewer.userId, unfollowed_at: null } })
          : 0,
        membership(creator, viewer),
      ]);
      if (!page) throw notFound();
      // In der Vorschau sieht der Creator seine Angebote schon, bevor Stripe die Auszahlung bestätigt hat.
      const offers = paid || viewer.kind !== 'user';
      const [tiers, products] = await Promise.all([
        offers && on.has('memberships')
          ? db.tiers.findMany({ where: { creator_id, status: 'published' }, include: tierInclude })
          : [],
        offers && on.has('shop')
          ? db.products.findMany({
              where: { creator_id, status: 'published', deleted_at: null },
              include: { prices: currentPrices, _count: { select: { product_files: true } } },
              orderBy: { id: 'desc' },
            })
          : [],
      ]);
      const view = pageView(env, page);
      return {
        creator: {
          id: creator.id,
          handle: creator.handle,
          name: creator.name,
          bio: creator.bio,
          ...images,
          following: viewer.kind === 'user' ? follow > 0 : viewer.kind !== 'visitor',
          membership_tier_id: viewer.kind === 'tier' ? viewer.tierId : (member?.resource_id ?? null),
        },
        theme: themeView(theme),
        page: { ...view, sections: view.sections.filter((s) => s.is_visible) },
        tiers: await tierViews(db, tiers.sort(byPrice(creator.default_currency))),
        products: products.map((product) => ({
          id: product.id,
          kind: product.kind,
          name: product.name,
          slug: product.slug,
          description: product.description,
          cover: null,
          prices: product.prices.map(priceView),
          file_count: product._count.product_files,
          owned: false,
        })),
        status: creator.status,
        tips_enabled: offers && on.has('tips'),
        show_platform_badge: !(theme.hide_platform_badge && plan?.plan_code === 'pro'),
        system_messages: [],
      };
    },
  );

  app.get(
    '/creators/:handle/posts',
    {
      schema: {
        params: handleParams,
        querystring: pageQuery.extend({ slug: z.string().max(100).optional(), ...preview }),
      },
    },
    async (request) => {
      const { slug, cursor, limit } = request.query;
      const { creator, viewer } = await open(request, request.params.handle, request.query);
      const [on, paid, member] = await Promise.all([
        features(db, creator.id),
        paidOffersVisible(db, creator.id),
        membership(creator, viewer),
      ]);
      if (!on.has('posts')) return { items: [], next_cursor: null };
      const and: Prisma.postsWhereInput[] = [];
      // Ohne Auszahlung gibt es keine Mitgliedschaft; ein Beitrag nur für Mitglieder wäre eine Sackgasse.
      if (!paid && !member && viewer.kind === 'user') {
        and.push({ post_access_rules: { some: { kind: { in: ['public', 'follower'] } } } });
      }
      if (cursor) {
        const after = postCursor.safeParse(cursor);
        if (!after.success) throw new Problem(400, 'bad_request', 'Cursor ist ungültig');
        const [published_at, id] = after.data;
        and.push({ OR: [{ published_at: { lt: published_at } }, { published_at, id: { lt: id } }] });
      }
      const where = { creator_id: creator.id, status: 'published', deleted_at: null, slug, AND: and };
      const rows = await db.posts.findMany({
        where: slug ? where : { ...where, pinned_at: null },
        include: postInclude,
        orderBy: [{ published_at: 'desc' }, { id: 'desc' }],
        take: limit + 1,
      });
      const last = rows.length > limit ? rows[limit - 1] : undefined;
      // Der angepinnte Beitrag steht zusätzlich zuoberst auf der ersten Seite.
      const pinned =
        slug || cursor
          ? []
          : await db.posts.findMany({ where: { ...where, pinned_at: { not: null } }, include: postInclude });
      const shown = [...pinned, ...rows.slice(0, limit)];
      const views = await postViews(db, env, creator, shown, viewer, requestLocale(request));
      const hidden = new Set(shown.filter((p) => p.locked_visibility === 'hidden').map((p) => p.id));
      return {
        items: views.filter((v) => v.has_access || !hidden.has(v.id)),
        next_cursor: last
          ? Buffer.from(`${last.published_at!.toISOString()}|${last.id}`).toString('base64url')
          : null,
      };
    },
  );

  /** Folgen nur mit E-Mail, ohne Konto (E-2), kommt mit dem Versand von E-Mails an Follower. */
  app.post(
    '/creators/:handle/follow',
    {
      config: { access: 'user' },
      schema: { params: handleParams, body: z.strictObject({ email_opt_in: z.boolean() }) },
    },
    async (request, reply) => {
      const { userId: user_id, creatorId } = requireAuth(request);
      const { creator } = await open(request, request.params.handle, {});
      if (creatorId === creator.id) {
        throw new Problem(409, 'own_page', 'Der eigenen Seite kann man nicht folgen');
      }
      const email_opt_in_at = request.body.email_opt_in ? new Date() : null;
      await db.follows.upsert({
        where: { creator_id_user_id: { creator_id: creator.id, user_id } },
        create: { creator_id: creator.id, user_id, email_opt_in_at },
        update: { email_opt_in_at, unfollowed_at: null },
      });
      return reply.code(204).send();
    },
  );

  app.delete(
    '/creators/:handle/follow',
    { config: { access: 'user' }, schema: { params: handleParams } },
    async (request, reply) => {
      const creator = await findPublicCreator(db, request.params.handle);
      await db.follows.updateMany({
        where: { creator_id: creator.id, user_id: requireAuth(request).userId, unfollowed_at: null },
        data: { unfollowed_at: new Date(), email_opt_in_at: null },
      });
      return reply.code(204).send();
    },
  );
}
