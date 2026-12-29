import type { MetadataRoute } from 'next';
import { LEGAL_PAGES } from '@/legal/types';
import { headers } from 'next/headers';
import { sponsoringUrl } from '@aera/core/page';
import { webOrigin } from '@/lib/config';
import { platformEntries } from '@/lib/search-urls';

export const dynamic = 'force-dynamic';

/** Seiten von Ovateo selbst. Jeder Creator hat unter seiner Adresse eine eigene Sitemap. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const url = new URL(sponsoringUrl(webOrigin()));
  if (url.pathname === '/' && (await headers()).get('host') === url.host)
    return [{ url: url.href }, { url: url.origin + '/pakete' }, { url: url.origin + '/kampagnen' }];
  return ['', 'roadmap', 'entdecken', 'registrieren', ...LEGAL_PAGES].flatMap((path) =>
    platformEntries(`${webOrigin()}/${path}`),
  );
}
