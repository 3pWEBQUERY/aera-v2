import { freeSlots, type Busy } from '@aera/core/booking';
import { CALL_DEFAULTS, wasHeld, type CallRules } from '@aera/core/calls';
import type { Db, DbLike } from './index';
import { RefundError, requestRefund, type RefundReason } from './refunds';

/*
 * Buchbare Video-Calls (D-7). Die Zeit ist reserviert, solange die Zahlung läuft, und fest, sobald das Geld da ist. Nach
 * dem Gespräch wird die Überweisung an den Creator frei. Sagt jemand rechtzeitig ab oder kommt der Creator nicht, geht
 * der Betrag an den Fan.
 */

const MINUTE = 60_000;
/** Etwas länger, als die Kasse bei Stripe offen bleibt. */
const HOLD_MS = 35 * MINUTE;

/** Die Zeit ist inzwischen vergeben oder nicht mehr buchbar. */
export class SlotTaken extends Error {}

/**
 * Wer eine Zeit vergibt, sperrt zuerst den Creator. So bekommt sie genau eine Person. «no key», weil neue Bestellungen
 * den Creator über ihren Fremdschlüssel schon mitsperren: Zwei gleichzeitige Käufe würden sonst aufeinander warten.
 */
export const lockCalendar = (tx: DbLike, creatorId: string) =>
  tx.$queryRaw`select id from creators where id = ${creatorId}::uuid for no key update`;

/** Was in der Agenda eines Creators steht: Calls, Gruppen-Sessions, Termine von der Link-Seite und der eigene Kalender. */
export async function busyTimes(db: DbLike, creator_id: string, except?: string): Promise<Busy[]> {
  const rows = await Promise.all([
    appointments(db, creator_id, { call: except }),
    db.calendar_busy.findMany({
      where: { creator_id, ends_at: { gt: new Date() } },
      select: { starts_at: true, ends_at: true },
    }),
  ]);
  return rows.flat();
}

/** Dasselbe ohne den eigenen Kalender, also nur, was andere hier gebucht haben. `except` nennt, was selbst wechselt. */
export async function appointments(
  db: DbLike,
  creator_id: string,
  except: { call?: string; session?: string } = {},
): Promise<Busy[]> {
  const now = new Date();
  const later = { creator_id, ends_at: { gt: now } };
  const select = { starts_at: true, ends_at: true };
  const rows = await Promise.all([
    db.link_bookings.findMany({ where: { ...later, canceled_at: null }, select }),
    db.group_sessions.findMany({
      where: { ...later, status: 'published', id: except.session && { not: except.session } },
      select,
    }),
    db.bookings.findMany({
      where: {
        ...later,
        id: except.call && { not: except.call },
        OR: [
          { status: 'booked' },
          {
            status: 'awaiting_payment',
            orders: { status: 'pending', created_at: { gt: new Date(now.getTime() - HOLD_MS) } },
          },
        ],
      },
      select,
    }),
  ]);
  return rows.flat();
}

const day = (at: Date | null) => at?.toISOString().slice(0, 10);

/** Zeiten und Regeln eines Creators. Ohne Eintrag gelten die Startwerte, und es ist nichts buchbar. */
export async function callRules(
  db: DbLike,
  creator_id: string,
): Promise<{ rules: CallRules; cancelHours: number }> {
  const row = await db.booking_settings.findUnique({
    where: { creator_id },
    include: { availability_rules: { orderBy: [{ weekday: 'asc' }, { from_time: 'asc' }] } },
  });
  const { cancel_hours, ...rest } = CALL_DEFAULTS;
  if (!row) return { rules: { ...rest, items: [] }, cancelHours: cancel_hours };
  return {
    rules: {
      gap: row.gap_minutes,
      notice: row.notice_hours,
      ahead: row.ahead_days,
      away_from: day(row.away_from),
      away_until: day(row.away_until),
      items: row.availability_rules.map((r) => ({
        weekday: String(r.weekday),
        from: r.from_time,
        to: r.to_time,
      })),
    },
    cancelHours: row.cancel_hours,
  };
}

