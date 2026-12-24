import { ALERT_PROTOCOL } from '@aera/core/alerts';
import websocket from '@fastify/websocket';
import type { FastifyRequest } from 'fastify';
import fp from 'fastify-plugin';
import type { WebSocket } from 'ws';
import { Problem } from '../lib/problem';
import { isPage } from './protection';

declare module 'fastify' {
  interface FastifyInstance {
    /** Leitet alles, was in diesen Kanälen von Redis eintrifft, an eine offene Verbindung weiter. */
    relay(socket: WebSocket, channels: string[], onMessage: (message: string) => unknown): Promise<void>;
  }
}

/** Kürzer als die 60 Sekunden, nach denen nginx eine stille Verbindung trennt. */
const PING_MS = 30_000;
/** Danach verbindet sich der Browser neu. So endet auch eine abgemeldete Sitzung spätestens nach dieser Zeit. */
const MAX_AGE_MS = 60 * 60 * 1000;
const TRY_AGAIN = 1012;

/**
 * Browser schicken das Cookie auch bei WebSockets fremder Seiten mit und kennen dort kein CSRF-Token. Darum zählt die
 * Herkunft.
 */
export async function requireOwnOrigin(request: FastifyRequest) {
  if (request.headers.origin !== request.server.ctx.env.WEB_ORIGIN) {
    throw new Problem(403, 'origin_mismatch', 'Anfrage kommt von einer fremden Seite');
  }
}

/** Wie oben, dazu die Seiten der Creator unter name.<Domain>. Dort läuft der Chat (C-1). */
export async function requireOurOrigin(request: FastifyRequest) {
  if (!isPage(request.headers.origin, request.server.ctx.env.WEB_ORIGIN)) await requireOwnOrigin(request);
}

/** WebSocket. Mehrere Prozesse der API teilen sich die Meldungen über Redis. */
export const realtime = fp(async (app) => {
  await app.register(websocket, {
    options: {
      maxPayload: 1024,
      // Neben dem Namen kann ein Token stehen; in die Antwort gehört nur der Name.
      handleProtocols: (protocols: Set<string>) => (protocols.has(ALERT_PROTOCOL) ? ALERT_PROTOCOL : false),
    },
  });

  // Wer in Redis zuhört, kann über dieselbe Verbindung nichts anderes tun.
  const redis = app.ctx.redis.duplicate({ lazyConnect: true });
  redis.on('error', (err) => app.log.error({ err }, 'Redis ist nicht erreichbar'));
  const listeners = new Map<string, Set<(message: string) => unknown>>();
  redis.on('message', (channel: string, message: string) =>
    listeners.get(channel)?.forEach((listener) => listener(message)),
  );
  app.addHook('onClose', async () => redis.disconnect());

  app.decorate('relay', async (socket, channels, onMessage) => {
    let alive = true;
    socket.on('pong', () => (alive = true));
    const ping = setInterval(() => {
      if (!alive) return socket.terminate();
      alive = false;
      socket.ping();
    }, PING_MS);
    const end = setTimeout(() => socket.close(TRY_AGAIN), MAX_AGE_MS);
    socket.on('error', () => socket.terminate());
    socket.on('close', () => {
      clearInterval(ping);
      clearTimeout(end);
      for (const channel of channels) {
        const group = listeners.get(channel);
        group?.delete(onMessage);
        if (group?.size) continue;
        listeners.delete(channel);
        redis.unsubscribe(channel).catch(() => {});
      }
    });
    for (const channel of channels) {
      const group = listeners.get(channel) ?? new Set();
      listeners.set(channel, group.add(onMessage));
    }
    try {
      await redis.subscribe(...channels);
    } catch {
      socket.close(TRY_AGAIN);
    }
  });
});
