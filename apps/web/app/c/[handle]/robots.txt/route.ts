import { publicSite } from '@/lib/site';

export async function GET(_request: Request, { params }: { params: Promise<{ handle: string }> }) {
  const { url } = await publicSite((await params).handle);
  return new Response(`User-agent: *\nAllow: /\n\nSitemap: ${url}/sitemap.xml\n`, {
    headers: { 'content-type': 'text/plain; charset=utf-8' },
  });
}
