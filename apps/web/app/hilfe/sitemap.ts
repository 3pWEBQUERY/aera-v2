import type { MetadataRoute } from 'next';
import { helpOrigin } from '@/lib/config';
import { articles, topics } from './inhalt';
export const dynamic = 'force-dynamic';
export default function sitemap(): MetadataRoute.Sitemap {
  return ['', ...topics.map((t) => 'thema/' + t.slug), ...articles.map((a) => 'artikel/' + a.slug)].map(
    (path) => ({ url: helpOrigin() + '/' + path }),
  );
}
