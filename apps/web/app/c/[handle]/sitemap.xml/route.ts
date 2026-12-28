import { serverApi } from '@/lib/server';
import { publicSite } from '@/lib/site';
import { translatedPath, translatedUrl } from '@/lib/search-urls';
import type { Page } from '@/lib/types';

/** Mehr Adressen nimmt keine Suchmaschine aus einer Datei. */
const MAX = 50_000;
const xml = (value: string) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

export async function GET(_request: Request, { params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params;
  const { url: home, locales, website } = await publicSite(handle);
  const urls: string[] = [];
  if (website) {
    const paths = [
      ...website.site.pages.slice(1).map((p) => '/' + p.slug),
      ...website.targets
        .filter((t) => ['hub:posts', 'hub:club', 'hub:shop', 'hub:courses'].includes(t.key))
        .map((t) => t.path),
    ];
    for (const path of paths) urls.push('<url><loc>' + xml(home + path) + '</loc></url>');
  }
  let cursor: string | null = null;
  do {
    const query: string = new URLSearchParams({ limit: '100', ...(cursor && { cursor }) }).toString();
    const page: Page<{ path: string; updated_at: string }> | null = await serverApi(
      `/creators/${encodeURIComponent(handle)}/sitemap?${query}`,
      'notFound',
      'public',
    );
    for (const { path, updated_at } of page?.items ?? []) {
      const url = home + (path === '/' ? '' : path);
      const versions =
        locales.length > 1 && translatedPath(path)
          ? locales.map((locale) => translatedUrl(url, locale))
          : [url];
      for (const loc of versions) {
        if (urls.length === MAX) break;
        // Änderungen an Übersetzungen erhalten einen eigenen Zeitstempel in der Datenbank.
        const modified = versions.length > 1 ? '' : `<lastmod>${updated_at}</lastmod>`;
        urls.push(`<url><loc>${xml(loc)}</loc>${modified}</url>`);
      }
      if (urls.length === MAX) break;
    }
    cursor = page?.next_cursor ?? null;
  } while (cursor && urls.length < MAX);
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`,
    { headers: { 'content-type': 'application/xml; charset=utf-8' } },
  );
}
