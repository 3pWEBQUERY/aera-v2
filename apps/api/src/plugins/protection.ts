import fp from 'fastify-plugin';
import { Problem } from '../lib/problem';
import { ipKey, rateLimit } from '../lib/rate-limit';

declare module 'fastify' {
  interface FastifyContextConfig {
    /** Strengere Grenze je IP und Minute für diese Route. */
    perMinute?: number;
    /** Nimmt Anfragen fremder Seiten an. Nur für die Rückkehr von Apple, die mit eigenem Zustand gesichert ist. */
    crossSite?: boolean;
  }
}

const isWrite = (method: string) => !['GET', 'HEAD', 'OPTIONS'].includes(method);

export const protection = fp(async (app) => {
  const { redis, env } = app.ctx;
  app.addHook('onRequest', async (request) => {
    const ip = ipKey(request.ip);
    // Eine Ansicht im Studio liest über zehn Adressen. Lesen und Ändern zählen darum getrennt.
    if (isWrite(request.method)) await rateLimit(redis, `ip:${ip}`, 300, 60);
    else await rateLimit(redis, `ip-read:${ip}`, 1200, 60);
    const { perMinute, crossSite } = request.routeOptions.config;
    if (perMinute) await rateLimit(redis, `route:${request.routeOptions.url}:${ip}`, perMinute, 60);

    const { origin } = request.headers;
    if (isWrite(request.method) && !crossSite && origin && origin !== env.WEB_ORIGIN) {
      throw new Problem(403, 'origin_mismatch', 'Anfrage kommt von einer fremden Seite');
    }
  });
});
