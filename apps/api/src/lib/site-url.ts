import { domainUrl } from '@aera/core/domain';
import { creatorUrl } from '@aera/core/page';
import type { creators, DbLike } from '@aera/db';

/** Hauptadresse der Seite: die eigene Domain, sobald sie aktiv ist, sonst name.<Domain>. */
export async function siteUrl(db: DbLike, webOrigin: string, creator: Pick<creators, 'id' | 'handle'>) {
  const own = await db.custom_domains.findFirst({
    where: { creator_id: creator.id, is_primary: true, status: 'active' },
    select: { hostname: true },
  });
  return own ? domainUrl(webOrigin, own.hostname) : creatorUrl(webOrigin, creator.handle);
}
