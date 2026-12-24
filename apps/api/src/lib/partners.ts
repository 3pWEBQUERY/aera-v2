import type { creators, DbLike } from '@aera/db';
import type { Env } from '../env';
import { creatorImages } from './creators';
import { siteUrl } from './site-url';

/** Schema `CollabPartner`: die andere Seite einer Vereinbarung (P-1 bis P-3). */
export async function partnerView(db: DbLike, env: Env, creator: creators) {
  return {
    name: creator.name,
    handle: creator.handle,
    avatar: (await creatorImages(db, env, creator)).avatar,
    url: creator.status === 'published' ? await siteUrl(db, env.WEB_ORIGIN, creator) : null,
  };
}
