import { roomTimes } from '@aera/core/calls';
import { groupChannel, HOST, type GroupEvent } from '@aera/core/group-sessions';
import type { group_seats } from '@aera/db';
import type { FastifyRequest } from 'fastify';
import { z } from 'zod';
import { callSignal, iceServers } from '../lib/calls';
import { notFound, Problem } from '../lib/problem';
import { rateLimit } from '../lib/rate-limit';
import { requireOwnOrigin } from '../plugins/realtime';
import { actsFor, requireAuth } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const params = z.object({ sessionId: z.uuid() });
const guest = z.strictObject({ seat_id: z.uuid() });
/** Schliesst die Verbindung endgültig, der Browser versucht es nicht nochmals. */
const ROOM_CLOSED = 1008;

/**
 * Video-Raum einer Gruppen-Session (D-8). Wie bei Calls verbinden sich die Browser untereinander, hier jeder mit jedem.
 * Die API reicht ihre Meldungen weiter, entscheidet, wer hineindarf, und hält fest, wer da war.
 */
export async function groupRoomRoutes(app: App) {
  const { db, env, redis } = app.ctx;
  const config = { access: 'user' } as const;

  /** Creator und alle mit Platz, kurz vor dem Beginn bis kurz nach dem Ende. */
  async function enter(request: FastifyRequest, id: string) {
    const auth = requireAuth(request);
    const row = await db.group_sessions.findUnique({ where: { id }, include: { creators: true } });
    if (!row) throw notFound();
    const host = actsFor(auth, row.creator_id, []);
    const seat = host
      ? null
      : await db.group_seats.findFirst({
          where: { session_id: id, user_id: auth.userId, status: { in: ['booked', 'completed'] } },
          include: { users: true },
        });
    if (!host && !seat) throw notFound();
    const { opens, closes } = roomTimes(row);
    const now = new Date();
    if (!['published', 'completed'].includes(row.status) || now < opens || now > closes)
      throw new Problem(409, 'room_closed', 'Der Raum ist gerade nicht offen');
    if (seat?.removed_at) throw new Problem(403, 'room_removed', 'Du wurdest aus diesem Raum entfernt');
    const name = seat ? (seat.users.display_name ?? 'Fan') : row.creators.name;
    return { seat, me: seat?.id ?? HOST, name };
  }
  const publish = (id: string, event: GroupEvent) => redis.publish(groupChannel(id), JSON.stringify(event));

  app.get('/group-sessions/:sessionId/room', { config, schema: { params } }, async (request) => {
    const { sessionId } = request.params;
    const { me } = await enter(request, sessionId);
    return { me, ice_servers: iceServers(env, `${sessionId}-${me}`) };
  });

  app.post(
    '/group-sessions/:sessionId/signals',
    {
      config,
      schema: { params, body: z.strictObject({ to: z.string().max(36), signal: callSignal }) },
    },
    async (request, reply) => {
      const { sessionId } = request.params;
      const { me, name } = await enter(request, sessionId);
      await rateLimit(redis, `group-signal:${sessionId}:${me}`, 1200, 60);
      const { to, signal } = request.body;
      await publish(sessionId, { from: me, name, session: signal.session, to, ...signal.message });
      return reply.code(204).send();
    },
  );

  app.get(
    '/group-sessions/:sessionId/live',
    {
      config,
      schema: { params, querystring: z.object({ session: z.uuid() }) },
      preValidation: requireOwnOrigin,
      // Wer nicht hineindarf, bekommt eine Antwort statt einer Verbindung.
      preHandler: async (request) => {
        await enter(request, (request.params as z.infer<typeof params>).sessionId);
      },
      websocket: true,
    },
    (socket, request) => {
      const { sessionId: id } = request.params;
      const { session } = request.query;
      void (async () => {
        const { me, name, seat } = await enter(request, id);
        const from = { from: me, name, session, to: null };
        await app.relay(socket, [groupChannel(id)], (message) => {
          const event = JSON.parse(message) as GroupEvent;
          if (event.session === session || (event.to && event.to !== me)) return;
          socket.send(message);
          if (event.kind === 'removed' && event.person === me) socket.close(ROOM_CLOSED);
        });
        if (socket.readyState !== socket.OPEN) return;
        const joined = new Date();
        if (seat)
          await db.group_seats.updateMany({
            where: { id: seat.id, joined_at: null },
            data: { joined_at: joined },
          });
        else
          await db.group_sessions.updateMany({
            where: { id, creator_joined_at: null },
            data: { creator_joined_at: joined },
          });
        socket.on('close', () => void publish(id, { ...from, kind: 'leave' }).catch(() => {}));
        await publish(id, { ...from, kind: 'join' });
      })().catch((err) => {
        if (!(err instanceof Problem)) request.log.error({ err, session: id }, 'Video-Raum');
        socket.close(ROOM_CLOSED);
      });
    },
  );

  /** Nur der Creator, und nur für Plätze dieser Session. */
  async function requireGuest(request: FastifyRequest, id: string, seat_id: string): Promise<group_seats> {
    if ((await enter(request, id)).seat) throw notFound();
    const seat = await db.group_seats.findFirst({ where: { id: seat_id, session_id: id } });
    if (!seat) throw notFound();
    return seat;
  }
  /** Eine Bitte: Das Mikrofon schaltet der Browser der Person aus. Wer sich nicht daran hält, lässt sich entfernen. */
  app.post(
    '/group-sessions/:sessionId/room/mute',
    { config, schema: { params, body: guest } },
    async (request, reply) => {
      const { sessionId: id } = request.params;
      const { id: to } = await requireGuest(request, id, request.body.seat_id);
      await publish(id, { from: HOST, name: '', session: '', to, kind: 'mute' });
      return reply.code(204).send();
    },
  );
  /** Wer entfernt ist, kommt nicht mehr hinein. Über eine Erstattung entscheidet der Creator bei den Einnahmen. */
  app.post(
    '/group-sessions/:sessionId/room/remove',
    { config, schema: { params, body: guest } },
    async (request, reply) => {
      const { sessionId: id } = request.params;
      const seat = await requireGuest(request, id, request.body.seat_id);
      await db.group_seats.updateMany({
        where: { id: seat.id, removed_at: null },
        data: { removed_at: new Date() },
      });
      // Alle trennen sich von der Person, auch wenn ihr eigener Browser das nicht tut.
      await publish(id, { from: HOST, name: '', session: '', to: null, kind: 'removed', person: seat.id });
      return reply.code(204).send();
    },
  );
}
