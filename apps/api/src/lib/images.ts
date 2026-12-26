import {
  isAvatarPack,
  PACK_AVATAR_SIZE,
  packAvatarIndex,
  packAvatarPath,
  pickAvatar,
} from '@aera/core/avatar-packs';
import type { CoverCrop } from '@aera/core/page';
import type { creators, DbLike, media_assets, Prisma } from '@aera/db';
import type { Env } from '../env';

/** Schema `Image` aus openapi.yaml. */
export const imageView = (env: Env, media: media_assets | null) =>
  media?.status === 'ready' && media.deleted_at === null
    ? {
        media_id: media.id,
        url: `${env.WEB_ORIGIN}/v1/images/${media.id}/display`,
        width: media.width,
        height: media.height,
        alt: media.alt_text,
      }
    : null;

export function avatarView(env: Env, media: media_assets | null) {
  const view = imageView(env, media);
  if (!view || !media?.avatar_crop) return view;
  const { version, size, ...crop } = media.avatar_crop as CoverCrop & { version: string; size: number };
  return {
    ...view,
    crop,
    url: `${env.WEB_ORIGIN}/v1/images/${media.id}/avatar?v=${version}`,
    width: size,
    height: size,
  };
}

/** Lädt das Profilbild einer Person mit, das sie im Konto gewählt hat. */
export const userImage = {
  media_assets_users_avatar_media_idTomedia_assets: true,
} satisfies Prisma.usersInclude;
type WithImage = Prisma.usersGetPayload<{ select: { id: true } & typeof userImage }>;

type PackChoice = Pick<creators, 'avatar_pack' | 'own_avatar_pack_id'>;

/** Bilder eines eigenen Pakets, ohne gesperrte. */
export const packImages = {
  avatar_pack_images: {
    where: { media_assets: { status: 'ready', deleted_at: null } },
    orderBy: { position: 'asc' },
    include: { media_assets: true },
  },
} satisfies Prisma.avatar_packsInclude;

/** Lädt das Paket, das der Creator gewählt hat, und ergibt daraus das Bild für eine Person. Ohne Paket gibt es keines. */
export async function packAvatars(
  db: DbLike,
  env: Env,
  { avatar_pack: pack, own_avatar_pack_id: ownId }: PackChoice,
) {
  const own = ownId ? await db.avatar_packs.findUnique({ where: { id: ownId }, select: packImages }) : null;
  return loadedPackAvatars(env, pack, own);
}

/** Für Listen mit mehreren Creatorn kann Prisma alle gewählten Pakete direkt mitladen. */
export function loadedPackAvatars(
  env: Env,
  pack: string | null,
  own: Prisma.avatar_packsGetPayload<{ select: typeof packImages }> | null,
) {
  if (own) {
    const images = own.avatar_pack_images.map((row) => row.media_assets);
    return (userId: string) => {
      const view = imageView(env, pickAvatar(userId, images));
      return view && { ...view, media_id: null };
    };
  }
  return (userId: string) =>
    isAvatarPack(pack)
      ? {
          media_id: null,
          url: env.WEB_ORIGIN + packAvatarPath(pack, packAvatarIndex(userId)),
          width: PACK_AVATAR_SIZE,
          height: PACK_AVATAR_SIZE,
          alt: null,
        }
      : null;
}

/**
 * Schema `MemberImage`: das Bild eines Mitglieds, wie es auf der Seite dieses Creators erscheint. Ein eigenes Bild geht
 * vor, sonst kommt eines aus dem Paket (`packAvatars`).
 */
export const memberImage = (env: Env, avatarOf: Awaited<ReturnType<typeof packAvatars>>, user: WithImage) =>
  avatarView(env, user.media_assets_users_avatar_media_idTomedia_assets) ?? avatarOf(user.id);

/** Dasselbe für viele Mitglieder eines Creators auf einmal. */
export async function memberImages(db: DbLike, env: Env, creatorId: string, userIds: string[]) {
  if (!userIds.length) return () => null;
  const [creator, users] = await Promise.all([
    db.creators.findUniqueOrThrow({
      where: { id: creatorId },
      select: { avatar_pack: true, own_avatar_pack_id: true },
    }),
    db.users.findMany({
      where: { id: { in: [...new Set(userIds)] } },
      select: { id: true, ...userImage },
    }),
  ]);
  const avatarOf = await packAvatars(db, env, creator);
  const images = new Map(users.map((user) => [user.id, memberImage(env, avatarOf, user)]));
  return (userId: string) => images.get(userId) ?? null;
}
