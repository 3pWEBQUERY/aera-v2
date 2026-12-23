import { loadSite, siteLinks } from '@/lib/site';

export async function GET(_request: Request, { params }: { params: Promise<{ handle: string }> }) {
  const { creator } = await loadSite((await params).handle);
  const { home } = siteLinks(creator.handle);
  return new Response(`User-agent: *\nAllow: /\n\nSitemap: ${home}/sitemap.xml\n`, {
    headers: { 'content-type': 'text/plain; charset=utf-8' },
  });
}
