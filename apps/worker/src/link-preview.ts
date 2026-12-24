import { lookup as resolve } from 'node:dns';
import { request as http } from 'node:http';
import { request as https } from 'node:https';
import { BlockList, isIP, type LookupFunction } from 'node:net';
import { rowJob } from '@aera/core/queues';
import type { Db } from '@aera/db';

const TIMEOUT = 5000;
const MAX_BYTES = 512 * 1024;
const REDIRECTS = 3;
const TITLE_MAX = 200;
const TEXT_MAX = 300;

/** Alles, was nicht zum öffentlichen Netz gehört. Sonst fragte der Worker im Auftrag eines Fans eigene Dienste ab. */
const inside = new BlockList();
for (const [address, bits] of [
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
  inside.addSubnet(address, bits, 'ipv4');
/** Von IPv6 gilt nur der öffentliche Bereich, ohne Tunnel, die auf eine IPv4-Adresse zeigen. */
const outside6 = new BlockList();
outside6.addSubnet('2000::', 3, 'ipv6');
for (const [address, bits] of [
  ['2001::', 23],
  ['2001:db8::', 32],
  ['2002::', 16],
] as const)
  inside.addSubnet(address, bits, 'ipv6');

export const isPublic = (address: string) =>
  isIP(address) === 4
    ? !inside.check(address, 'ipv4')
    : isIP(address) === 6 && outside6.check(address, 'ipv6') && !inside.check(address, 'ipv6');

/** Prüft die Adresse, mit der sich die Verbindung dann wirklich aufbaut. Eine zweite Auflösung gibt es nicht. */
const publicOnly: LookupFunction = (host, options, done) =>
  resolve(host, { ...options, all: true }, (err, found) => {
    const [first] = found ?? [];
    if (err || !first || !found.every(({ address }) => isPublic(address)))
      return done(err ?? new Error('Adresse ist nicht öffentlich'), '', 0);
    if (options.all) return done(null, found);
    done(null, first.address, first.family);
  });

interface Page {
  status: number;
  location?: string;
  type: string;
  body: Buffer;
}
function get(url: URL, signal: AbortSignal) {
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (isIP(host) && !isPublic(host)) throw new Error('Adresse ist nicht öffentlich');
  return new Promise<Page>((done, fail) => {
    const headers = { accept: 'text/html', 'user-agent': 'Mozilla/5.0 (compatible; LinkPreview/1.0)' };
    const send = url.protocol === 'https:' ? https : http;
    const call = send(url, { headers, signal, lookup: publicOnly }, (response) => {
      const chunks: Buffer[] = [];
      let size = 0;
      const finish = () =>
        done({
          status: response.statusCode ?? 0,
          location: response.headers.location,
          type: response.headers['content-type'] ?? '',
          body: Buffer.concat(chunks),
        });
      response.on('data', (chunk: Buffer) => {
        chunks.push(chunk);
        size += chunk.length;
        // Titel und Beschreibung stehen am Anfang der Seite.
        if (size < MAX_BYTES) return;
        finish();
        response.destroy();
      });
      response.on('end', finish);
      response.on('error', fail);
    });
    call.on('error', fail);
    call.end();
  });
}

/** Lädt eine Seite aus dem öffentlichen Netz als HTML; null, wenn es keine ist. */
export async function loadPage(address: string) {
  const signal = AbortSignal.timeout(TIMEOUT);
  let url = new URL(address);
  for (let step = 0; step <= REDIRECTS; step++) {
    if (!['http:', 'https:'].includes(url.protocol) || url.port || url.username) return null;
    const { status, location, type, body } = await get(url, signal);
    if (status >= 300 && status < 400 && location) {
      url = new URL(location, url);
      continue;
    }
    if (status !== 200 || !/^text\/html|^application\/xhtml/i.test(type)) return null;
    const charset = type.match(/charset="?([\w-]+)/i)?.[1] ?? 'utf-8';
    try {
      return new TextDecoder(charset).decode(body);
    } catch {
      return body.toString();
    }
  }
  return null;
}

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = (text: string) =>
  text.replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|([a-z]+));/gi, (all, dec, hex, name) => {
    if (name) return NAMED[name.toLowerCase()] ?? all;
    const code = dec ? Number(dec) : parseInt(hex, 16);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
  });
const clean = (text: string | undefined, max: number) => {
  const plain = decode(text ?? '')
    .replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ')
    .trim();
  return plain.length > max ? `${plain.slice(0, max - 1).trimEnd()}…` : plain || null;
};

/** Titel und Beschreibung aus dem Kopf einer Seite. Es bleibt reiner Text. */
export function readPreview(html: string) {
  const meta = new Map<string, string>();
  for (const [tag] of html.matchAll(/<meta\s[^>]{1,4000}>/gi)) {
    const part = (name: string) =>
      tag
        .match(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i'))
        ?.slice(1)
        .find((v) => v !== undefined);
    const name = (part('property') ?? part('name'))?.toLowerCase();
    const content = part('content');
    if (name && content && !meta.has(name)) meta.set(name, content);
  }
  const title = meta.get('og:title') ?? html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1];
  return {
    title: clean(title, TITLE_MAX),
    description: clean(meta.get('og:description') ?? meta.get('description'), TEXT_MAX),
  };
}

/** Ergänzt ein Thema um Titel und Beschreibung der verlinkten Seite (FO-3). Bilder bleiben beim Anbieter. */
export async function fetchLinkPreview(
  { db, load }: { db: Db; load: (url: string) => Promise<string | null> },
  data: unknown,
) {
  const { id } = rowJob.parse(data);
  const thread = await db.forum_threads.findFirst({ where: { id, type: 'link', deleted_at: null } });
  if (!thread?.link_url) return 'obsolete';
  const html = await load(thread.link_url);
  const { title, description } = html ? readPreview(html) : { title: null, description: null };
  if (!title) return 'nothing';
  await db.forum_threads.updateMany({
    where: { id, link_url: thread.link_url },
    data: { link_title: title, link_description: description },
  });
  return 'ready';
}
