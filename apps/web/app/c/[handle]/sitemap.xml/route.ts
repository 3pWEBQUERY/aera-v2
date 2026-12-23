import { serverApi } from '@/lib/server';
import { loadSite } from '@/lib/site';
import type { Page } from '@/lib/types';

/** Mehr Adressen nimmt keine Suchmaschine aus einer Datei. */
const MAX = 50_000;

export async function GET(_request: Request, { params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params;
  const { url: home } = await loadSite(handle);
  const entries: { path: string; updated_at: string }[] = [];
  let cursor: string | null = null;
  do {
    const query: string = new URLSearchParams({ limit: '100', ...(cursor && { cursor }) }).toString();
    const page: Page<(typeof entries)[number]> | null = await serverApi(
      `/creators/${encodeURIComponent(handle)}/sitemap?${query}`,
    );
    entries.push(...(page?.items ?? []));
    cursor = page?.next_cursor ?? null;
  } while (cursor && entries.length < MAX);
  const urls = entries
    .slice(0, MAX)
    .map(
      ({ path, updated_at }) =>
        `<url><loc>${home}${path === '/' ? '' : path}</loc><lastmod>${updated_at}</lastmod></url>`,
    );
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`,
    { headers: { 'content-type': 'application/xml; charset=utf-8' } },
  );
}
