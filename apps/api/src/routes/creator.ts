import { PAGE_LOCALES } from '@aera/core/translation';
import { AVATAR_PACKS } from '@aera/core/avatar-packs';
import { isAvailable, FEATURES, NAME_MAX } from '@aera/core/onboarding';
import { LINK_BLOCKS, LINK_BLOCKS_MAX, linkSettings, profileLinks } from '@aera/core/link-page';
import {
  BIO_MAX,
  coverCrop,
  DEFAULT_COVER_CROP,
  HOME_SECTIONS,
  PAGE_LAYOUTS,
  sectionContent,
  SEO_TEXT_MAX,
  SEO_TITLE_MAX,
} from '@aera/core/page';
import { postDisplay } from '@aera/core/post-display';
import { contrast, MIN_CONTRAST, PAGE_FONTS, PAGE_MODES } from '@aera/core/theme';
import type { creators, DbLike, Prisma } from '@aera/db';
import { z } from 'zod';
import { withAvatar } from '../lib/avatar';
import { eligible } from '../lib/pilot';
import {
  creatorImages,
  editing,
  requireOwnImage,
  studioPlan,
  themeInclude,
  themeView,
} from '../lib/creators';
import { checkedBlocks, linkPageView, requireImages, usableIds } from '../lib/link-page';
import { enableFeature, pageInclude, pageView, touchPage } from '../lib/page';
import { invalidField, notFound, Problem } from '../lib/problem';
import { publishState } from '../lib/publish';
import { previewSettings, requireTiers, salesSettings, templateRules, tierIds } from '../lib/sales';
import { requireCreator } from '../plugins/sessions';
import { siteUrl } from '../lib/site-url';
import { parseBody, type App } from '../plugins/validation';

/** Adresse und Währung folgen mit den Einstellungen im Studio. */
const profileBody = z
  .strictObject({
    name: z.string().trim().min(1).max(NAME_MAX),
    bio: z
      .string()
      .trim()
      .max(BIO_MAX)
      .nullable()
      .transform((v) => v || null),
    avatar_media_id: z.uuid().nullable(),
    cover_media_id: z.uuid().nullable(),
    avatar_crop: coverCrop,
    cover_crop: coverCrop,
    locale: z.enum(PAGE_LOCALES),
    post_defaults: z.strictObject({ ...salesSettings, sales_rules: templateRules }).partial(),
    preview_defaults: previewSettings,
    podcast_enabled: z.boolean(),
    watermark_downloads: z.boolean(),
    avatar_pack: z.enum(AVATAR_PACKS).nullable(),
    own_avatar_pack_id: z.uuid().nullable(),
    retention_discount: z
      .strictObject({ percent: z.number().int().min(1).max(50), months: z.number().int().min(1).max(12) })
      .nullable(),
  })
  .partial();
