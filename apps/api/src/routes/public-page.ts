import { website as websiteDocument } from '@aera/core/website';
import { linkPageUrl, linkSettings } from '@aera/core/link-page';
import { TAG_MAX } from '@aera/core/page';
import { PAGE_LOCALES } from '@aera/core/translation';
import type { creators, Prisma } from '@aera/db';
import { followCreator } from '@aera/db/follows';
import type { FastifyRequest } from 'fastify';
import { z } from 'zod';
import { channelViews, liveViews } from '../lib/channels';
import { collectionInclude, collectionView, searchPosts } from '../lib/collections';
import { courseInclude, publicCourseViews, publicOutline } from '../lib/courses';
import { bundleInclude, isComplete, joinedBundles, publicBundles, translateBundle } from '../lib/bundles';
import {
  creatorImages,
  features,
  findPublicCreator,
  isOwner,
  paidOffersVisible,
  themeInclude,
  themeView,
} from '../lib/creators';
import { forumsOpen } from '../lib/forum';
import { runningSales } from '../lib/discount';
import { wishlist } from '../lib/wishlist';
import { publicOpenGoal } from '../lib/goals';
import { inboxSettings, paidMessageOffer } from '../lib/inbox';
import { linkPageView } from '../lib/link-page';
import { destinations, project, liveWebsite, recommendedPosts } from '../lib/website';
import { pageInclude, pageView } from '../lib/page';
import { page as listPage, pageArgs, pageQuery } from '../lib/pagination';
import { passEnds, passInclude, passView } from '../lib/passes';
import { postInclude, postViews, readable, type PostRow, type Viewer } from '../lib/posts';
import { archiveQuery, emptyArchive, postArchive } from '../lib/post-archive';
import { notFound, Problem } from '../lib/problem';
import { callOffers } from '../lib/calls';
import { groupOffers } from '../lib/group-sessions';
import { requestOffers } from '../lib/requests';
import { publicRecommendations } from '../lib/recommendations';
import { productInclude, publicProductViews } from '../lib/products';
import { siteUrl } from '../lib/site-url';
import { byPrice, tierInclude, tierViews } from '../lib/tiers';
import { translator } from '../lib/translation';
import { requestPageLocale } from '../lib/users';
import { currentMessages } from '../lib/platform';
import { requireAuth, requireCreator } from '../plugins/sessions';
import type { App } from '../plugins/validation';

/** Gewünschte Sprache. Gibt es die Seite nicht darin, erscheint das Original (S-8). */
const locale = z.enum(PAGE_LOCALES).optional();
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

/** Stelle in der Reihenfolge nach Beliebtheit. */
const POPULAR_CURSOR = /^p:(\d{1,6})$/;

function activeMembership(creator_id: string, now = new Date()): Prisma.entitlementsWhereInput {
  return {
    creator_id,
    resource_type: 'tier',
    revoked_at: null,
    starts_at: { lte: now },
    OR: [{ ends_at: null }, { ends_at: { gt: now } }],
  };
}

function openTo(...kinds: string[]): Prisma.postsWhereInput {
  return {
    post_access_rules: {
      some: {
        kind: { in: kinds },
        OR: [{ available_from: null }, { available_from: { lte: new Date() } }],
      },
    },
  };
}

/** Dieselbe Auswahl für den Beitragszähler und die Liste vor Suche oder Seitennavigation. */
function publishedPosts(creator_id: string, all: boolean, owned: string[] = []): Prisma.postsWhereInput {
  return {
    creator_id,
    status: 'published',
    deleted_at: null,
    ...(!all && { OR: [openTo('public', 'follower'), { id: { in: owned } }] }),
  };
}