/** Freie Anfangszeiten für einen Call dieser Dauer. `except` ist der Call, der selbst verschoben wird. */
export async function callSlots(db: DbLike, creatorId: string, minutes: number, except?: string) {
  const [{ rules }, creator, busy] = await Promise.all([
    callRules(db, creatorId),
    db.creators.findUniqueOrThrow({
      where: { id: creatorId },
      select: { users_creators_owner_user_idTousers: { select: { time_zone: true } } },
    }),
    busyTimes(db, creatorId, except),
  ]);
  return freeSlots({ ...rules, minutes }, creator.users_creators_owner_user_idTousers.time_zone, busy);
}

async function requireSlot(tx: DbLike, creatorId: string, minutes: number, start: Date, except?: string) {
  await lockCalendar(tx, creatorId);
  const slots = await callSlots(tx, creatorId, minutes, except);
  if (!slots.some((slot) => slot.getTime() === start.getTime())) throw new SlotTaken();
  return { starts_at: start, ends_at: new Date(start.getTime() + minutes * MINUTE) };
}

export interface BookingDraft {
  typeId: string;
  /** Titel und Dauer von heute; spätere Änderungen am Angebot gelten nicht mehr. */
  title: string;
  minutes: number;
  start: Date;
  topic: string | null;
}

/** Reserviert die Zeit für eine neue Bestellung. */
export async function draftBooking(
  tx: DbLike,
  { id: order_id, creator_id, user_id }: { id: string; creator_id: string; user_id: string },
  { typeId, title, minutes, start, topic }: BookingDraft,
) {
  const times = await requireSlot(tx, creator_id, minutes, start);
  const { cancelHours } = await callRules(tx, creator_id);
  await tx.bookings.create({
    data: {
      creator_id,
      user_id,
      order_id,
      booking_type_id: typeId,
      title,
      minutes,
      topic,
      cancel_hours: cancelHours,
      ...times,
    },
  });
}

/** Die Zahlung ist da. Kam sie so spät, dass die Zeit schon weg ist, erstattet sie der Worker. */
export async function openBooking(tx: DbLike, orderId: string, paidAt: Date) {
  const { id, creator_id, starts_at, ends_at } = await tx.bookings.findUniqueOrThrow({
    where: { order_id: orderId },
  });
  await lockCalendar(tx, creator_id);
  const busy = await busyTimes(tx, creator_id, id);
  const taken = starts_at <= new Date() || busy.some((b) => b.starts_at < ends_at && b.ends_at > starts_at);
  await tx.bookings.update({
    where: { id },
    data: { status: taken ? 'taken' : 'booked', planned_at: paidAt },
  });
}

/** Verschiebt einen Call. Ergibt false, wenn er nicht mehr ansteht. */
export async function moveBooking(
  tx: DbLike,
  { id, creator_id, minutes }: { id: string; creator_id: string; minutes: number },
  start: Date,
  /** Wer es von sich aus tut, hat nur wenige Versuche. */
  counts: boolean,
) {
  const times = await requireSlot(tx, creator_id, minutes, start, id);
  const { count } = await tx.bookings.updateMany({
    where: { id, status: 'booked', starts_at: { gt: new Date() } },
    data: {
      ...times,
      moves: counts ? { increment: 1 } : undefined,
      move_asked_at: null,
      note: null,
      planned_at: new Date(),
      reminded_day_at: null,
      reminded_soon_at: null,
      creator_joined_at: null,
      fan_joined_at: null,
    },
  });
  return count > 0;
}

/** Abschluss und Erstattung sperren dieselbe Zahlung. So entscheidet genau eine Seite über das Geld. */
async function lockPayment(tx: DbLike, id: string) {
  const [payment] = await tx.$queryRaw<{ id: string }[]>`
    select p.id from bookings b join payments p on p.order_id = b.order_id where b.id = ${id}::uuid for update of p`;
  return payment?.id;
}

