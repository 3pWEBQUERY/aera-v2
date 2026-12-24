import { callChannel, roomTimes, type CallEvent, type CallSignal } from '@aera/core/calls';
import type { bookings } from '@aera/db';
import type { FastifyRequest } from 'fastify';
import { z } from 'zod';
import { iceServers } from '../lib/calls';
import type { Side } from '../lib/inbox';
import { notFound, Problem } from '../lib/problem';
import { rateLimit } from '../lib/rate-limit';
import { requireOwnOrigin } from '../plugins/realtime';
import { actsFor, requireAuth } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const params = z.object({ callId: z.uuid() });
const session = z.uuid();
const signal = z
  .discriminatedUnion('kind', [
    z.strictObject({
      kind: z.literal('description'),
      session,
      data: z.strictObject({ type: z.enum(['offer', 'answer']), sdp: z.string().max(60_000) }),
    }),
    z.strictObject({
      kind: z.literal('candidate'),
      session,
      data: z.strictObject({
        candidate: z.string().max(2000),
        sdpMid: z.string().max(100).nullable(),
        sdpMLineIndex: z.number().int().min(0).max(100).nullable(),
      }),
    }),
    z.strictObject({ kind: z.enum(['here', 'restart']), session }),
  ])
  .transform(({ session, ...rest }) => ({ session, message: rest satisfies CallSignal }));

/**
 * Video-Raum (D-7). Bild und Ton gehen nicht durch die API: Sie reicht nur weiter, was beide Browser für ihre Verbindung
 * brauchen, und hält fest, wer da war.
 */
export async function callRoomRoutes(app: App) {
  const { db, env, redis } = app.ctx;
  const config = { access: 'user' } as const;

  /** Fan und Creator dürfen hinein, kurz vor dem Beginn bis kurz nach dem Ende. */
  async function enter(request: FastifyRequest, id: string): Promise<{ row: bookings; side: Side }> {
    const auth = requireAuth(request);
    const row = await db.bookings.findUnique({ where: { id } });
    const side =
      row?.user_id === auth.userId ? 'fan' : row && actsFor(auth, row.creator_id, []) ? 'creator' : null;
    if (!row || !side || row.status === 'awaiting_payment') throw notFound();
    const { opens, closes } = roomTimes(row);
    const now = new Date();
    if (!['booked', 'completed'].includes(row.status) || now < opens || now > closes)
      throw new Problem(409, 'room_closed', 'Der Raum ist gerade nicht offen');
    return { row, side };
  }
  const publish = (id: string, event: CallEvent) => redis.publish(callChannel(id), JSON.stringify(event));

  app.get('/bookings/:callId/room', { config, schema: { params } }, async (request) => {
    const { callId } = request.params;
    const { side } = await enter(request, callId);
    return { side, ice_servers: iceServers(env, callId) };
  });

  app.post(
    '/bookings/:callId/signals',
    { config, schema: { params, body: signal } },
    async (request, reply) => {
      const { callId } = request.params;
      const { side } = await enter(request, callId);
      await rateLimit(redis, `call-signal:${callId}:${side}`, 600, 60);
      const { session, message } = request.body;
      await publish(callId, { from: side, session, ...message });
      return reply.code(204).send();
    },
  );

  app.get(
    '/bookings/:callId/live',
    {
      config,
      schema: { params, querystring: z.object({ session }) },
      preValidation: requireOwnOrigin,
      // Wer nicht hineindarf, bekommt eine Antwort statt einer Verbindung.
      preHandler: async (request) => {
        await enter(request, (request.params as z.infer<typeof params>).callId);
      },
      websocket: true,
    },
    (socket, request) => {
      const { callId } = request.params;
      const { session } = request.query;
      void (async () => {
        const { side } = await enter(request, callId);
        await app.relay(socket, [callChannel(callId)], (message) => {
          if ((JSON.parse(message) as CallEvent).session !== session) socket.send(message);
        });
        if (socket.readyState !== socket.OPEN) return;
        const column = side === 'creator' ? 'creator_joined_at' : 'fan_joined_at';
        await db.bookings.updateMany({
          where: { id: callId, [column]: null },
          data: { [column]: new Date() },
        });
        socket.on(
          'close',
          () => void publish(callId, { from: side, session, kind: 'leave' }).catch(() => {}),
        );
        await publish(callId, { from: side, session, kind: 'join' });
      })().catch((err) => {
        if (!(err instanceof Problem)) request.log.error({ err, call: callId }, 'Video-Raum');
        socket.close(1008);
      });
    },
  );
}
