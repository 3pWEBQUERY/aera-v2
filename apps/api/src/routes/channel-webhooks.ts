import { CHAT_PAUSE_SECONDS, isCommand, REPORTING_PLATFORMS } from '@aera/core/channels';
import { findChannel } from '@aera/db/channels';
import type { FastifyInstance } from 'fastify';
import { ZodError } from 'zod';
import { notFound, Problem } from '../lib/problem';

/** Meldungen von Twitch und Kick (SA-2 bis SA-5): Signatur prüfen, einmal speichern, der Worker verarbeitet sie. */
export async function channelWebhooks(app: FastifyInstance) {
  const { db, redis, channels } = app.ctx;
  // Die Signatur gilt für die unveränderten Bytes, darum hier kein JSON-Parser.
  app.addContentTypeParser('application/json', { parseAs: 'buffer' }, (_request, body, done) =>
    done(null, body),
  );

  for (const platform of REPORTING_PLATFORMS) {
    app.post(`/webhooks/${platform}`, async (request, reply) => {
      const client = channels[platform];
      if (!client) throw notFound();
      const received = await client.receive(request.headers, request.body as Buffer).catch((err) => {
        // Echt, aber anders aufgebaut als erwartet. Eine Wiederholung hülfe nichts.
        if (!(err instanceof ZodError)) throw err;
        request.log.warn({ err, platform }, 'Meldung nicht verstanden');
        return { event: null };
      });
      if (!received) throw new Problem(403, 'signature_invalid', 'Signatur ist ungültig');
      // Twitch prüft so, ob die Adresse uns gehört.
      if ('challenge' in received) return reply.type('text/plain').send(received.challenge);
      const { event } = received;
      const account = event && (await findChannel(db, platform, event.external_id));
      if (!account) return reply.code(204).send();

      if (event.chat) {
        // Vom Chat bleibt nur der Befehl; alles andere vergessen wir hier.
        if (!account.chat_enabled || !isCommand(event.chat.text, account.chat_command))
          return reply.code(204).send();
        const pause = await redis.set(`channel-chat:${account.id}`, event.id, 'EX', CHAT_PAUSE_SECONDS, 'NX');
        if (!pause) return reply.code(204).send();
      }
      // Beide schicken eine Meldung mehrmals, wenn die Antwort ausbleibt.
      const [row] = await db.integration_events.createManyAndReturn({
        data: {
          platform,
          event_id: event.id,
          account_id: account.id,
          type: event.type,
          payload: event.notice,
        },
        skipDuplicates: true,
        select: { id: true },
      });
      if (row) await app.ctx.processNotice(row);
      return reply.code(204).send();
    });
  }
}