/** Beendet einen Call, der nicht stattfindet, und erstattet ihn. Ergibt false, wenn er nicht mehr in diesem Stand ist. */
export async function closeBooking(
  tx: DbLike,
  id: string,
  close: {
    from: 'booked' | 'taken';
    status: 'canceled' | 'missed';
    /** Nur vor dem Beginn. */
    ahead?: boolean;
    by?: 'creator' | 'fan';
    note?: string | null;
    initiatedBy?: string;
  },
) {
  const paymentId = await lockPayment(tx, id);
  const now = new Date();
  const { count } = await tx.bookings.updateMany({
    where: { id, status: close.from, starts_at: close.ahead ? { gt: now } : undefined },
    data: { status: close.status, canceled_by: close.by, note: close.note, closed_at: now },
  });
  if (!count) return false;
  if (!paymentId) throw new Error('Zum Call fehlt die Zahlung');
  try {
    await requestRefund(tx, {
      paymentId,
      reason: `booking_${close.status}` satisfies RefundReason,
      initiatedBy: close.initiatedBy,
    });
  } catch (err) {
    // Der Creator hat schon alles erstattet, nur Stripe hat es noch nicht bestätigt.
    if (!(err instanceof RefundError)) throw err;
  }
  return true;
}

/** Der Call fand statt: Das Geld gehört jetzt dem Creator. */
async function completeBooking(tx: DbLike, id: string) {
  const payment_id = await lockPayment(tx, id);
  await tx.bookings.updateMany({
    where: { id, status: 'booked' },
    data: { status: 'completed', closed_at: new Date() },
  });
  await tx.transfers.updateMany({
    where: { payment_id, status: 'awaiting_delivery' },
    data: { status: 'scheduled' },
  });
}

/**
 * Schliesst vergangene Calls ab: War der Creator da, wird das Geld frei, sonst geht es zurück. Ergibt jene, die erstattet
 * werden.
 */
export async function settleBookings(db: Db, report: (err: unknown, id: string) => void) {
  const due = await db.$queryRaw<
    { id: string; status: string; starts_at: Date; ends_at: Date; creator_joined_at: Date | null }[]
  >`
    select b.id, b.status, b.starts_at, b.ends_at, b.creator_joined_at from bookings b
    join payments p on p.order_id = b.order_id
    where (b.status = 'taken' or (b.status = 'booked' and b.ends_at < now()))
      -- Bei einem Streitfall entscheidet die Bank.
      and p.status in ('succeeded', 'partially_refunded')
    order by b.ends_at
    limit 50`;
  const refunded: { id: string; event: 'missed' | 'taken' }[] = [];
  for (const { id, status, creator_joined_at, ...times } of due) {
    try {
      await db.$transaction(async (tx) => {
        if (status === 'taken') {
          if (await closeBooking(tx, id, { from: 'taken', status: 'canceled' }))
            refunded.push({ id, event: 'taken' });
        } else if (wasHeld(times, creator_joined_at)) await completeBooking(tx, id);
        else if (await closeBooking(tx, id, { from: 'booked', status: 'missed' }))
          refunded.push({ id, event: 'missed' });
      });
    } catch (err) {
      report(err, id);
    }
  }
  return refunded;
}

/** Calls, die morgen oder in einer Stunde beginnen; je Erinnerung nur einmal. */
export async function bookingsDueSoon(db: DbLike) {
  const [tomorrow, soon] = await Promise.all([
    db.$queryRaw<{ id: string }[]>`
      update bookings set reminded_day_at = now()
      where status = 'booked' and reminded_day_at is null
        and starts_at between now() + interval '2 hours' and now() + interval '24 hours'
        -- Was erst eben gebucht oder verschoben wurde, braucht keine Erinnerung.
        and planned_at < now() - interval '12 hours'
      returning id`,
    db.$queryRaw<{ id: string; users: string[] }[]>`
      update bookings set reminded_soon_at = now()
      where status = 'booked' and reminded_soon_at is null
        and starts_at between now() and now() + interval '1 hour'
        and planned_at < now() - interval '1 hour'
      returning id, array[user_id, (select owner_user_id from creators where id = creator_id)] as users`,
  ]);
  return [
    ...tomorrow.map(({ id }) => ({ id, event: 'tomorrow' as const, users: [] })),
    ...soon.map((row) => ({ ...row, event: 'soon' as const })),
  ];
}
