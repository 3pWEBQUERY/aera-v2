import type { Creator, LinkPage, SitePage } from './types';

export const previewRobots = { 'max-image-preview': 'large' } as const;

/** Nur für automatisch gebildete Auszüge. Ein eigener Suchtext bleibt unverändert. */
export function shorten(full: string) {
  const text = full.replace(/\s+/g, ' ').trim();
  if (text.length <= 160) return text || undefined;
  const chars = Array.from(text.slice(0, 322));
  if (chars.length <= 160) return text;
  return (
    chars
      .slice(0, 158)
      .join('')
      .replace(/\s+\S*$/, '') + ' …'
  );
}

/** Studio und öffentliche Seite nutzen dieselbe Reihenfolge. Versteckte Abschnitte bleiben im Editor. */
export function searchPreview(
  creator: Pick<Creator, 'name' | 'bio'>,
  page: SitePage | LinkPage,
  linkSlug?: string,
) {
  const links = page.kind === 'links';
  const about = !links && page.sections.find((part) => part.kind === 'about' && part.is_visible);
  const intro = links ? page.settings.intro?.trim() : undefined;
  const description = shorten(intro || creator.bio?.trim() || (about && about.content.text) || '');
  const title = links ? creator.name + ' · ' + (linkSlug?.replaceAll('-', ' ') || 'Links') : creator.name;
  return {
    title: page.seo_title?.trim() || title,
    description: page.seo_description?.trim() || description,
    fallback: description,
  };
}
