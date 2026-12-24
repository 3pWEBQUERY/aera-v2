import { createHmac } from 'node:crypto';
import { type CallSignal, freeUntil, MOVES_MAX, roomTimes } from '@aera/core/calls';
import type { creators, DbLike, Prisma } from '@aera/db';
import type { Env } from '../env';
import { z } from 'zod';
import { isMinor } from './birth-date';
import { features, paidOffersVisible } from './creators';
import { money, publicCreators } from './fan-views';
import type { Side } from './inbox';
import { Problem } from './problem';

export const slotTaken = () => new Problem(409, 'slot_taken', 'Diese Zeit ist nicht mehr frei');

export const callTypeInclude = {
  booking_type_prices: { orderBy: { currency: 'asc' } },
} satisfies Prisma.booking_typesInclude;
type TypeRow = Prisma.booking_typesGetPayload<{ include: typeof callTypeInclude }>;

/** Schema `CallOffer`, wie Fans es sehen. */
export const callOfferView = (row: TypeRow) => ({
  id: row.id,
  title: row.title,
  description: row.description,
  minutes: row.minutes,
  prices: row.booking_type_prices.map((price) => money(price.amount_minor, price.currency)),
});

/** Video-Calls, die Fans buchen können (D-7), unter denselben Bedingungen wie Wunsch-Anfragen: nie unter 18 (ON-9). */
export async function callOffers(db: DbLike, creator: creators, { preview = false } = {}) {
  const [on, visible, owner, hours, rows] = await Promise.all([
    features(db, creator.id),
    preview || paidOffersVisible(db, creator.id),
    db.users.findUniqueOrThrow({ where: { id: creator.owner_user_id } }),
    db.availability_rules.count({ where: { creator_id: creator.id } }),
    db.booking_types.findMany({
      where: { creator_id: creator.id, status: 'published', booking_type_prices: { some: {} } },
      include: callTypeInclude,
      orderBy: { id: 'asc' },
    }),
  ]);
  if (!on.has('inbox') || !visible || !hours || isMinor(owner.birth_date)) return [];
  return rows.map(callOfferView);
}

export const callInclude = {
  creators: true,
  orders: true,
  users: { select: { id: true, display_name: true } },
} satisfies Prisma.bookingsInclude;
type CallRow = Prisma.bookingsGetPayload<{ include: typeof callInclude }>;

/** Darf der Fan noch kostenlos absagen, und darf er verschieben? */
export function fanMay(row: CallRow, now = new Date()) {
  const cancel = row.status === 'booked' && now < freeUntil(row);
  return { cancel, move: cancel && (row.move_asked_at !== null || row.moves < MOVES_MAX) };
}

/** Schema `Call`. */
export async function callViews(db: DbLike, env: Env, side: Side, rows: CallRow[], userId: string) {
  const creators = await publicCreators(
    db,
    env,
    rows.map((row) => row.creators),
    userId,
  );
  return rows.map((row) => {
    const { opens, closes } = roomTimes(row);
    const may = fanMay(row);
    const booked = row.status === 'booked';
    return {
      id: row.id,
      creator: creators.get(row.creator_id)!,
      fan: side === 'creator' ? { user_id: row.users.id, display_name: row.users.display_name } : null,
      title: row.title,
      topic: row.topic,
      minutes: row.minutes,
      starts_at: row.starts_at,
      ends_at: row.ends_at,
      room_opens_at: opens,
      room_closes_at: closes,
      price: money(row.orders.total_minor, row.orders.currency),
      // Dass die Zeit während der Zahlung wegging, ist für beide Seiten eine Absage.
      status: row.status === 'taken' ? 'canceled' : row.status,
      canceled_by: row.canceled_by,
      note: row.note,
      free_until: freeUntil(row),
      move_asked: row.move_asked_at !== null,
      can_cancel: side === 'fan' ? may.cancel : booked && row.starts_at > new Date(),
      can_move: side === 'fan' ? may.move : booked && row.starts_at > new Date() && !row.move_asked_at,
      created_at: row.created_at,
      closed_at: row.closed_at,
    };
  });
}

const session = z.uuid();
/** Schema `CallSignal`: was ein Browser für die Verbindung zu einem anderen schickt. */
export const callSignal = z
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

/** So lange gelten die Zugangsdaten für den Vermittler. */
const TURN_SECONDS = 6 * 3600;
/**
 * Vermittler (coturn) für die Verbindung zwischen beiden Browsern, mit Zugangsdaten auf Zeit: Name ist der Ablauf, das
 * Passwort die Unterschrift dazu. `user` teilt sich die Zahl der Verbindungen, die coturn je Name zulässt. Bild und Ton
 * sind auch dort verschlüsselt.
 */
export function iceServers(env: Env, user: string, now = Date.now()) {
  if (!env.TURN_HOST || !env.TURN_SECRET) return [];
  const host = env.TURN_HOST.includes(':') ? env.TURN_HOST : `${env.TURN_HOST}:3478`;
  const username = `${Math.floor(now / 1000) + TURN_SECONDS}:${user}`;
  return [
    {
      urls: [`turn:${host}?transport=udp`, `turn:${host}?transport=tcp`],
      username,
      credential: createHmac('sha1', env.TURN_SECRET).update(username).digest('base64'),
    },
  ];
}