export async function publicPageRoutes(app: App) {
  const { db, env } = app.ctx;

  /** Entwürfe sieht nur der Inhaber, und nur in der Ansicht als Fan (MB-3). */
  async function open(request: FastifyRequest, handle: string, { preview_as, tier_id }: Preview) {
    const { auth } = request;
    // Von einer gelöschten Seite bleibt, was jemand gekauft hat, und nur für diese Person (AN-14).
    const gone =
      auth &&
      (await db.creators.findFirst({
        where: {
          handle,
          status: 'deleted',
          entitlements: { some: { user_id: auth.userId, resource_type: 'post', revoked_at: null } },
        },
      }));
    if (gone && !preview_as)
      return {
        creator: { ...gone, status: 'published' },
        viewer: { kind: 'user', userId: auth.userId } satisfies Viewer,
      };
    const creator = await findPublicCreator(db, handle);
    if (preview_as) {
      if (!isOwner(auth, creator.id) || creator.status === 'suspended') throw notFound();
      if (preview_as !== 'tier') return { creator, viewer: { kind: preview_as } satisfies Viewer };
      if (!tier_id || !(await db.tiers.count({ where: { id: tier_id, creator_id: creator.id } })))
        throw notFound();
      return { creator, viewer: { kind: 'tier', tierId: tier_id } satisfies Viewer };
    }
    if (creator.status !== 'published') throw notFound();
    return { creator, viewer: { kind: 'user', userId: auth?.userId ?? null } satisfies Viewer };
  }

  const membership = (creator: creators, viewer: Viewer) =>
    viewer.kind === 'user' && viewer.userId
      ? db.entitlements.findFirst({
          where: { ...activeMembership(creator.id), user_id: viewer.userId },
          orderBy: { created_at: 'desc' },
        })
      : null;

  app.post(
    '/creators/me/website/preview',
    {
      config: { access: 'user' },
      schema: {
        body: z.strictObject({
          ...preview,
          site: websiteDocument,
          preview_as: z.enum(['visitor', 'follower', 'tier']),
        }),
      },
    },
    async (request) => {
      const { creatorId } = requireCreator(request);
      const c = await db.creators.findUniqueOrThrow({ where: { id: creatorId } });
      const { creator, viewer } = await open(request, c.handle, request.body);
      const level = viewer.kind === 'tier' ? 2 : viewer.kind === 'follower' ? 1 : 0;
      const translate = (s: string) => s;
      const on = await features(db, creatorId);
      const live = on.has('stream_tools') ? await liveViews(db, creatorId) : [];
      const targets = await destinations(db, creator, {
        viewer,
        on,
        offers: true,
        where: await listed(creator, viewer),
        translate,
        level,
      });
      return { site: project(request.body.site, targets, level, translate, live), targets, live };
    },
  );
  app.get(
    '/creators/:handle',
    {
      schema: {
        params: handleParams,
        querystring: z.object({
          page: z.enum(['home', 'links']).default('home'),
          slug: z.string().max(40).default(''),
          locale,
          ...preview,
        }),
      },
    },
    async (request) => {
      const { creator, viewer } = await open(request, request.params.handle, request.query);
      const creator_id = creator.id;
      const [page, theme, images, on, paid, plan, follow, member, { who_can_write }, tr, program] =
        await Promise.all([
          db.pages.findUnique({
            where: {
              creator_id_kind_slug: { creator_id, kind: request.query.page, slug: request.query.slug },
            },
            include: pageInclude,
          }),
          db.themes.findUniqueOrThrow({ where: { creator_id }, include: themeInclude }),
          creatorImages(db, env, creator),
          features(db, creator_id),
          paidOffersVisible(db, creator_id),
          db.creator_plans.findFirst({ where: { creator_id, ended_at: null } }),
          viewer.kind === 'user' && viewer.userId
            ? db.follows.findFirst({ where: { creator_id, user_id: viewer.userId, unfollowed_at: null } })
            : null,
          membership(creator, viewer),
          inboxSettings(db, creator_id),
          translator(db, creator, request.query.locale, viewer.kind !== 'user'),
          db.fan_referral_programs.findUnique({ where: { creator_id } }),
        ]);
      if (!page) throw notFound();
      // In der Vorschau sieht der Creator seine Angebote schon, bevor Stripe die Auszahlung bestätigt hat.
      const offers = paid || viewer.kind !== 'user';
      const [tiers, products, courses, sales, passes, member_count, post_count] = await Promise.all([
        offers && on.has('memberships')
          ? db.tiers.findMany({ where: { creator_id, status: 'published' }, include: tierInclude })
          : [],
        offers && on.has('shop')
          ? db.products.findMany({
              where: { creator_id, status: 'published', deleted_at: null },
              include: productInclude,
              orderBy: { id: 'desc' },
            })
          : [],
        offers && on.has('courses')
          ? db.courses.findMany({
              where: { creator_id, status: 'published' },
              include: courseInclude,
              orderBy: { id: 'desc' },
            })
          : [],
        offers ? runningSales(db, creator_id) : [],
        offers && on.has('posts')
          ? db.passes.findMany({
              where: { creator_id, status: 'published' },
              include: passInclude,
              orderBy: { hours: 'asc' },
            })
          : [],
        db.users.count({
          where: { status: { not: 'deleted' }, entitlements: { some: activeMembership(creator_id) } },
        }),
        // Für alle dieselbe Zahl. Ein verborgener Post zählt erst, wenn er öffentlich lesbar ist.
        on.has('posts')
          ? db.posts.count({
              where: {
                ...publishedPosts(creator_id, paid),
                AND: { OR: [{ locked_visibility: { not: 'hidden' } }, openTo('public')] },
              },
            })
          : 0,
      ]);
      const userId = viewer.kind === 'user' ? viewer.userId : null;
      /** «Nachricht» erscheint nur, wenn dahinter jemand schreiben kann: frei, als Mitglied oder gegen Bezahlung. */
      const writable = async () => {
        if (who_can_write === 'nobody') return false;
        if (who_can_write === 'everyone' || who_can_write === 'followers' || viewer.kind !== 'user')
          return true;
        if (who_can_write === 'members' && (member || tiers.length)) return true;
        return (await paidMessageOffer(db, creator)) !== null;
      };
      const community = on.has('forum')
        ? await db.forums.groupBy({ by: ['kind'], where: { creator_id, deleted_at: null } })
        : [];
      const has = (kind: string) => community.some((row) => row.kind === kind);
      const following = viewer.kind === 'user' ? follow !== null : viewer.kind !== 'visitor';
      const goal = offers && page.kind === 'home' ? await publicOpenGoal(db, creator_id) : null;
      // Ausgeblendete Menüs bleiben im Editor erhalten. Auch die Linkziele bleiben privat.
      const header = page.page_sections.find((section) => section.kind === 'header');
      const config = header?.content;
      if (header && config && typeof config === 'object' && 'menu_hidden' in config && config.menu_hidden) {
        header.content = { menu: [] };
      }
      const view =
        page.kind === 'links'
          ? await linkPageView(db, env, page, { following, translate: tr.t })
          : pageView(env, page);
      const messages_enabled = on.has('inbox') && (await writable());
      const live = on.has('stream_tools') ? await liveViews(db, creator_id) : [];
      const website =
        page.kind === 'home'
          ? await liveWebsite(
              db,
              creator,
              {
                viewer,
                on,
                offers,
                hasPass: passes.length > 0,
                messages: messages_enabled,
                forum: has('forum'),
                chat: has('chat'),
                where: null,
                level: member || viewer.kind === 'tier' ? 2 : following ? 1 : 0,
                translate: tr.t,
                locale: tr.locale,
              },
              () => listed(creator, viewer),
              live,
            )
          : undefined;
      return {
        ...(website && { website }),
        member_count,
        post_count,
        creator: {
          id: creator.id,
          handle: creator.handle,
          name: creator.name,
          bio: tr.t(creator.bio),
          ...images,
          following,
          email_opt_in: Boolean(follow?.email_opt_in_at),
          default_currency: creator.default_currency,
          membership_tier_id: viewer.kind === 'tier' ? viewer.tierId : (member?.resource_id ?? null),
        },
        theme: themeView(env, theme),
        page: {
          ...view,
          seo_title: tr.t(view.seo_title),
          seo_description: tr.t(view.seo_description),
          sections: tr.sections(view.sections.filter((s) => s.is_visible)),
        },
        tiers: (await tierViews(db, env, tiers.sort(byPrice(creator.default_currency)), sales)).map(
          (tier) => ({
            ...tier,
            name: tr.t(tier.name),
            description: tr.t(tier.description),
            trial_text: tr.t(tier.trial_text),
            benefits: tier.benefits.map(tr.t),
          }),
        ),
        products: (await publicProductViews(db, env, products, userId, sales)).map((product) => ({
          ...product,
          name: tr.t(product.name),
          description: tr.t(product.description),
        })),
        courses: await publicCourseViews(db, env, courses, userId, sales, {
          t: tr.t,
          membershipsOn: on.has('memberships'),
        }),
        bundles: (offers && on.has('shop')
          ? [
              ...(await publicBundles(db, env, { creator_id }, userId, sales)),
              ...(await joinedBundles(db, env, creator_id, userId)),
            ]
          : []
        ).map((bundle) => translateBundle(bundle, tr.t)),
        passes: passes.map((pass) => passView(pass, sales)),
        pass_ends_at: await passEnds(db, creator_id, userId),
        podcast_enabled: creator.podcast_enabled,
        locale: tr.locale,
        locales: tr.locales,
        url: await siteUrl(db, env.WEB_ORIGIN, creator),
        status: creator.status,
        tips_enabled: offers && on.has('tips'),
        wishlist: page.kind === 'home' ? await wishlist(db, env, creator_id, false, paid) : null,
        funding_goal: goal && { ...goal, title: tr.t(goal.title), text: tr.t(goal.text) },
        call_offers: await callOffers(db, creator, { preview: viewer.kind !== 'user' }),
        group_offers: await groupOffers(db, creator, { preview: viewer.kind !== 'user' }),
        ...(page.kind === 'home' &&
          (await db.creator_ecosystems.findUnique({ where: { creator_id }, select: { listed: true } }))
            ?.listed && { sponsoring: true }),
        request_offers: await requestOffers(db, creator, { preview: viewer.kind !== 'user' }),
        messages_enabled,
        forum_enabled: has('forum'),
        chat_enabled: has('chat'),
        channels: on.has('stream_tools') ? await channelViews(db, creator_id) : [],
        live,
        fan_referrals_enabled: Boolean(program?.enabled),
        recommendations: page.kind === 'home' ? await publicRecommendations(db, env, creator_id) : [],
        show_platform_badge: !(theme.hide_platform_badge && plan),
        system_messages: await currentMessages(db, request),
      };
    },
  );

  /** Produktseite. Bis zur bestätigten Auszahlung sieht sie nur der Creator in der Ansicht als Fan. */
  app.get(
    '/creators/:handle/products/:slug',
    {
      schema: {
        params: handleParams.extend({ slug: z.string().max(100) }),
        querystring: z.object({ locale, ...preview }),
      },
    },
    async (request) => {
      const { creator, viewer } = await open(request, request.params.handle, request.query);
      const [on, paid, product] = await Promise.all([
        features(db, creator.id),
        paidOffersVisible(db, creator.id),
        db.products.findFirst({
          where: {
            creator_id: creator.id,
            slug: request.params.slug,
            status: 'published',
            deleted_at: null,
          },
          include: productInclude,
        }),
      ]);
      if (!product || !on.has('shop') || (!paid && viewer.kind === 'user')) throw notFound();
      const sales = await runningSales(db, creator.id);
      const [[view], tr] = await Promise.all([
        publicProductViews(db, env, [product], viewer.kind === 'user' ? viewer.userId : null, sales),
        translator(db, creator, request.query.locale, viewer.kind !== 'user'),
      ]);
      return { ...view!, name: tr.t(product.name), description: tr.t(product.description) };
    },
  );

  /** Seite eines Kurses mit seinem Aufbau (K-1). Käufer finden hier den Weg hinein. */
  app.get(
    '/creators/:handle/courses/:slug',
    {
      schema: {
        params: handleParams.extend({ slug: z.string().max(100) }),
        querystring: z.object({ locale, ...preview }),
      },
    },
    async (request) => {
      const { creator, viewer } = await open(request, request.params.handle, request.query);
      const [on, paid, course] = await Promise.all([
        features(db, creator.id),
        paidOffersVisible(db, creator.id),
        db.courses.findFirst({
          where: { creator_id: creator.id, slug: request.params.slug, status: 'published' },
          include: courseInclude,
        }),
      ]);
      if (!course || !on.has('courses') || (!paid && viewer.kind === 'user')) throw notFound();
      const [sales, { t }] = await Promise.all([
        runningSales(db, creator.id),
        translator(db, creator, request.query.locale, viewer.kind !== 'user'),
      ]);
      const userId = viewer.kind === 'user' ? viewer.userId : null;
      const [view] = await publicCourseViews(db, env, [course], userId, sales, {
        t,
        membershipsOn: on.has('memberships'),
      });
      return { ...view!, modules: publicOutline(course, t) };
    },
  );

  /** Seite eines Bundles, zu sehen unter denselben Bedingungen wie ein Produkt (E-9). */
  app.get(
    '/creators/:handle/bundles/:slug',
    {
      schema: {
        params: handleParams.extend({ slug: z.string().max(100) }),
        querystring: z.object({ locale, ...preview }),
      },
    },
    async (request) => {
      const { creator, viewer } = await open(request, request.params.handle, request.query);
      const [on, paid, sales] = await Promise.all([
        features(db, creator.id),
        paidOffersVisible(db, creator.id),
        runningSales(db, creator.id),
      ]);
      if (!on.has('shop') || (!paid && viewer.kind === 'user')) throw notFound();
      const { slug } = request.params;
      const userId = viewer.kind === 'user' ? viewer.userId : null;
      const [bundle] = await publicBundles(db, env, { creator_id: creator.id, slug }, userId, sales);
      if (!bundle) throw notFound();
      const { t } = await translator(db, creator, request.query.locale, viewer.kind !== 'user');
      return translateBundle(bundle, t);
    },
  );

  /**
   * Beiträge, die auf der Seite stehen. Ohne Auszahlung gibt es keine Mitgliedschaft; ein Beitrag nur für Mitglieder
   * wäre dann eine Sackgasse. Was jemand einzeln gekauft hat, bleibt für diese Person stehen.
   */
  async function postListing(creator: creators, viewer: Viewer) {
    const [on, paid, member] = await Promise.all([
      features(db, creator.id),
      paidOffersVisible(db, creator.id),
      membership(creator, viewer),
    ]);
    if (!on.has('posts')) return null;
    const owned =
      !paid && viewer.kind === 'user' && viewer.userId
        ? await db.entitlements.findMany({
            where: {
              creator_id: creator.id,
              user_id: viewer.userId,
              resource_type: 'post',
              revoked_at: null,
            },
            select: { resource_id: true },
          })
        : [];
    const where = publishedPosts(
      creator.id,
      paid || !!member || viewer.kind !== 'user',
      owned.map((e) => e.resource_id),
    );
    return { where, showTiers: on.has('memberships') && (paid || viewer.kind !== 'user') };
  }

  const listed = async (creator: creators, viewer: Viewer) =>
    (await postListing(creator, viewer))?.where ?? null;

  app.get(
    '/creators/:handle/posts',
    {
      schema: {
        params: handleParams,
        querystring: archiveQuery
          .extend({
            slug: z.string().max(100).optional(),
            query: z.string().trim().max(120).optional(),
            tag: z.string().trim().max(TAG_MAX).optional(),
            collection: z.uuid().optional(),
            recommendations: z.literal('1').optional(),
            ...preview,
          })
          .refine(
            (q) =>
              (!q.archive || !q.slug) &&
              (!q.recommendations || (q.slug && !q.collection)) &&
              (q.archive || q.sort !== 'comments'),
          ),
      },
    },
    async (request) => {
      const { slug, query, tag, collection, sort, limit } = request.query;
      let { cursor } = request.query;
      const { creator, viewer } = await open(request, request.params.handle, request.query);
      const listing = await postListing(creator, viewer);
      if (!listing) return request.query.archive ? emptyArchive() : { items: [], next_cursor: null };
      const base = listing.where;
      const and: Prisma.postsWhereInput[] = [];
      if (query) and.push({ id: { in: await searchPosts(db, creator.id, query) } });
      if (tag) and.push({ post_tags: { some: { tags: { name: { equals: tag, mode: 'insensitive' } } } } });
      const show = async (shown: PostRow[]) => {
        const views = await postViews(db, env, creator, shown, viewer, requestPageLocale(request));
        const hidden = new Set(
          shown.filter((p) => p.locked_visibility === 'hidden' || p.status === 'archived').map((p) => p.id),
        );
        const visible = views.filter((v) => v.has_access || !hidden.has(v.id));
        if (
          slug &&
          visible.length === 1 &&
          (await features(db, creator.id)).has('shop') &&
          (viewer.kind !== 'user' || (await paidOffersVisible(db, creator.id)))
        ) {
          const rows = await db.products.findMany({
            where: {
              creator_id: creator.id,
              status: 'published',
              deleted_at: null,
              goods: { path: ['posts'], array_contains: [visible[0]!.id] },
            },
            include: productInclude,
            take: 12,
          });
          if (rows.length)
            return [
              {
                ...visible[0]!,
                related: await publicProductViews(
                  db,
                  env,
                  rows,
                  viewer.kind === 'user' ? viewer.userId : null,
                  [],
                ),
              },
            ];
        }
        return visible;
      };
      if (request.query.archive) {
        if (collection) and.push({ collection_posts: { some: { collection_id: collection } } });
        return postArchive(db, creator, viewer, base, listing.showTiers, and, request.query, show);
      }
      if (collection) {
        // Eine Sammlung hat ihre eigene Reihenfolge; der Cursor ist darum die Stelle darin.
        const start = cursor ? Number(Buffer.from(cursor, 'base64url').toString()) : 0;
        if (!Number.isInteger(start) || start < 0) {
          throw new Problem(400, 'bad_request', 'Cursor ist ungültig');
        }
        const rows = await db.collection_posts.findMany({
          where: { collection_id: collection, creator_id: creator.id, posts: { ...base, AND: and } },
          include: { posts: { include: postInclude } },
          orderBy: [{ position: 'asc' }, { post_id: 'asc' }],
          skip: start,
          take: limit + 1,
        });
        return {
          items: await show(rows.slice(0, limit).map((row) => row.posts)),
          next_cursor: rows.length > limit ? Buffer.from(String(start + limit)).toString('base64url') : null,
        };
      }
      // «Beliebt» ändert sich laufend, darum ist der Cursor dort eine Stelle in der Liste.
      const popular = sort === 'popular';
      const place = cursor ? POPULAR_CURSOR.exec(Buffer.from(cursor, 'base64url').toString()) : null;
      const after = cursor && !place ? postCursor.safeParse(cursor) : null;
      if (after && !after.success) throw new Problem(400, 'bad_request', 'Cursor ist ungültig');
      // Hat der Creator die Reihenfolge gewechselt, beginnt eine alte Adresse wieder vorn.
      if (popular ? after : place) cursor = undefined;
      const start = popular && place ? Number(place[1]) : 0;
      const direction = sort === 'oldest' ? 'asc' : 'desc';
      if (after?.success && !popular) {
        const [published_at, id] = after.data;
        const next = <T>(value: T) => (direction === 'asc' ? { gt: value } : { lt: value });
        and.push({ OR: [{ published_at: next(published_at) }, { published_at, id: next(id) }] });
      }
      // Archiviertes steht in keiner Liste mehr; wer es gekauft hat, öffnet es weiter über seine Adresse (AN-14).
      const where = { ...base, slug, AND: and, ...(slug && { status: { in: ['published', 'archived'] } }) };
      const search = Boolean(slug || query || tag);
      const rows = await db.posts.findMany({
        where: search ? where : { ...where, pinned_at: null },
        include: postInclude,
        orderBy: [
          ...(popular ? [{ reactions: { _count: 'desc' as const } }] : []),
          { published_at: direction },
          { id: direction },
        ],
        skip: start,
        take: limit + 1,
      });
      const last = rows.length > limit ? rows[limit - 1] : undefined;
      // Der angepinnte Beitrag steht zusätzlich zuoberst auf der ersten Seite.
      const pinned =
        search || cursor
          ? []
          : await db.posts.findMany({ where: { ...where, pinned_at: { not: null } }, include: postInclude });
      const next = popular ? `p:${start + limit}` : last && `${last.published_at!.toISOString()}|${last.id}`;
      const items = await show([...pinned, ...rows.slice(0, limit)]);
      return {
        items,
        next_cursor: last ? Buffer.from(next!).toString('base64url') : null,
        ...(request.query.recommendations &&
          slug &&
          items[0] && {
            recommendations: await recommendedPosts(
              db,
              creator,
              viewer,
              base,
              items[0].id,
              requestPageLocale(request),
            ),
          }),
      };
    },
  );

  /** Adressen für Suchmaschinen: Startseite, Link-Seite, Produkte, Kurse, Aktionen und jeder Beitrag, der ohne Anmeldung zu sehen ist (M-11). */
  app.get(
    '/creators/:handle/sitemap',
    { schema: { params: handleParams, querystring: pageQuery } },
    async (request) => {
      const creator = await findPublicCreator(db, request.params.handle);
      if (creator.status !== 'published') throw notFound();
      const { cursor, limit } = request.query;
      const { where, ...args } = pageArgs(request.query);
      const base = await listed(creator, { kind: 'user', userId: null });
      const on = await features(db, creator.id);
      const selling = !cursor && (await paidOffersVisible(db, creator.id));
      const shop = selling && on.has('shop');
      const [pages, products, courses, bundles, campaigns, forums, episodes, posts] = await Promise.all([
        cursor
          ? []
          : db.pages.findMany({
              where: { creator_id: creator.id },
              orderBy: [{ kind: 'asc' }, { slug: 'asc' }],
            }),
        shop
          ? db.products.findMany({
              where: { creator_id: creator.id, status: 'published', deleted_at: null },
              select: { slug: true, updated_at: true },
              orderBy: { id: 'desc' },
            })
          : [],
        selling && on.has('courses')
          ? db.courses.findMany({
              where: { creator_id: creator.id, status: 'published' },
              select: { slug: true, updated_at: true },
              orderBy: { id: 'desc' },
            })
          : [],
        shop
          ? db.bundles.findMany({
              where: { creator_id: creator.id, status: 'published' },
              include: bundleInclude,
              orderBy: { id: 'desc' },
            })
          : [],
        cursor
          ? []
          : db.campaign_pages.findMany({
              where: {
                creator_id: creator.id,
                status: 'published',
                deleted_at: null,
                OR: [{ ends_at: null }, { ends_at: { gt: new Date() } }],
              },
              select: { slug: true, updated_at: true },
              orderBy: { id: 'desc' },
            }),
        cursor ? [] : openForums(creator),
        cursor
          ? []
          : db.creator_episodes.findMany({
              where: { creator_id: creator.id, published_at: { not: null } },
              select: { id: true, updated_at: true },
              orderBy: { id: 'desc' },
            }),
        base
          ? db.posts.findMany({
              where: { ...base, ...where },
              select: {
                id: true,
                slug: true,
                updated_at: true,
                locked_visibility: true,
                post_access_rules: true,
              },
              ...args,
            })
          : [],
      ]);
      const shown = posts.slice(0, limit);
      const access = await readable(db, creator, shown, { kind: 'user', userId: null });
      return {
        items: [
          ...pages
            .filter((page) => page.kind === 'home' || !linkSettings.parse(page.settings).redirect_url)
            .map((page) => ({
              path: page.kind === 'home' ? '/' : linkPageUrl(undefined, '', '', page.slug),
              updated_at: page.updated_at,
            })),
          ...products.map((product) => ({
            path: `/produkt/${product.slug}`,
            updated_at: product.updated_at,
          })),
          ...courses.map((course) => ({ path: `/kurs/${course.slug}`, updated_at: course.updated_at })),
          ...bundles
            .filter(isComplete)
            .map((bundle) => ({ path: `/bundle/${bundle.slug}`, updated_at: bundle.updated_at })),
          ...forums,
          ...episodes.map((episode) => ({ path: '/serie/' + episode.id, updated_at: episode.updated_at })),
          ...campaigns.map((campaign) => ({
            path: `/aktion/${campaign.slug}`,
            updated_at: campaign.updated_at,
          })),
          ...shown
            .filter((post) => post.locked_visibility !== 'hidden' || access.has(post.id))
            .map((post) => ({ path: `/beitrag/${post.slug}`, updated_at: post.updated_at })),
        ],
        next_cursor: listPage(posts, limit, () => null).next_cursor,
      };
    },
  );

  /** Foren und die neusten Themen, deren Titel alle sehen (FO-17). */
  async function openForums(creator: creators) {
    if (!(await forumsOpen(db, creator))) return [];
    const forums = await db.forums.findMany({
      where: {
        creator_id: creator.id,
        kind: 'forum',
        deleted_at: null,
        OR: [{ titles_public: true }, { forum_access_rules: { some: { action: 'read', kind: 'public' } } }],
      },
      include: {
        forum_access_rules: { where: { action: 'read', kind: 'public' } },
        forum_wiki_pages: { select: { blocks: true, updated_at: true } },
      },
      orderBy: { position: 'asc' },
    });
    if (!forums.length) return [];
    const threads = await db.forum_threads.findMany({
      where: {
        forum_id: { in: forums.map((forum) => forum.id) },
        status: 'visible',
        deleted_at: null,
        // Ein Beitrag steht schon unter seiner eigenen Adresse.
        post_id: null,
      },
      select: { slug: true, updated_at: true, forums: { select: { slug: true } } },
      orderBy: { id: 'desc' },
      take: 5000,
    });
    return [
      ...forums.map(({ slug, updated_at }) => ({ path: `/forum/${slug}`, updated_at })),
      // Das Wiki lesen nur jene, die das Forum lesen.
      ...forums.flatMap(({ slug, forum_access_rules: open, forum_wiki_pages: wiki }) =>
        open.length && wiki && (wiki.blocks as unknown[]).length
          ? [{ path: `/forum/${slug}/wiki`, updated_at: wiki.updated_at }]
          : [],
      ),
      ...threads.map((row) => ({
        path: `/forum/${row.forums.slug}/${row.slug}`,
        updated_at: row.updated_at,
      })),
    ];
  }

  /** Nennt nur Beiträge, die auf der Seite auch zu sehen sind. Leere Sammlungen fehlen ganz. */
  app.get(
    '/creators/:handle/collections',
    { schema: { params: handleParams, querystring: pageQuery.extend(preview) } },
    async (request) => {
      const { creator, viewer } = await open(request, request.params.handle, request.query);
      const base = await listed(creator, viewer);
      if (!base) return { items: [], next_cursor: null };
      const { where, ...args } = pageArgs(request.query);
      const [rows, posts] = await Promise.all([
        db.collections.findMany({
          where: { ...where, creator_id: creator.id },
          include: collectionInclude,
          ...args,
        }),
        db.posts.findMany({
          where: { ...base, collection_posts: { some: {} } },
          select: { id: true, locked_visibility: true, post_access_rules: true },
        }),
      ]);
      const access = await readable(db, creator, posts, viewer);
      const visible = new Set(
        posts.filter((p) => p.locked_visibility !== 'hidden' || access.has(p.id)).map((p) => p.id),
      );
      const { items, next_cursor } = listPage(rows, request.query.limit, (row) =>
        collectionView(row, visible),
      );
      return { items: items.filter((item) => item.post_ids.length), next_cursor };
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
      await db.$transaction((tx) => followCreator(tx, { creator_id: creator.id, user_id, email_opt_in_at }));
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
