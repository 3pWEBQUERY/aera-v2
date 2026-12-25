import { isDemoCreator } from '@aera/core/demo';
import { profileLinks } from '@aera/core/link-page';
import type { creators, DbLike, Prisma } from '@aera/db';
import { isClosing } from '@aera/db/deletion';
import type { FastifyRequest } from 'fastify';
import type { Env } from '../env';
import { toPostDisplay } from '@aera/core/post-display';
import { needsSecondFactor, requireCreator, type Auth } from '../plugins/sessions';
import { avatarView, imageView } from './images';
import { invalidField, notFound, Problem } from './problem';

/** Tarif und verfügbare Bereiche der aktiven Seite, auch beim Arbeiten im Team. */
export async function studioPlan(db: DbLike, creator_id: string) {
  const current = await db.creator_plans.findFirst({
    where: { creator_id, ended_at: null },
    select: {
      plan_code: true,
      plans: { select: { team_roles: true, can_hide_badge: true, highlight_minutes_per_month: true } },
    },
  });
  return {
    plan: current?.plan_code ?? 'standard',
    plan_access: {
      team: current?.plans.team_roles ?? false,
      highlights: (current?.plans.highlight_minutes_per_month ?? 0) > 0,
      hide_badge: current?.plans.can_hide_badge ?? false,
    },
  };
}

/** Ist die Anfrage vom Inhaber dieser Seite, mit zweitem Faktor, falls nötig? */
export const isOwner = (auth: Auth | null, creatorId: string) =>
  auth?.creatorId === creatorId && !needsSecondFactor(auth);

/**
 * Führt eine Änderung an der eigenen Seite aus. Die Sperre auf dem Creator reiht gleichzeitige Änderungen auf;
 * damit bleiben Reihenfolgen, Adressen und Preise eindeutig.
 */
export function editing<T>(
  request: FastifyRequest,
  action: (tx: DbLike, creator: creators, auth: Auth) => Promise<T>,
  options?: { timeout: number },
): Promise<T> {
  const auth = requireCreator(request);
  return request.server.ctx.db.$transaction(async (tx) => {
    await tx.$queryRaw`select id from creators where id = ${auth.creatorId}::uuid for update`;
    const creator = await tx.creators.findUniqueOrThrow({ where: { id: auth.creatorId } });
    if (!creator.onboarding_completed_at) {
      throw new Problem(409, 'onboarding_incomplete', 'Zuerst kommt das Einrichten der Seite');
    }
    return action(tx, creator, auth);
  }, options);
}

export async function requireOwnImage(
  db: DbLike,
  creator_id: string,
  field: string,
  id: string,
  purpose = 'public_image',
) {
  const usable = await db.media_assets.count({
    where: { id, creator_id, purpose, kind: 'image', status: 'ready', deleted_at: null },
  });
  if (!usable) throw invalidField(field, 'not_found', 'Dieses Bild gibt es nicht');
}

/** Bild, Audio, Video oder Datei für einen Beitrag oder eine Lektion. */
export async function requireOwnContent(
  db: DbLike,
  creator_id: string,
  id: string,
  kind?: string,
  field = 'media',
) {
  const usable = await db.media_assets.count({
    where: {
      id,
      creator_id,
      kind,
      purpose: 'content',
      deleted_at: null,
      // Ein Video darf in den Entwurf, während es noch umgewandelt wird.
      OR: [{ status: 'ready' }, { kind: 'video', status: 'processing' }],
    },
  });
  if (!usable) throw invalidField(field, 'not_found', 'Diese Datei gibt es nicht');
}

export async function features(db: DbLike, creatorId: string) {
  const rows = await db.creator_features.findMany({ where: { creator_id: creatorId, enabled: true } });
  return new Set(rows.map((r) => r.feature));
}

/** Nur die Demo zeigt Preise ohne Auszahlungskonto. Ob ein Kauf möglich ist, prüft findPurchase. */
export async function paidOffersVisible(db: DbLike, creatorId: string) {
  if (isDemoCreator(creatorId)) return !(await isClosing(db, creatorId));
  const account = await db.payout_accounts.findUnique({ where: { creator_id: creatorId } });
  return Boolean(account?.payouts_enabled) && !(await isClosing(db, creatorId));
}

export async function creatorImages(db: DbLike, env: Env, creator: creators) {
  const images = await creatorImageViews(db, env, [creator]);
  return images(creator);
}

/** Lädt alle Profil- und Titelbilder der angezeigten Creator mit einer Abfrage. */
export async function creatorImageViews(db: DbLike, env: Env, rows: creators[]) {
  const ids = rows.flatMap((row) => [row.avatar_media_id, row.cover_media_id]).filter((id) => id !== null);
  const media = ids.length ? await db.media_assets.findMany({ where: { id: { in: ids } } }) : [];
  const byId = new Map(media.map((image) => [image.id, image]));
  const find = (id: string | null) => (id ? (byId.get(id) ?? null) : null);
  return (creator: creators) => {
    const cover = imageView(env, find(creator.cover_media_id));
    const crop = { x: creator.cover_x, y: creator.cover_y, zoom: creator.cover_zoom };
    return { avatar: avatarView(env, find(creator.avatar_media_id)), cover: cover && { ...cover, crop } };
  };
}

export const themeInclude = { media_assets: true } satisfies Prisma.themesInclude;
/** Schema `Theme`. */
export const themeView = (env: Env, theme: Prisma.themesGetPayload<{ include: typeof themeInclude }>) => ({
  accent_color: theme.accent_color,
  background_color: theme.background_color,
  text_color: theme.text_color,
  font: theme.font,
  logo: imageView(env, theme.media_assets),
  logo_is_svg: theme.logo_is_svg,
  logo_color: theme.logo_color,
  social_links: profileLinks.parse(theme.social_links),
  mode: theme.mode,
  layout: theme.layout,
  post_display: toPostDisplay(theme.post_display),
  hide_platform_badge: theme.hide_platform_badge,
});

export async function findPublicCreator(db: DbLike, handle: string) {
  const creator = await db.creators.findUnique({ where: { handle } });
  if (!creator || creator.status === 'deleted') throw notFound();
  return creator;
}
