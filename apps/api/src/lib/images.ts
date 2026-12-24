import { isAvatarPack, PACK_AVATAR_SIZE, packAvatarIndex, packAvatarPath } from '@aera/core/avatar-packs';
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

/** Lädt das Profilbild einer Person mit, das sie im Konto gewählt hat. */
export const userImage = {
  media_assets_users_avatar_media_idTomedia_assets: true,
} satisfies Prisma.usersInclude;
type WithImage = Prisma.usersGetPayload<{ select: { id: true } & typeof userImage }>;

/**
 * Schema `MemberImage`: das Bild eines Mitglieds, wie es auf der Seite dieses Creators erscheint. Ein eigenes Bild geht
 * vor, sonst kommt eines aus dem Paket, das der Creator gewählt hat. Ohne Paket bleibt es leer.
 */
export function memberImage(env: Env, { avatar_pack: pack }: Pick<creators, 'avatar_pack'>, user: WithImage) {
  const own = imageView(env, user.media_assets_users_avatar_media_idTomedia_assets);
  if (own || !isAvatarPack(pack)) return own;
  const url = env.WEB_ORIGIN + packAvatarPath(pack, packAvatarIndex(user.id));
  return { media_id: null, url, width: PACK_AVATAR_SIZE, height: PACK_AVATAR_SIZE, alt: null };
}

/** Dasselbe für viele Mitglieder eines Creators auf einmal. */
export async function memberImages(db: DbLike, env: Env, creatorId: string, userIds: string[]) {
  const [creator, users] = userIds.length
    ? await Promise.all([
        db.creators.findUniqueOrThrow({ where: { id: creatorId }, select: { avatar_pack: true } }),
        db.users.findMany({
          where: { id: { in: [...new Set(userIds)] } },
          select: { id: true, ...userImage },
        }),
      ])
    : [null, []];
  const images = new Map(users.map((user) => [user.id, memberImage(env, creator!, user)]));
  return (userId: string) => images.get(userId) ?? null;
}
