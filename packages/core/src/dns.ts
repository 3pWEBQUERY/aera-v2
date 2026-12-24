import { Resolver, promises as system } from 'node:dns';
import { promisify } from 'node:util';
import { connect } from 'node:tls';
import { VERIFY_LABEL, VERIFY_LABEL_BEFORE, type DomainProblem } from './domain';

/** Prüfungen von aussen, die eine eigene Domain braucht. Tests setzen hier eigene Antworten ein. */
export interface DomainProbe {
  /** Unsere Adressen, wie sie in einen A-Eintrag gehören. */
  addresses(): Promise<string[]>;
  /** null, wenn alles stimmt; «unknown», wenn das DNS nicht antwortet. */
  dns(host: string, token: string): Promise<DomainProblem | 'unknown' | null>;
  /** Liefert unser Server für diese Domain ein gültiges Zertifikat? */
  certificate(host: string): Promise<boolean>;
}

const TIMEOUT = 4000;
/** Das DNS hat geantwortet, aber es gibt nichts. */
const EMPTY = new Set(['ENODATA', 'ENOTFOUND']);
type Lookup = <T>(ask: () => Promise<T[]>) => Promise<T[]>;
const orEmpty: Lookup = async (ask) => {
  try {
    return await ask();
  } catch (err) {
    if (EMPTY.has((err as NodeJS.ErrnoException).code ?? '')) return [];
    throw err;
  }
};
const parents = (host: string) => {
  const labels = host.split('.');
  return labels.slice(0, -1).map((_, i) => labels.slice(i).join('.'));
};

function client(servers?: string[]) {
  const resolver = new Resolver({ timeout: TIMEOUT, tries: 2 });
  if (servers) resolver.setServers(servers);
  const ask =
    <T>(method: (name: string, done: (err: Error | null, list: T[]) => void) => void) =>
    (name: string) =>
      orEmpty(() => promisify(method.bind(resolver) as typeof method)(name) as Promise<T[]>);
  return {
    a: ask<string>(resolver.resolve4),
    aaaa: ask<string>(resolver.resolve6),
    cname: ask<string>(resolver.resolveCname),
    ns: ask<string>(resolver.resolveNs),
    txt: ask<string[]>(resolver.resolveTxt),
  };
}

/**
 * Fragt die Nameserver der Domain selbst. Andere Server merken sich auch, dass es einen Eintrag noch nicht gab, oft
 * eine Stunde lang; dann wäre eine neue Domain nicht nach wenigen Minuten bereit.
 */
async function authority(host: string) {
  const cached = client();
  for (const zone of parents(host)) {
    const names = await cached.ns(zone);
    if (!names.length) continue;
    const servers = (await Promise.all(names.slice(0, 3).map((name) => cached.a(name)))).flat();
    if (servers.length) return client(servers);
  }
  return cached;
}

export function createDomainProbe(webOrigin: string): DomainProbe {
  const main = new URL(webOrigin).hostname;
  const ours = async (family: 4 | 6) =>
    (await system.lookup(main, { all: true }).catch(() => []))
      .filter((entry) => entry.family === family)
      .map((entry) => entry.address);

  async function check(host: string, token: string): Promise<DomainProblem | null> {
    const [dns, cached] = [await authority(host), client()];
    const [aliases, direct, six, texts, textsBefore, ips, sixes] = await Promise.all([
      dns.cname(host),
      dns.a(host),
      dns.aaaa(host),
      dns.txt(`${VERIFY_LABEL}.${host}`),
      dns.txt(`${VERIFY_LABEL_BEFORE}.${host}`),
      ours(4),
      ours(6),
    ]);
    if (!ips.length) throw new Error(`Für ${main} gibt es keine Adresse`);
    const alias = aliases[0]?.toLowerCase();
    if (alias !== main && !alias?.endsWith(`.${main}`)) {
      // Ein CNAME auf einen fremden Namen kann trotzdem bei uns enden.
      const [found, foundSix] = alias
        ? await Promise.all([cached.a(alias), cached.aaaa(alias)])
        : [direct, six];
      if (!found.length && !foundSix.length) return 'no_record';
      if (!found.length || found.some((ip) => !ips.includes(ip))) return 'wrong_target';
      // Let's Encrypt prüft zuerst über IPv6. Ein alter Eintrag dort verhindert das Zertifikat.
      if (foundSix.some((ip) => !sixes.includes(ip))) return 'ipv6';
    }
    if (![...texts, ...textsBefore].some((parts) => parts.join('').trim() === token)) return 'no_txt';
    for (const zone of parents(host)) {
      const rules = await orEmpty(() => system.resolveCaa(zone));
      if (!rules.length) continue;
      const issuers = rules.flatMap((rule) => (rule.issue === undefined ? [] : [rule.issue]));
      if (issuers.length && !issuers.some((issuer) => issuer.split(';')[0]!.trim() === 'letsencrypt.org'))
        return 'caa';
      break;
    }
    return null;
  }

  return {
    addresses: () => ours(4),
    dns: (host, token) => check(host, token).catch(() => 'unknown' as const),
    // Verbindet sich immer mit dem eigenen Server, nie mit einer Adresse, die ein fremder Eintrag vorgibt.
    certificate: (host) =>
      new Promise((resolve) => {
        const done = (valid: boolean) => {
          resolve(valid);
          socket.destroy();
        };
        const socket = connect({ host: main, port: 443, servername: host, timeout: TIMEOUT });
        socket.once('secureConnect', () => done(socket.authorized));
        socket.once('timeout', () => done(false));
        socket.once('error', () => done(false));
      }),
  };
}
