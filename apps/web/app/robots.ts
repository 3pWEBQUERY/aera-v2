import type { MetadataRoute } from 'next';
import { webOrigin } from '@/lib/config';

/** Erst bei der Anfrage, denn die Adresse steht beim Bauen noch nicht fest. */
export const dynamic = 'force-dynamic';

export default function robots(): MetadataRoute.Robots {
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
