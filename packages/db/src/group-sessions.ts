import { wasHeld } from '@aera/core/calls';
import type { Db, DbLike, group_sessions } from './index';
import { RefundError, requestRefund, type RefundReason } from './refunds';

/*
 * Gruppen-Sessions mit Platzlimit (D-8). Ein Platz ist reserviert, solange die Zahlung läuft, und fest, sobald das Geld
 * da ist. Nach der Session werden die Überweisungen an den Creator frei. Sagt jemand rechtzeitig ab oder kommt der
 * Creator nicht, geht der Betrag an den Fan. Jeder Platz hat seine eigene Bestellung und Zahlung.
 */

/** Etwas länger, als die Kasse bei Stripe offen bleibt. */
const HOLD_MS = 35 * 60_000;

/** Kein Platz mehr frei, oder die Session lässt sich nicht mehr buchen. */
export class SessionFull extends Error {}

/** Wer Plätze vergibt oder die Session ändert, sperrt sie zuerst. So geht der letzte Platz an genau eine Person. */
export async function lockSession(tx: DbLike, id: string): Promise<group_sessions | null> {
  await tx.$queryRaw`select id from group_sessions where id = ${id}::uuid for no key update`;
  return tx.group_sessions.findUnique({ where: { id } });
}

/** Vergebene Plätze je Session; begonnene Zahlungen zählen mit. `except` ist der Platz, um den es gerade geht. */
export async function seatsTaken(db: DbLike, ids: string[], except?: string): Promise<Map<string, number>> {
  const rows = await db.group_seats.groupBy({
    by: ['session_id'],
    where: {
      session_id: { in: ids },
      id: except && { not: except },
      OR: [
        { status: { in: ['booked', 'completed', 'missed'] } },
        {
          status: 'awaiting_payment',
          orders: { status: 'pending', created_at: { gt: new Date(Date.now() - HOLD_MS) } },
        },
      ],
    },
    _count: true,
  });
  return new Map(rows.map((row) => [row.session_id, row._count]));
}
const taken = async (tx: DbLike, id: string, except?: string) =>
  (await seatsTaken(tx, [id], except)).get(id) ?? 0;

/** Reserviert einen Platz für eine neue Bestellung. */
export async function draftSeat(
  tx: DbLike,
  order: { id: string; creator_id: string; user_id: string },
  sessionId: string,
) {
  const session = await lockSession(tx, sessionId);
  if (session?.status !== 'published' || session.starts_at <= new Date()) throw new SessionFull();
  if ((await taken(tx, sessionId)) >= session.seats) throw new SessionFull();
  await tx.group_seats.create({
    data: {
      creator_id: order.creator_id,
      session_id: sessionId,
      user_id: order.user_id,
      order_id: order.id,
      cancel_hours: session.cancel_hours,
    },
  });
}

/** Die Zahlung ist da. Kam sie so spät, dass kein Platz mehr frei ist, erstattet sie der Worker. */
export async function openSeat(tx: DbLike, orderId: string, paidAt: Date) {
  const seat = await tx.group_seats.findUniqueOrThrow({ where: { order_id: orderId } });
  const { id, session_id, user_id } = seat;
  const session = (await lockSession(tx, session_id))!;
  const usable =
    session.status === 'published' &&
    // Wer erst nach Beginn fertig bezahlt, darf noch hinein, solange es sich lohnt.
    wasHeld(session, new Date()) &&
    (await taken(tx, session_id, id)) < session.seats &&
    !(await tx.group_seats.count({ where: { session_id, user_id, status: 'booked' } }));
  await tx.group_seats.update({
    where: { id },
    data: { status: usable ? 'booked' : 'taken', booked_at: paidAt },
  });
}

/** Abschluss und Erstattung sperren dieselbe Zahlung. So entscheidet genau eine Seite über das Geld. */
async function lockPayment(tx: DbLike, seatId: string) {
  const [payment] = await tx.$queryRaw<{ id: string }[]>`
    select p.id from group_seats s join payments p on p.order_id = s.order_id
    where s.id = ${seatId}::uuid for update of p`;
  return payment?.id;
}

/** Gibt einen Platz auf und erstattet ihn. Ergibt false, wenn er nicht mehr in diesem Stand ist. */
export async function closeSeat(
  tx: DbLike,
  id: string,
  close: {
    from: 'booked' | 'taken';
    status: 'canceled' | 'missed';
    by?: 'creator' | 'fan';
    initiatedBy?: string;
  },
) {
  const paymentId = await lockPayment(tx, id);
  const { count } = await tx.group_seats.updateMany({
    where: { id, status: close.from },
    data: { status: close.status, canceled_by: close.by, closed_at: new Date() },
  });
  if (!count) return false;
  if (!paymentId) throw new Error('Zum Platz fehlt die Zahlung');
  try {
    await requestRefund(tx, {
      paymentId,
      reason: `session_${close.status}` satisfies RefundReason,
      initiatedBy: close.initiatedBy,
    });
  } catch (err) {
    // Der Creator hat schon alles erstattet, nur Stripe hat es noch nicht bestätigt.
    if (!(err instanceof RefundError)) throw err;
  }
  return true;
}

/** Sagt die ganze Session ab. Ergibt die Plätze, deren Geld zurückgeht, oder null, wenn sie nicht mehr ansteht. */
export async function cancelSession(
  tx: DbLike,
  id: string,
  { note, initiatedBy }: { note: string | null; initiatedBy: string },
): Promise<string[] | null> {
  await lockSession(tx, id);
  const now = new Date();
  const { count } = await tx.group_sessions.updateMany({
    where: { id, status: 'published', starts_at: { gt: now } },
    data: { status: 'canceled', note, closed_at: now, updated_at: now },
  });
  if (!count) return null;
  const seats = await tx.group_seats.findMany({
    where: { session_id: id, status: 'booked' },
    select: { id: true },
    orderBy: { id: 'asc' },
  });
  const closed: string[] = [];
  for (const seat of seats) {
    if (await closeSeat(tx, seat.id, { from: 'booked', status: 'canceled', by: 'creator', initiatedBy }))
      closed.push(seat.id);
  }
  return closed;
}

