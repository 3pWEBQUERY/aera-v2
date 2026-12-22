import { rowJob } from '@aera/core/queues';
import type { Db, DbLike } from '@aera/db';
import { z } from 'zod';

const verifiedSession = z.object({
  data: z.object({
    object: z.object({ id: z.string(), metadata: z.object({ guardian_consent_id: z.uuid() }) }),
  }),
});

/** Der Ausweis ist geprüft: Damit gilt die Einwilligung, der die Vertretung zuvor zugestimmt hat (ON-9). */
async function confirmGuardian(db: DbLike, payload: unknown) {
  const { id, metadata } = verifiedSession.parse(payload).data.object;
  const { count } = await db.guardian_consents.updateMany({
    where: {
      id: metadata.guardian_consent_id,
      identity_reference: id,
      status: 'requested',
      decided_at: { not: null },
    },
    data: { status: 'granted', identity_verified_at: new Date() },
  });
  if (count) {
    await db.login_tokens.updateMany({
      where: { guardian_consent_id: metadata.guardian_consent_id },
      data: { used_at: new Date() },
    });
  }
}

const handlers: Record<string, (db: DbLike, payload: unknown) => Promise<void>> = {
  'identity.verification_session.verified': confirmGuardian,
};

/** Verarbeitet ein gespeichertes Ereignis genau einmal. */
export async function processStripeEvent({ db }: { db: Db }, data: unknown) {
  const { id } = rowJob.parse(data);
  try {
    await db.$transaction(async (tx) => {
      const [event] = await tx.$queryRaw<{ type: string; payload: unknown; status: string }[]>`
        select type, payload, status from webhook_events where id = ${id}::uuid for update`;
      if (!event || event.status === 'processed') return;
      await handlers[event.type]?.(tx, event.payload);
      await tx.webhook_events.update({
        where: { id },
        data: { status: 'processed', processed_at: new Date(), attempts: { increment: 1 }, last_error: null },
      });
    });
  } catch (err) {
    await db.webhook_events.update({
      where: { id },
      data: { status: 'failed', attempts: { increment: 1 }, last_error: String(err).slice(0, 500) },
    });
    throw err;
  }
}
