import type { MetadataRoute } from 'next';
import { headers } from 'next/headers';
import { sponsoringUrl } from '@aera/core/page';
import { webOrigin } from '@/lib/config';

/** Erst bei der Anfrage, denn die Adresse steht beim Bauen noch nicht fest. */
export const dynamic = 'force-dynamic';

export default async function robots(): Promise<MetadataRoute.Robots> {
  const url = new URL(sponsoringUrl(webOrigin()));
  if (url.pathname === '/' && (await headers()).get('host') === url.host) {
    return {
      rules: { userAgent: '*', allow: '/', disallow: ['/v1/'] },
      sitemap: url.origin + '/sitemap.xml',
    };
  }
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: [
        '/admin',
        '/melden',
        '/konto',
        '/uebersicht',
        '/bibliothek',
        '/postfach',
        '/nachricht/',
        '/stream-alerts',
        '/stream-freigabe',
        '/stream-overlay',
        '/studio',
        '/seite',
        '/start',
        '/anmelden/',
        '/einwilligung',
        '/folgen/',
      ],
    },
    sitemap: `${webOrigin()}/sitemap.xml`,
  };
}
