import { createHmac } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { safeEqual } from '../lib/secrets';
import { notFound, Problem } from '../lib/problem';

/** So alt darf eine Meldung höchstens sein, damit sich eine abgefangene nicht später nochmals schicken lässt. */
const TOLERANCE = 5 * 60;

const STATUS = {
  'email.delivered': 'delivered',
  'email.bounced': 'bounced',
  'email.complained': 'complained',
} as const;
/** Was danach noch kommen darf: Eine Beschwerde folgt auf die Zustellung, nie umgekehrt. */
const BEFORE = {
  delivered: ['queued', 'sent'],
  bounced: ['queued', 'sent', 'delivered'],
  complained: ['queued', 'sent', 'delivered', 'bounced'],
};
const event = z.object({
  type: z.string(),
  data: z
    .object({
      email_id: z.string().optional(),
      message_id: z.string().optional(),
      to: z.array(z.string()).default([]),
      bounce: z.object({ type: z.string() }).optional(),
    })
    .optional(),
});

/** Signatur nach dem Verfahren von Svix, das Resend nutzt: HMAC über Kennung, Zeit und Rohtext. */
function isSigned(secret: string, headers: Record<string, unknown>, body: Buffer) {
  const [id, time, given] = ['svix-id', 'svix-timestamp', 'svix-signature'].map((name) =>
    String(headers[name] ?? ''),
  ) as [string, string, string];
  if (!id || !(Math.abs(Date.now() / 1000 - Number(time)) < TOLERANCE)) return false;
  const key = Buffer.from(secret.replace(/^whsec_/, ''), 'base64');
  const expected = createHmac('sha256', key).update(`${id}.${time}.`).update(body).digest('base64');
  // Beim Wechsel des Geheimnisses stehen mehrere Signaturen da.
  return given.split(' ').some((part) => part.startsWith('v1,') && safeEqual(part.slice(3), expected));
}

/** Rückmeldungen von Resend: zugestellt, zurückgewiesen, als Spam gemeldet (I-8). */
export async function emailWebhook(app: FastifyInstance) {
  const { db, env } = app.ctx;
  // Die Signatur gilt für die unveränderten Bytes, darum hier kein JSON-Parser.
  app.addContentTypeParser('application/json', { parseAs: 'buffer' }, (_request, body, done) =>
    done(null, body),
  );

  app.post('/webhooks/email', async (request, reply) => {
    if (!env.RESEND_WEBHOOK_SECRET) throw notFound();
    const body = request.body as Buffer;
    if (!isSigned(env.RESEND_WEBHOOK_SECRET, request.headers, body)) {
      throw new Problem(401, 'signature_invalid', 'Signatur ist ungültig');
    }
    const parsed = event.safeParse(JSON.parse(body.toString()));
    const status = parsed.success && STATUS[parsed.data.type as keyof typeof STATUS];
    if (!parsed.success || !status) return reply.code(200).send();
    const { type, data: { email_id, message_id, to = [], bounce } = {} } = parsed.data;
    const ids = [email_id, message_id].filter((id) => id !== undefined);

    await db.$transaction(async (tx) => {
      // Resend schickt eine Meldung mehrmals, wenn die Antwort ausbleibt. Adressen stehen hier mit Absicht nicht.
      const { count } = await tx.webhook_events.createMany({
        data: {
          provider: 'email',
          event_id: String(request.headers['svix-id']),
          type,
          payload: { email_id: email_id ?? null },
          status: 'processed',
          processed_at: new Date(),
        },
        skipDuplicates: true,
      });
      if (!count) return;
      const sent =
        (await tx.email_messages.findFirst({ where: { provider_message_id: { in: ids } } })) ??
        // Nur für lokale SMTP-Kennungen oder ein noch ausstehendes Ergebnis.
        // Niemals einen alten Rückläufer der nächsten Anmeldung mit eigener Resend-ID zuordnen.
        (await tx.email_messages.findFirst({
          where: {
            to_email: { in: to },
            OR: [{ provider_message_id: null }, { provider_message_id: { startsWith: '<' } }],
          },
          orderBy: { created_at: 'desc' },
        }));
      if (sent) {
        await tx.email_messages.updateMany({
          where: { id: sent.id, status: { in: BEFORE[status] } },
          data: { status },
        });
      }
      // Ein volles Postfach ist kein Grund, jemandem nie mehr zu schreiben.
      const reason =
        status === 'complained' ? 'complaint' : bounce?.type === 'Permanent' ? 'bounce' : undefined;
      if (status === 'delivered' || !reason) return;
      await tx.email_suppressions.createMany({
        data: (to.length ? to : sent ? [sent.to_email] : []).map((email) => ({ email, reason })),
        skipDuplicates: true,
      });
    });
    return reply.code(200).send();
  });
}
