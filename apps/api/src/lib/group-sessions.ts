import { freeUntil, roomTimes } from '@aera/core/calls';
import type { creators, DbLike, Prisma } from '@aera/db';
import { seatsTaken } from '@aera/db/group-sessions';
import type { Env } from '../env';
import { isMinor } from './birth-date';
import { features, paidOffersVisible } from './creators';
import { money, publicCreators } from './fan-views';
import type { Side } from './inbox';
import { Problem } from './problem';

export const soldOut = () => new Problem(409, 'sold_out', 'Alle Plätze sind vergeben');

const priceInclude = {
  group_session_prices: { orderBy: { currency: 'asc' } },
} satisfies Prisma.group_sessionsInclude;
type OfferRow = Prisma.group_sessionsGetPayload<{ include: typeof priceInclude }>;

const minutesOf = (row: { starts_at: Date; ends_at: Date }) =>
  Math.round((row.ends_at.getTime() - row.starts_at.getTime()) / 60_000);
/** Schema `GroupOffer`, wie Fans es auf der Seite sehen. */
const offerView = (row: OfferRow, taken = 0) => ({
  id: row.id,
  title: row.title,
  description: row.description,
  starts_at: row.starts_at,
  minutes: minutesOf(row),
  seats: row.seats,
  seats_left: Math.max(0, row.seats - taken),
  cancel_hours: row.cancel_hours,
  prices: row.group_session_prices.map((price) => money(price.amount_minor, price.currency)),
});

/** Verkauft diese Seite überhaupt Sessions? Dieselben Bedingungen wie bei Calls: nie unter 18 (ON-9). */
async function sells(db: DbLike, creator: creators, preview: boolean) {
  const [on, visible, owner] = await Promise.all([
    features(db, creator.id),
    preview || paidOffersVisible(db, creator.id),
    db.users.findUniqueOrThrow({ where: { id: creator.owner_user_id } }),
  ]);
  return on.has('inbox') && visible && !isMinor(owner.birth_date);
}

/** Anstehende Gruppen-Sessions für die Seite des Creators (D-8). Ausgebuchte bleiben zu sehen. */
export async function groupOffers(db: DbLike, creator: creators, { preview = false } = {}) {
  const rows = await db.group_sessions.findMany({
    where: {
      creator_id: creator.id,
      status: 'published',
      starts_at: { gt: new Date() },
      group_session_prices: { some: {} },
    },
    include: priceInclude,
    orderBy: [{ starts_at: 'asc' }, { id: 'asc' }],
    take: 20,
  });
  if (!rows.length || !(await sells(db, creator, preview))) return [];
  const taken = await seatsTaken(
    db,
    rows.map(({ id }) => id),
  );
  return rows.map((row) => offerView(row, taken.get(row.id)));
}

/** Die Session, falls sie sich jetzt kaufen lässt. Ob noch ein Platz frei ist, entscheidet erst die Bestellung. */
export async function buyableSession(db: DbLike, creator: creators, id: string) {
  const row = await db.group_sessions.findFirst({
    where: { id, creator_id: creator.id, status: 'published', starts_at: { gt: new Date() } },
    include: priceInclude,
  });
  return row && (await sells(db, creator, false)) ? offerView(row) : null;
}

export const sessionInclude = { ...priceInclude, creators: true } satisfies Prisma.group_sessionsInclude;
export type SessionRow = Prisma.group_sessionsGetPayload<{ include: typeof sessionInclude }>;

const seatInclude = { orders: true } satisfies Prisma.group_seatsInclude;
type SeatRow = Prisma.group_seatsGetPayload<{ include: typeof seatInclude }>;
/** Bezahlte Plätze dieser Person. Nach einer Absage kann sie nochmals buchen, dann zählt der neuste. */
export async function ownSeats(db: DbLike, user_id: string, ids: string[]): Promise<Map<string, SeatRow>> {
  const rows = await db.group_seats.findMany({
    where: { user_id, session_id: { in: ids }, status: { not: 'awaiting_payment' } },
    include: seatInclude,
    orderBy: { id: 'asc' },
  });
  return new Map(rows.map((row) => [row.session_id, row]));
}

/** Darf der Fan noch kostenlos absagen? */
export const mayLeave = (
  seat: { status: string; cancel_hours: number },
  { starts_at }: { starts_at: Date },
  now = new Date(),
) => seat.status === 'booked' && now < freeUntil({ starts_at, cancel_hours: seat.cancel_hours });

/** Schema `GroupSession`. */
export async function sessionViews(
  db: DbLike,
  env: Env,
  side: Side,
  rows: SessionRow[],
  userId: string | null = null,
) {
  const ids = rows.map(({ id }) => id);
  const [creators, taken, seats] = await Promise.all([
    publicCreators(
      db,
      env,
      rows.map((row) => row.creators),
      userId,
    ),
    seatsTaken(db, ids),
    side === 'fan' && userId ? ownSeats(db, userId, ids) : new Map<string, SeatRow>(),
  ]);
  return rows.map((row) => {
    const { opens, closes } = roomTimes(row);
    const seat = seats.get(row.id);
    return {
      ...offerView(row, taken.get(row.id)),
      creator: creators.get(row.creator_id)!,
      side,
      ends_at: row.ends_at,
      room_opens_at: opens,
      room_closes_at: closes,
      status: row.status,
      note: row.note,
      seat: seat
        ? {
            id: seat.id,
            // Dass der Platz während der Zahlung wegging, ist für beide Seiten eine Absage.
            status: seat.status === 'taken' ? 'canceled' : seat.status,
            canceled_by: seat.canceled_by,
            price: money(seat.orders.total_minor, seat.orders.currency),
            free_until: freeUntil({ starts_at: row.starts_at, cancel_hours: seat.cancel_hours }),
            can_leave: mayLeave(seat, row),
          }
        : null,
    };
  });
}
