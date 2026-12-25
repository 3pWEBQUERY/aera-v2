import { helpOrigin } from '@/lib/config';
export function GET() {
  return new Response('User-agent: *\nAllow: /\nSitemap: ' + helpOrigin() + '/sitemap.xml\n', {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}