const color = z
  .string()
  .toLowerCase()
  .regex(/^#[0-9a-f]{6}$/);
const themeBody = z
  .strictObject({
    accent_color: color,
    background_color: color.nullable(),
    text_color: color.nullable(),
    font: z.enum(PAGE_FONTS),
    logo_media_id: z.uuid().nullable(),
    logo_is_svg: z.boolean(),
    logo_color: color.nullable(),
    social_links: profileLinks,
    mode: z.enum(PAGE_MODES),
    layout: z.enum(PAGE_LAYOUTS),
    post_display: postDisplay,
    hide_platform_badge: z.boolean(),
  })
  .partial();
const featureKey = z.enum(FEATURES);
/** Welche Link-Seite gemeint ist; leer steht für die erste. */
const slugQuery = z.object({ slug: z.string().max(40).default('') });
const kindParams = z.object({ kind: z.enum(['home', 'links']) });
const seoText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .transform((v) => v || null);
const pageBody = z
  .strictObject({
    seo_title: seoText(SEO_TITLE_MAX),
    seo_description: seoText(SEO_TEXT_MAX),
    og_image_media_id: z.uuid().nullable(),
    sections: z
      .array(
        z.strictObject({
          id: z.uuid().optional(),
          kind: z.enum([...new Set([...HOME_SECTIONS, ...LINK_BLOCKS])]),
          is_visible: z.boolean(),
          content: z.record(z.string(), z.unknown()),
        }),
      )
      .max(LINK_BLOCKS_MAX),
    /** Aussehen und Umleitung der Link-Seite. */
    settings: linkSettings,
    updated_at: z.iso.datetime(),
  })
  .partial();

/** Schema `Creator`. */
export async function creatorView(app: App, db: DbLike, creator: creators) {
  const images = await creatorImages(db, app.ctx.env, creator);
  const plan = await studioPlan(db, creator.id);
  return {
    id: creator.id,
    handle: creator.handle,
    name: creator.name,
    bio: creator.bio,
    creator_types: creator.creator_types,
    ...images,
    default_currency: creator.default_currency,
    locale: creator.locale,
    status: creator.status,
    url: await siteUrl(db, app.ctx.env.WEB_ORIGIN, creator),
    ...plan,
    post_defaults: creator.post_defaults,
    preview_defaults: creator.preview_defaults,
    retention_discount:
      creator.retention_percent_off === null
        ? null
        : { percent: creator.retention_percent_off / 100, months: creator.retention_months },
    podcast_enabled: creator.podcast_enabled,
    watermark_downloads: creator.watermark_downloads,
    avatar_pack: creator.avatar_pack,
    own_avatar_pack_id: creator.own_avatar_pack_id,
    published_at: creator.published_at,
  };
}

/** Der Kopf steht immer zuoberst, jeder Abschnitt kommt höchstens einmal vor. */
function checkedSections(sections: { kind: string; content: unknown }[]) {
  const allowed: Record<string, z.ZodType> = sectionContent;
  const kinds = sections.map((s) => s.kind);
  if (kinds[0] !== 'header' || new Set(kinds).size !== kinds.length) {
    throw invalidField('sections', 'invalid_order', 'Der Kopf steht zuoberst, jeder Abschnitt einmal');
  }
  return sections.map(({ kind, content }) => {
    const schema = allowed[kind];
    if (!schema) throw invalidField('sections', 'unknown_kind', 'Diesen Abschnitt gibt es hier nicht');
    return parseBody(schema, content);
  });
}

export async function creatorRoutes(app: App) {
  const { db, env } = app.ctx;
  const own = (creatorId: string) => db.creators.findUniqueOrThrow({ where: { id: creatorId } });

  app.get('/creators/me', { config: { access: 'user', team: 'any' } }, async (request) => {
    const { creatorId, team } = requireCreator(request);
    const creator = await own(creatorId);
    if (team || !env.CREATOR_PILOT_MODE) return creatorView(app, db, creator);
    const [view, pilot_available] = await Promise.all([
      creatorView(app, db, creator),
      eligible(db, creatorId, env.CREATOR_PILOT_MODE === 'real'),
    ]);
    return { ...view, pilot_available };
  });

  app.patch('/creators/me', { config: { access: 'user' }, schema: { body: profileBody } }, (request) =>
    withAvatar(
      app.ctx,
      request.body,
      { creator_id: requireCreator(request).creatorId, purpose: 'public_image' },
      (apply) =>
        editing(request, async (tx, { id, cover_media_id }) => {
          const { retention_discount: discount, cover_crop, avatar_crop, ...body } = request.body;
          if (cover_crop && !body.cover_media_id)
            throw invalidField('cover_media_id', 'missing', 'Zum Ausschnitt gehört ein Titelbild');
          const crop =
            cover_crop ??
            (body.cover_media_id !== undefined && body.cover_media_id !== cover_media_id
              ? DEFAULT_COVER_CROP
              : undefined);
          for (const field of ['avatar_media_id', 'cover_media_id'] as const) {
            const image = body[field];
            if (image) await requireOwnImage(tx, id, field, image);
          }
          const rules = body.post_defaults?.access;
          if (rules) await requireTiers(tx, { id }, tierIds(rules));
          const { avatar_pack: pack, own_avatar_pack_id: ownPack } = body;
          if (pack && ownPack) throw invalidField('own_avatar_pack_id', 'conflict', 'Es gilt nur ein Paket');
          if (ownPack && !(await tx.avatar_packs.count({ where: { id: ownPack, creator_id: id } })))
            throw invalidField('own_avatar_pack_id', 'not_found', 'Dieses Paket gibt es nicht');
          const data = {
            ...body,
            ...(crop && { cover_x: crop.x, cover_y: crop.y, cover_zoom: crop.zoom }),
            // Es gilt immer nur ein Paket: Das neue löst das andere ab.
            ...(pack && { own_avatar_pack_id: null }),
            ...(ownPack && { avatar_pack: null }),
            ...(discount !== undefined && {
              retention_percent_off: discount && discount.percent * 100,
              retention_months: discount && discount.months,
            }),
          };
          if (avatar_crop) await apply(tx);
          return creatorView(app, tx, await tx.creators.update({ where: { id }, data }));
        }),
    ),
  );

  app.get(
    '/creators/me/publish-state',
    { config: { access: 'user', team: 'any' } },
    async (request) => (await publishState(db, await own(requireCreator(request).creatorId))).view,
  );

  app.post('/creators/me/publish', { config: { access: 'second_factor' } }, (request) =>
    editing(request, async (tx, creator) => {
      if (creator.status === 'suspended') {
        throw new Problem(403, 'creator_suspended', 'Diese Seite ist gesperrt');
      }
      if (creator.status === 'draft') {
        const { missing } = await publishState(tx, creator);
        if (missing.length) {
          throw new Problem(
            409,
            'publish_incomplete',
            'Vor dem Veröffentlichen fehlt noch etwas',
            missing.map((field) => ({ field, code: 'missing', message: 'Noch offen' })),
          );
        }
      }
      const data = { status: 'published', published_at: creator.published_at ?? new Date() };
      const saved = await tx.creators.update({ where: { id: creator.id }, data });
      return (await publishState(tx, saved)).view;
    }),
  );

  app.post('/creators/me/unpublish', { config: { access: 'user' } }, (request) =>
    editing(request, async (tx, creator) => {
      if (creator.status === 'suspended') {
        throw new Problem(403, 'creator_suspended', 'Diese Seite ist gesperrt');
      }
      const saved = await tx.creators.update({ where: { id: creator.id }, data: { status: 'draft' } });
      return (await publishState(tx, saved)).view;
    }),
  );

  /** Nach einer Ablehnung kommt die Seite wieder in die Warteschlange der Sichtung (A-1). */
  app.post(
    '/creators/me/review-request',
    { config: { access: 'user', perMinute: 5 } },
    async (request, reply) => {
      await editing(request, async (tx, creator) => {
        if (creator.review_status !== 'rejected') {
          throw new Problem(409, 'not_rejected', 'Diese Seite ist nicht abgelehnt');
        }
        await tx.creators.update({
          where: { id: creator.id },
          data: { review_status: 'pending', review_reason: null },
        });
      });
      return reply.code(204).send();
    },
  );

  app.get('/creators/me/features', { config: { access: 'user', team: 'any' } }, async (request) => {
    const rows = await db.creator_features.findMany({
      where: { creator_id: requireCreator(request).creatorId },
    });
    return {
      items: FEATURES.map((key) => ({
        key,
        enabled: rows.some((r) => r.feature === key && r.enabled),
        available: isAvailable(key),
      })),
      next_cursor: null,
    };
  });

  app.patch(
    '/creators/me/features/:feature',
    {
      config: { access: 'user' },
      schema: {
        params: z.object({ feature: featureKey }),
        body: z.strictObject({ enabled: z.boolean() }),
      },
    },
    (request) =>
      editing(request, async (tx, { id: creator_id }) => {
        const { feature } = request.params;
        const { enabled } = request.body;
        if (!isAvailable(feature)) throw invalidField('enabled', 'unavailable', 'Kommt später');
        if (enabled) await enableFeature(tx, creator_id, feature);
        else {
          // Ausschalten verbirgt den Bereich nur; Inhalte und Einstellungen bleiben (SN-3).
          await tx.creator_features.upsert({
            where: { creator_id_feature: { creator_id, feature } },
            create: { creator_id, feature, enabled },
            update: { enabled },
          });
        }
        return { key: feature, enabled, available: true };
      }),
  );

  app.get('/creators/me/theme', { config: { access: 'user', team: 'any' } }, async (request) => {
    const theme = await db.themes.findUnique({
      where: { creator_id: requireCreator(request).creatorId },
      include: themeInclude,
    });
    if (!theme) throw notFound();
    return themeView(env, theme);
  });

  app.patch('/creators/me/theme', { config: { access: 'user' }, schema: { body: themeBody } }, (request) =>
    editing(request, async (tx, { id: creator_id }) => {
      const data = { ...request.body };
      const before = await tx.themes.findUniqueOrThrow({ where: { creator_id } });
      const { background_color, text_color } = { ...before, ...data };
      // Die Schriftfarbe gehört zum eigenen Hintergrund. Ohne ihn muss sie auf hell und dunkel passen.
      if (!background_color) data.text_color = null;
      else if (text_color && contrast(background_color, text_color) < MIN_CONTRAST) {
        throw invalidField('text_color', 'low_contrast', 'Die Schrift hebt sich zu wenig vom Hintergrund ab');
      }
      if (data.logo_media_id) await requireOwnImage(tx, creator_id, 'logo_media_id', data.logo_media_id);
      if (data.logo_media_id !== undefined) {
        data.logo_is_svg = Boolean(data.logo_media_id && data.logo_is_svg);
        data.logo_color ??= null;
      } else if (data.logo_is_svg !== undefined) {
        throw invalidField('logo_media_id', 'missing', 'Zum Dateiformat gehört ein Logo');
      }
      if (data.logo_color && !(data.logo_is_svg ?? before.logo_is_svg))
        throw invalidField('logo_color', 'invalid', 'Nur ein SVG-Logo lässt sich einfärben');
      if (data.hide_platform_badge) {
        const allowed = await tx.creator_plans.count({
          where: { creator_id, ended_at: null, plans: { can_hide_badge: true } },
        });
        if (!allowed) throw new Problem(403, 'plan_required', 'Dafür braucht es mindestens den Pro-Tarif');
      }
      return themeView(env, await tx.themes.update({ where: { creator_id }, data, include: themeInclude }));
    }),
  );

  app.get(
    '/pages/:kind',
    { config: { access: 'user' }, schema: { params: kindParams, querystring: slugQuery } },
    async (request) => {
      const { creatorId: creator_id } = requireCreator(request);
      const page = await db.pages.findUnique({
        where: { creator_id_kind_slug: { creator_id, kind: request.params.kind, slug: request.query.slug } },
        include: pageInclude,
      });
      if (!page) throw notFound();
      return page.kind === 'links' ? linkPageView(db, env, page) : pageView(env, page);
    },
  );

  app.patch(
    '/pages/:kind',
    { config: { access: 'user' }, schema: { params: kindParams, querystring: slugQuery, body: pageBody } },
    (request) =>
      editing(request, async (tx, { id: creator_id }) => {
        const { sections, settings, updated_at, ...data } = request.body;
        const { kind } = request.params;
        const page = await tx.pages.findUnique({
          where: { creator_id_kind_slug: { creator_id, kind, slug: request.query.slug } },
          include: pageInclude,
        });
        if (!page) throw notFound();
        if (settings && kind !== 'links')
          throw invalidField('settings', 'unsupported', 'Gehört zur Link-Seite');
        if (updated_at && new Date(updated_at).getTime() !== page.updated_at.getTime()) {
          throw new Problem(409, 'page_changed', 'Die Seite wurde inzwischen an anderer Stelle geändert');
        }
        if (data.og_image_media_id) {
          await requireOwnImage(tx, creator_id, 'og_image_media_id', data.og_image_media_id);
        }
        if (settings?.background?.kind === 'image')
          await requireImages(tx, creator_id, 'settings', [settings.background.image_media_id]);
        await tx.pages.update({ where: { id: page.id }, data: { ...data, ...(settings && { settings }) } });
        if (sections) {
          const links = kind === 'links';
          const contents = links ? await checkedBlocks(tx, creator_id, sections) : checkedSections(sections);
          const known = new Map(page.page_sections.map((s) => [s.id, s.kind]));
          // Klicks zählen je Kennung. Der Editor vergibt sie darum selbst, noch bevor er zum ersten Mal sichert.
          const fresh = links ? await usableIds(tx, page.id, sections) : new Set<string>();
          await tx.page_sections.deleteMany({ where: { page_id: page.id } });
          await tx.page_sections.createMany({
            data: sections.map(({ id, kind, is_visible }, position) => ({
              // Nur eigene Kennungen bleiben bestehen.
              ...(id && (known.get(id) === kind || fresh.has(id)) && { id }),
              creator_id,
              page_id: page.id,
              kind,
              position,
              is_visible,
              content: contents[position] as Prisma.InputJsonObject,
            })),
          });
          await touchPage(tx, page.id);
        }
        const saved = await tx.pages.findUniqueOrThrow({ where: { id: page.id }, include: pageInclude });
        return kind === 'links' ? linkPageView(tx, env, saved) : pageView(env, saved);
      }),
  );
}
