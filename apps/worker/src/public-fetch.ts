import { lookup } from 'node:dns';
import { request } from 'node:https';
import { BlockList, isIP, type LookupFunction } from 'node:net';

/** Netze, die nicht ins Internet führen: der Server selbst, sein eigenes Netz und reservierte Bereiche. */
const inner = new BlockList();
for (const [net, bits] of [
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
  inner.addSubnet(net, bits, 'ipv4');
/** Bei IPv6 ist nur dieser Bereich öffentlich vergeben. */
const outer = new BlockList();
outer.addSubnet('2000::', 3, 'ipv6');
// Darin liegen Übergänge, die eine IPv4-Adresse enthalten, und Beispiele.
const special = new BlockList();
special.addSubnet('2001::', 23, 'ipv6');
special.addSubnet('2001:db8::', 32, 'ipv6');
special.addSubnet('2002::', 16, 'ipv6');

export const isPublicAddress = (address: string) =>
  isIP(address) === 4
    ? !inner.check(address, 'ipv4')
    : isIP(address) === 6 && outer.check(address, 'ipv6') && !special.check(address, 'ipv6');

/** Prüft die Adresse, zu der die Verbindung wirklich geht. Vorher zu prüfen, liesse sich mit wechselnder DNS umgehen. */
const publicLookup: LookupFunction = (hostname, options, done) =>
  lookup(hostname, { ...options, all: true }, (err, found) => {
    if (err) return done(err, '', 4);
    const address = found.find((entry) => isPublicAddress(entry.address));
    if (!address) return done(new Error('Adresse liegt nicht im öffentlichen Netz'), '', 4);
    if (options.all) done(null, [address]);
    else done(null, address.address, address.family);
  });

const TIMEOUT = 15_000;
const REDIRECTS = 3;

/** Lädt eine Adresse, die ein Creator eingegeben hat, als Text. Nur https und nur im öffentlichen Netz. */
export async function fetchPublic(address: string, maxBytes: number, redirects = REDIRECTS): Promise<string> {
  const url = new URL(address);
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (url.protocol !== 'https:' || (url.port && url.port !== '443') || (isIP(host) && !isPublicAddress(host)))
    throw new Error('Diese Adresse ist nicht erlaubt');
  const next = await new Promise<{ text: string } | { location: string }>((resolve, reject) => {
    const req = request(
      url,
      {
        lookup: publicLookup,
        signal: AbortSignal.timeout(TIMEOUT),
        headers: { accept: 'text/calendar, */*' },
      },
      (response) => {
        const { statusCode = 0, headers } = response;
        if (statusCode >= 300 && statusCode < 400 && headers.location) {
          response.destroy();
          return resolve({ location: new URL(headers.location, url).href });
        }
        if (statusCode !== 200) {
          response.destroy();
          return reject(new Error(`Antwort ${statusCode}`));
        }
        const parts: Buffer[] = [];
        let size = 0;
        response.on('data', (part: Buffer) => {
          size += part.length;
          if (size > maxBytes) response.destroy(new Error('Die Antwort ist zu gross'));
          else parts.push(part);
        });
        response.on('end', () => resolve({ text: Buffer.concat(parts).toString('utf8') }));
        response.on('error', reject);
      },
    );
    req.on('error', reject);
    req.end();
  });
  if ('text' in next) return next.text;
  if (!redirects) throw new Error('Zu viele Umleitungen');
  return fetchPublic(next.location, maxBytes, redirects - 1);
}
