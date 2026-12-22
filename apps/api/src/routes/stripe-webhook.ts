import type { Prisma } from '@aera/db';
import type { FastifyInstance } from 'fastify';
import Stripe from 'stripe';
import { notFound, Problem } from '../lib/problem';

/** Prüft die Signatur, speichert das Ereignis und überlässt den Rest dem Worker. */
export async function stripeWebhook(app: FastifyInstance) {
  const { db, env, processEvent } = app.ctx;
  // Die Signatur gilt für die unveränderten Bytes, darum hier kein JSON-Parser.
  app.addContentTypeParser('application/json', { parseAs: 'buffer' }, (_request, body, done) =>
    done(null, body),
  );

  app.post('/webhooks/stripe', async (request, reply) => {
    if (!env.STRIPE_WEBHOOK_SECRET) throw notFound();
    let event: Stripe.Event;
    try {
      event = Stripe.webhooks.constructEvent(
        request.body as Buffer,
        String(request.headers['stripe-signature'] ?? ''),
        env.STRIPE_WEBHOOK_SECRET,
      );
    } catch {
      throw new Problem(401, 'signature_invalid', 'Signatur ist ungültig');
    }
    const row = await db.webhook_events.upsert({
      where: { provider_event_id: { provider: 'stripe', event_id: event.id } },
      create: {
        provider: 'stripe',
        event_id: event.id,
        type: event.type,
        payload: event as unknown as Prisma.InputJsonObject,
      },
      update: {},
    });
    if (row.status !== 'processed') await processEvent({ id: row.id });
    return reply.code(200).send();
  });
}