/** Was ein Auftrag für eine E-Mail braucht: die Session, und bei Fans ihr Platz. */
export interface SessionNotice {
  id: string;
  seat_id?: string;
  event: 'missed' | 'taken';
}

/**
 * Schliesst vergangene Sessions ab: War der Creator da, wird das Geld frei, sonst geht es zurück. Ergibt, wem das
 * jemand sagen muss.
 */
export async function settleSessions(db: Db, report: (err: unknown, id: string) => void) {
  const notices: SessionNotice[] = [];
  // Ohne verkauften Platz hat niemand etwas verpasst.
  const ended = await db.$queryRaw<{ id: string; status: string }[]>`
    update group_sessions s set closed_at = now(), updated_at = now(), status = case
      when coalesce(s.creator_joined_at <= s.starts_at + (s.ends_at - s.starts_at) / 2, false)
        or not exists (select 1 from group_seats t where t.session_id = s.id and t.status = 'booked')
      then 'completed' else 'missed' end
    where s.status = 'published' and s.ends_at < now()
    returning s.id, s.status`;
  for (const { id, status } of ended) if (status === 'missed') notices.push({ id, event: 'missed' });

  const due = await db.$queryRaw<{ id: string; session_id: string; status: string; held: boolean }[]>`
    select t.id, t.session_id, t.status, s.status = 'completed' as held from group_seats t
    join group_sessions s on s.id = t.session_id
    join payments p on p.order_id = t.order_id
    where (t.status = 'taken' or (t.status = 'booked' and s.status in ('completed', 'missed')))
      -- Bei einem Streitfall entscheidet die Bank.
      and p.status in ('succeeded', 'partially_refunded')
    order by t.id
    limit 200`;
  for (const { id, session_id, status, held } of due) {
    try {
      const event = await db.$transaction(async (tx) => {
        if (status === 'taken')
          return (await closeSeat(tx, id, { from: 'taken', status: 'canceled' })) ? 'taken' : null;
        if (!held) return (await closeSeat(tx, id, { from: 'booked', status: 'missed' })) ? 'missed' : null;
        await completeSeat(tx, id);
        return null;
      });
      if (event) notices.push({ id: session_id, seat_id: id, event });
    } catch (err) {
      report(err, id);
    }
  }
  return notices;
}

/** Die Session fand statt: Das Geld gehört jetzt dem Creator. */
async function completeSeat(tx: DbLike, id: string) {
  const payment_id = await lockPayment(tx, id);
  const { count } = await tx.group_seats.updateMany({
    where: { id, status: 'booked' },
    data: { status: 'completed', closed_at: new Date() },
  });
  if (!count) return;
  await tx.transfers.updateMany({
    where: { payment_id, status: 'awaiting_delivery' },
    data: { status: 'scheduled' },
  });
}

/** Sessions, die morgen oder in einer Stunde beginnen, je Person nur einmal. Ohne `seat_id` geht es an den Creator. */
export async function sessionsDueSoon(db: DbLike) {
  type Row = { id: string; seat_id: string | null; user_id: string };
  const [fansTomorrow, fansSoon, hostsTomorrow, hostsSoon] = await Promise.all([
    db.$queryRaw<Row[]>`
      update group_seats t set reminded_day_at = now() from group_sessions s
      where s.id = t.session_id and s.status = 'published' and t.status = 'booked' and t.reminded_day_at is null
        and s.starts_at between now() + interval '2 hours' and now() + interval '24 hours'
        -- Wer erst eben gebucht hat, braucht keine Erinnerung.
        and t.booked_at < now() - interval '12 hours'
      returning s.id, t.id as seat_id, t.user_id`,
    db.$queryRaw<Row[]>`
      update group_seats t set reminded_soon_at = now() from group_sessions s
      where s.id = t.session_id and s.status = 'published' and t.status = 'booked' and t.reminded_soon_at is null
        and s.starts_at between now() and now() + interval '1 hour'
        and t.booked_at < now() - interval '1 hour'
      returning s.id, t.id as seat_id, t.user_id`,
    db.$queryRaw<Row[]>`
      update group_sessions s set reminded_day_at = now() from creators c
      where c.id = s.creator_id and s.status = 'published' and s.reminded_day_at is null
        and s.starts_at between now() + interval '2 hours' and now() + interval '24 hours'
        and exists (select 1 from group_seats t where t.session_id = s.id and t.status = 'booked')
      returning s.id, null::uuid as seat_id, c.owner_user_id as user_id`,
    db.$queryRaw<Row[]>`
      update group_sessions s set reminded_soon_at = now() from creators c
      where c.id = s.creator_id and s.status = 'published' and s.reminded_soon_at is null
        and s.starts_at between now() and now() + interval '1 hour'
        and exists (select 1 from group_seats t where t.session_id = s.id and t.status = 'booked')
      returning s.id, null::uuid as seat_id, c.owner_user_id as user_id`,
  ]);
  return [
    ...[...fansTomorrow, ...hostsTomorrow].map((row) => ({ ...row, event: 'tomorrow' as const })),
    ...[...fansSoon, ...hostsSoon].map((row) => ({ ...row, event: 'soon' as const })),
  ];
}
