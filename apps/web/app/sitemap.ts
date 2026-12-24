import type { MetadataRoute } from 'next';
import { LEGAL_PAGES } from '@/legal/types';
import { webOrigin } from '@/lib/config';

export const dynamic = 'force-dynamic';

/** Seiten von Ovateo selbst. Jeder Creator hat unter seiner Adresse eine eigene Sitemap. */
export default function sitemap(): MetadataRoute.Sitemap {
  return ['', 'entdecken', 'registrieren', ...LEGAL_PAGES].map((path) => ({
    url: `${webOrigin()}/${path}`,
  }));
}
