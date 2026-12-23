import type { MetadataRoute } from 'next';
import { webOrigin } from '@/lib/config';

export const dynamic = 'force-dynamic';

/** Seiten von aera selbst. Jeder Creator hat unter seiner Adresse eine eigene Sitemap. */
export default function sitemap(): MetadataRoute.Sitemap {
  return ['', '/entdecken', '/registrieren', '/nutzungsbedingungen'].map((path) => ({
    url: webOrigin() + path,
  }));
}
