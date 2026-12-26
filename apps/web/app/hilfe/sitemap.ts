import type { MetadataRoute } from 'next';
import { helpOrigin } from '@/lib/config';
import { helpContent } from './inhalt';
import { helpDe } from '@/messages/help-de';
export const dynamic = 'force-dynamic';
export default function sitemap(): MetadataRoute.Sitemap {
  const { articles, topics } = helpContent(helpDe);
  return [
    '',
    'anleitungen',
    ...topics.map((t) => 'thema/' + t.slug),
    ...articles.map((a) => 'artikel/' + a.slug),
  ].map((path) => ({ url: helpOrigin() + '/' + path }));
}
