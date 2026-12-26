import { lookup } from 'node:dns/promises';
import { get } from 'node:https';
import { BlockList, isIP } from 'node:net';
import sharp from 'sharp';
import { invalidField } from './problem';

const invalid = () => invalidField('url', 'invalid', 'Produktseite konnte nicht gelesen werden');
const local = new BlockList();
for (const [ip, bits] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.88.99.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 3],
] as const)
  local.addSubnet(ip, bits);

export function productLink(value: string) {
  try {
    const u = new URL(value);
    return (
      u.protocol === 'https:' &&
      !u.port &&
      !u.username &&
      !u.password &&
      !isIP(u.hostname) &&
      /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(u.hostname) &&
      !u.hostname.endsWith('.local')
    );
  } catch {
    return false;
  }
}

// Ausschliesslich öffentliches HTTPS. Pro Sprung die aufgelöste IPv4-Adresse prüfen und
// für die Verbindung fest vorgeben. Keine Cookies, Skripte oder Anmeldedaten übernehmen.
async function download(link: string, image: boolean, signal: AbortSignal) {
  for (let i = 0; i < 4; i++) {
    if (!productLink(link)) throw invalid();
    const url = new URL(link);
    const { address } = await lookup(url.hostname, { family: 4 });
    if (local.check(address)) throw invalid();
    const response = await new Promise<import('node:http').IncomingMessage>((resolve, reject) => {
      get(
        url,
        {
          agent: false,
          signal,
          family: 4,
          lookup: (_host, _options, cb) => cb(null, address, 4),
          headers: {
            'user-agent': 'Ovateo Product Preview',
            'accept-encoding': 'identity',
            accept: image ? 'image/*' : 'text/html',
          },
        },
        resolve,
      ).on('error', reject);
    });
    if ([301, 302, 303, 307, 308].includes(response.statusCode ?? 0) && response.headers.location) {
      response.destroy();
      link = new URL(response.headers.location, url).href;
      continue;
    }
    const mime = response.headers['content-type']?.split(';')[0]?.trim() ?? '';
    if (
      response.statusCode !== 200 ||
      !(image ? /^image\/(jpeg|png|webp|avif)$/.test(mime) : mime === 'text/html')
    ) {
      response.destroy();
      throw invalid();
    }
    const data: Buffer[] = [];
    let length = 0;
    for await (const chunk of response) {
      length += chunk.length;
      if (length > (image ? 5000000 : 1800000)) {
        response.destroy();
        throw invalid();
      }
      data.push(chunk);
    }
    return { url, data: Buffer.concat(data) };
  }
  throw invalid();
}
const clean = (s: string) =>
  s
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#(?:39|x27);/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
export function readProduct(html: string) {
  const fields = new Map<string, string>();
  for (const match of html.matchAll(/<meta\s+[^>]{1,4096}>/gi)) {
    const attrs = new Map<string, string>();
    for (const a of match[0].matchAll(/([\w:-]+)\s*=\s*["']([^"']*)["']/g))
      attrs.set(a[1]!.toLowerCase(), clean(a[2]!));
    const key = attrs.get('property') ?? attrs.get('name') ?? attrs.get('itemprop');
    if (key && attrs.has('content')) fields.set(key.toLowerCase(), attrs.get('content')!);
  }
  const title =
    fields.get('og:title') ??
    fields.get('twitter:title') ??
    clean(html.match(/<title[^>]*>([^<]*)/i)?.[1] ?? '');
  const price =
    fields.get('product:price:amount') ??
    fields.get('price') ??
    html.match(/"price"\s*:\s*"?([\d,.]+)/i)?.[1];
  const currency =
    fields.get('product:price:currency') ??
    fields.get('pricecurrency') ??
    html.match(/"priceCurrency"\s*:\s*"([A-Z]{3})"/i)?.[1];
  const amount =
    price && /^\d+(?:[.,]\d{1,2})?$/.test(price) ? Math.round(Number(price.replace(',', '.')) * 100) : null;
  return {
    title: title.slice(0, 80),
    price: amount,
    currency: currency?.toUpperCase(),
    image: fields.get('og:image') ?? fields.get('twitter:image'),
  };
}
export async function importWish(link: string) {
  const signal = AbortSignal.timeout(9000);
  const page = await download(link, false, signal).catch(() => {
    throw invalid();
  });
  const { image, ...fields } = readProduct(page.data.toString());
  let picture: string | null = null;
  if (image) {
    try {
      const { data } = await download(new URL(image, page.url).href, true, signal);
      const img = sharp(data, { limitInputPixels: 20000000 });
      const format = (await img.metadata()).format;
      if (format && ['jpeg', 'png', 'webp', 'heif'].includes(format))
        picture =
          'data:image/webp;base64,' +
          (
            await img
              .rotate()
              .resize(900, 900, { fit: 'inside', withoutEnlargement: true })
              .webp({ quality: 84 })
              .toBuffer()
          ).toString('base64');
    } catch {
      /* Titel und Preis lassen sich auch ohne Bild übernehmen. */
    }
  }
  if (!fields.title && !picture && !fields.price) throw invalid();
  return { ...fields, picture };
}
