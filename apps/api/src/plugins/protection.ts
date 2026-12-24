import { domainUrl } from '@aera/core/domain';
import fp from 'fastify-plugin';
import { Problem } from '../lib/problem';
import { ipKey, rateLimit } from '../lib/rate-limit';

declare module 'fastify' {
  interface FastifyContextConfig {
    /** Strengere Grenze je IP und Minute für diese Route. */
    perMinute?: number;
    /** Nimmt Anfragen fremder Seiten an. Nur für die Rückkehr von Apple, die mit eigenem Zustand gesichert ist. */
    crossSite?: boolean;
    /** Auch von den Seiten der Creator aus, also von name.<Domain> oder ihrer eigenen Domain. */
    fromPages?: boolean;
  }
}

const isWrite = (method: string) => !['GET', 'HEAD', 'OPTIONS'].includes(method);

/** «https://mira.aera.example» gehört zu «https://aera.example». */
export function isPage(origin: string | undefined, web: string) {
  if (!origin || !URL.canParse(origin)) return false;
  const [page, main] = [new URL(origin), new URL(web)];
  return page.protocol === main.protocol && page.host.endsWith(`.${main.host}`);
}

export const protection = fp(async (app) => {
  const { db, redis, env } = app.ctx;
  /** Aktive eigene Domain eines Creators (S-2). */
  async function isOwnDomain(origin = '') {
    if (!URL.canParse(origin)) return false;
    const { hostname } = new URL(origin);
    return (
      domainUrl(env.WEB_ORIGIN, hostname) === origin &&
      (await db.custom_domains.count({ where: { hostname, status: 'active' } })) > 0
    );
  }
  app.addHook('onRequest', async (request) => {
    const ip = ipKey(request.ip);
    // Eine Ansicht im Studio liest über zehn Adressen. Lesen und Ändern zählen darum getrennt.
    if (isWrite(request.method)) await rateLimit(redis, `ip:${ip}`, 300, 60);
    else await rateLimit(redis, `ip-read:${ip}`, 1200, 60);
    const { perMinute, crossSite, fromPages } = request.routeOptions.config;
    if (perMinute) await rateLimit(redis, `route:${request.routeOptions.url}:${ip}`, perMinute, 60);

    const { origin } = request.headers;
    const known = async () =>
      origin === env.WEB_ORIGIN ||
      (fromPages &&
        (origin === env.LINK_ORIGIN || isPage(origin, env.WEB_ORIGIN) || (await isOwnDomain(origin))));
    if (isWrite(request.method) && !crossSite && origin && !(await known())) {
      throw new Problem(403, 'origin_mismatch', 'Anfrage kommt von einer fremden Seite');
    }
  });
});
