import type { Kit } from '@aera/core/ecosystem';
import { formatPrice } from '@aera/core/money';
import { isHandle } from '@aera/core/onboarding';
import { sponsoringUrl } from '@aera/core/page';
import { API_URL, webOrigin } from '@/lib/config';

function escape(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

// Eigenes Dokument ohne Skripte, Sitzung oder Drittressourcen. Keine Cookie-Header weitergeben.
export async function GET(request: Request, { params }: { params: Promise<{ handle: string }> }) {
  const url = new URL(request.url);
  const { handle } = await params;
  const de = url.searchParams.get('lang') !== 'en';
  const headers = {
    'content-type': 'text/html; charset=utf-8',
    'cache-control': 'no-store',
    'x-robots-tag': 'noindex, nofollow',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer',
    'content-security-policy':
      "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors https: http:; sandbox allow-popups allow-popups-to-escape-sandbox",
  };
  const origin = webOrigin();
  const portal = new URL(sponsoringUrl(origin));
  if (request.headers.get('host') !== portal.host || portal.pathname !== '/' || !isHandle(handle))
    return new Response(null, { status: 404, headers });
  const response = await fetch(API_URL + '/v1/sponsoring/kit?handle=' + encodeURIComponent(handle), {
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(7000),
  }).catch(() => null);
  if (!response?.ok)
    return new Response(de ? 'Media-Kit derzeit nicht verfügbar.' : 'Media kit currently unavailable.', {
      status: response?.status === 404 ? 404 : 503,
      headers,
    });
  const kit = (await response.json()) as Kit;
  const packages = kit.packages
    .slice(0, 3)
    .map(
      (p) =>
        '<li><span>' +
        escape(p.title) +
        '</span><b>' +
        escape(p.prices.map((x) => formatPrice(x.amount_minor, x.currency)).join(' / ')) +
        '</b></li>',
    )
    .join('');
  const target = new URL(sponsoringUrl(origin, kit.handle));
  target.searchParams.set('sprache', de ? 'de' : 'en');
  return new Response(
    `<!doctype html><html lang="${de ? 'de' : 'en'}"><head><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>${escape(kit.name)} · Ovateo</title>
    <style>
    *{box-sizing:border-box}body{margin:0;font:16px/1.5 system-ui,sans-serif;color:#171934}
    main{background:white;border:1px solid #dde0ed;overflow:hidden;border-radius:18px;padding:22px;overflow-wrap:anywhere}
    header{background:linear-gradient(120deg,#111636,#392f91);color:white;margin:-22px -22px 16px;padding:20px 22px}
    small{letter-spacing:.14em;font-weight:650;font-size:.72rem}h1{font-size:1.55rem;line-height:1.15;letter-spacing:-.04em;margin:8px 0 0}
    p,li span{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3;overflow:hidden}
    ul{list-style:none;padding:0}li{display:flex;flex-wrap:wrap;gap:4px 15px;padding:7px 0;border-top:1px solid #e0e3ed;font-size:.9rem}
    li span{flex:1 1 110px;-webkit-line-clamp:1}a{color:#293eb8;font-weight:650;text-underline-offset:4px}
    </style></head><body><main><header><small>OVATEO / MEDIA KIT</small>
    <h1>${escape(kit.name)}</h1></header><p>${escape(kit.pitch)}</p>
    ${packages ? '<ul>' + packages + '</ul>' : ''}
    <a href="${escape(target.href)}" target="_blank" rel="noopener noreferrer">${de ? 'Media-Kit ansehen' : 'View media kit'} ↗</a></main></body></html>`,
    { headers },
  );
}
