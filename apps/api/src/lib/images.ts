import type { media_assets, Prisma } from '@aera/db';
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
