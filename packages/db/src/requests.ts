import { REMIND_HOURS, REQUEST_DECISION_DAYS } from '@aera/core/requests';
import type { Db, DbLike, Prisma } from './index';
import type { SponsorBooking } from '@aera/core/market';
import { attachSponsorBooking } from './sponsor-booking';
export { bookingTarget } from './sponsor-booking';
import { RefundError, requestRefund, type RefundReason } from './refunds';

/*
 * Wunsch-Anfragen (D-6). Die Anfrage entsteht mit der Bestellung und gilt, sobald das Geld da ist. Mit der Lieferung,
 * einer Nachricht im Gespräch, wird die Überweisung an den Creator frei. Lehnt er ab, verstreicht eine Frist oder zieht
 * der Fan zurück, geht der Betrag an den Fan.
 */

const DAY = 24 * 3600 * 1000;

export interface RequestDraft {
  typeId: string;
  /** Art, Titel und Lieferfrist von heute; spätere Änderungen am Angebot gelten nicht mehr. */
  type: string;
  title: string;
  deliveryDays: number;
  answers: Prisma.InputJsonArray;
  partnership?: SponsorBooking;
}

/** Hält die Anfrage zu einer neuen Bestellung fest. */
export async function draftRequest(
  tx: DbLike,
  { id: order_id, creator_id, user_id }: { id: string; creator_id: string; user_id: string },
  { typeId, type, title, deliveryDays, answers, partnership }: RequestDraft,
) {
  const conversation = await tx.conversations.upsert({
    where: { creator_id_user_id: { creator_id, user_id } },
    create: { creator_id, user_id },
    update: {},
  });
  const request = await tx.requests.create({
    data: {
      creator_id,
      user_id,
      order_id,
      conversation_id: conversation.id,
      request_type_id: typeId,
      kind: type,
      title,
      delivery_days: deliveryDays,
      answers,
    },
  });
  if (partnership)
    await tx.$executeRaw`insert into sponsor_bookings(request_id,proposal_id,period)
      values (${request.id}::uuid,${partnership.proposal}::uuid,${partnership.period})`;
}

/** Die Zahlung ist da: Beide Fristen beginnen. */
export async function openRequest(tx: DbLike, orderId: string, paidAt: Date) {
  const { id, delivery_days } = await tx.requests.findUniqueOrThrow({ where: { order_id: orderId } });
  const after = (days: number) => new Date(paidAt.getTime() + days * DAY);
  await tx.requests.update({
    where: { id },
    data: {
      status: 'open',
      due_at: after(delivery_days),
      decide_by: after(Math.min(delivery_days, REQUEST_DECISION_DAYS)),
    },
  });
  await attachSponsorBooking(tx, id);
}

/** Lieferung und Erstattung sperren dieselbe Zahlung. So entscheidet genau eine Seite über das Geld. */
async function lockPayment(tx: DbLike, id: string) {
  const [payment] = await tx.$queryRaw<{ id: string }[]>`
    select p.id from requests r join payments p on p.order_id = r.order_id where r.id = ${id}::uuid for update of p`;
  return payment?.id;
}

/** Beendet eine Anfrage ohne Lieferung und erstattet sie. Ergibt false, wenn sie nicht mehr in diesem Stand ist. */
export async function closeRequest(
  tx: DbLike,
  id: string,
  close: {
    from: string[];
    status: 'declined' | 'canceled' | 'expired';
    note?: string | null;
    initiatedBy?: string;
  },
) {
  const paymentId = await lockPayment(tx, id);
  const { count } = await tx.requests.updateMany({
    where: { id, status: { in: close.from } },
    data: { status: close.status, note: close.note, closed_at: new Date() },
  });
  if (!count) return false;
  if (!paymentId) throw new Error('Zur Anfrage fehlt die Zahlung');
  try {
    await requestRefund(tx, {
      paymentId,
      reason: `request_${close.status}` satisfies RefundReason,
      initiatedBy: close.initiatedBy,
    });
  } catch (err) {
    // Der Creator hat schon alles erstattet, nur Stripe hat es noch nicht bestätigt.
    if (!(err instanceof RefundError)) throw err;
  }
  return true;
}

/** Verknüpft die Nachricht mit der Anfrage. Wartet sie noch auf ein Video, schliesst `finishDelivery` später ab. */
export async function startDelivery(tx: DbLike, id: string, messageId: string) {
  await lockPayment(tx, id);
  const { count } = await tx.requests.updateMany({
    where: { id, status: { in: ['open', 'accepted'] } },
    data: { status: 'delivering', delivered_message_id: messageId },
  });
  return count > 0;
}

/** Die Nachricht ist zugestellt: Ist sie eine Lieferung, gehört das Geld jetzt dem Creator. */
export async function finishDelivery(tx: DbLike, messageId: string) {
  const request = await tx.requests.findUnique({ where: { delivered_message_id: messageId } });
  if (!request) return;
  const payment_id = await lockPayment(tx, request.id);
  const { count } = await tx.requests.updateMany({
    where: { id: request.id, status: 'delivering' },
    data: { status: 'delivered', closed_at: new Date() },
  });
  if (!count) return;
  await tx.transfers.updateMany({
    where: { payment_id, status: 'awaiting_delivery' },
    data: { status: 'scheduled' },
  });
}

/** Die wartende Lieferung wurde verworfen, die Anfrage ist wieder offen. */
export const undoDelivery = (tx: DbLike, messageId: string) =>
  tx.requests.updateMany({
    where: { delivered_message_id: messageId, status: 'delivering' },
    data: { status: 'accepted', delivered_message_id: null },
  });

/** Erstattet Anfragen, deren Frist ohne Zusage oder Lieferung abgelaufen ist. Ergibt ihre Kennungen. */
export async function expireRequests(db: Db, report: (err: unknown, id: string) => void) {
  const due = await db.$queryRaw<{ id: string }[]>`
    select r.id from requests r
    join payments p on p.order_id = r.order_id
    where ((r.status = 'open' and r.decide_by < now())
        or (r.status = 'accepted' and r.due_at < now())
        -- Geliefert, nur wird das Video noch umgewandelt. Scheitert das, gilt die Frist wieder.
        or (r.status = 'delivering' and r.due_at < now() and exists (
          select from message_attachments t join media_assets f on f.id = t.media_id
          where t.message_id = r.delivered_message_id and f.status in ('failed', 'blocked'))))
      -- Bei einem Streitfall entscheidet die Bank.
      and p.status in ('succeeded', 'partially_refunded')
    order by r.due_at
    limit 50`;
  const done: string[] = [];
  for (const { id } of due) {
    try {
      const closed = await db.$transaction((tx) =>
        closeRequest(tx, id, { from: ['open', 'accepted', 'delivering'], status: 'expired' }),
      );
      if (closed) done.push(id);
    } catch (err) {
      report(err, id);
    }
  }
  return done;
}

/** Anfragen, deren Frist bald abläuft; jede nur einmal. */
export const requestsDueSoon = (db: DbLike) =>
  db.$queryRaw<{ id: string }[]>`
    update requests set reminded_at = now()
    where reminded_at is null and status in ('open', 'accepted')
      and case status when 'open' then decide_by else due_at end between now() and now() + make_interval(hours => ${REMIND_HOURS}::int)
      -- Was erst eben kam, braucht keine Erinnerung.
      and created_at < now() - interval '12 hours'
    returning id`;
