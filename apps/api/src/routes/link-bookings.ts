import { BOOKING_DEFAULTS, freeSlots, type BookingRules } from '@aera/core/booking';
import { linkBooking, type LinkContent } from '@aera/core/link-page';
import type { LinkBookingJob } from '@aera/core/queues';
import { hashToken } from '@aera/core/tokens';
import type { DbLike, link_bookings } from '@aera/db';
import type { FastifyRequest } from 'fastify';
import { z } from 'zod';
import { shownBlock } from '../lib/link-page';
import { notFound, Problem } from '../lib/problem';
import { ipKey, rateLimit } from '../lib/rate-limit';
import { requestLocale } from '../lib/users';
import { requireCreator } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const HOUR = 3600;
/** Jede Buchung verschickt zwei E-Mails, darum sind es wenige je Anschluss und Tag. */
const PER_VISITOR = 5;
const PER_CREATOR = 50;
const MINUTE = 60_000;
const params = z.object({ blockId: z.uuid() });
const token = z.strictObject({ token: z.string().min(1).max(200) });

const bookingView = ({ id, title, place, name, email, message, starts_at, ends_at }: link_bookings) => ({
  id,
  title,
  place,
  name,
  email,
  message,
  starts_at,
  ends_at,
});

/** Termine auf der Link-Seite (S-5): freie Zeiten, buchen und absagen. */
export async function linkBookingRoutes(app: App) {
  const { db, redis, sendLinkBookingEmail } = app.ctx;

  async function bookable(id: string) {
    const block = await shownBlock(db, id);
    if (block.kind !== 'booking') throw notFound();
    const creator = await db.creators.findUniqueOrThrow({
      where: { id: block.creator_id },
      include: { users_creators_owner_user_idTousers: { select: { time_zone: true } } },
    });
    return {
      creator_id: block.creator_id,
      content: block.content as LinkContent<'booking'>,
      zone: creator.users_creators_owner_user_idTousers.time_zone,
    };
  }
  /** Termine aller Bausteine belegen dieselbe Person. */
  async function free(tx: DbLike, creator_id: string, rules: BookingRules, zone: string) {
    const busy = await tx.link_bookings.findMany({
      where: { creator_id, canceled_at: null, ends_at: { gt: new Date() } },
      select: { starts_at: true, ends_at: true },
    });
    return freeSlots(rules, zone, busy);
  }
  /** Der Termin gilt, auch wenn eine E-Mail nicht hinausgeht. */
  const notify = (request: FastifyRequest, ...jobs: LinkBookingJob[]) =>
    Promise.all(
      jobs.map((job) =>
        sendLinkBookingEmail(job).catch((err) =>
          request.log.error({ err, booking: job.id }, 'Termin liess sich nicht melden'),
        ),
      ),
    );

  app.get('/link-blocks/:blockId/slots', { schema: { params } }, async (request) => {
    const { creator_id, content, zone } = await bookable(request.params.blockId);
    return {
      minutes: content.minutes ?? BOOKING_DEFAULTS.minutes,
      slots: await free(db, creator_id, content, zone),
    };
  });

  app.post(
    '/link-blocks/:blockId/bookings',
    { config: { fromPages: true }, schema: { params, body: linkBooking } },
    async (request, reply) => {
      const { creator_id, content, zone } = await bookable(request.params.blockId);
      const { website, start, name, email, message, time_zone } = request.body;
      // Programme erfahren nicht, dass ihre Buchung nirgends ankommt.
      if (website) return reply.code(204).send();
      await rateLimit(redis, `link-booking:${creator_id}:${ipKey(request.ip)}`, PER_VISITOR, HOUR);
      await rateLimit(redis, `link-booking:${creator_id}`, PER_CREATOR, 24 * HOUR);
      const starts_at = new Date(start);
      const { id } = await db.$transaction(async (tx) => {
        // Zwei Personen können dieselbe Zeit im selben Moment wählen.
        await tx.$queryRaw`select id from creators where id = ${creator_id}::uuid for update`;
        const slots = await free(tx, creator_id, content, zone);
        if (!slots.some((slot) => slot.getTime() === starts_at.getTime()))
          throw new Problem(409, 'slot_taken', 'Diese Zeit ist nicht mehr frei');
        return tx.link_bookings.create({
          data: {
            creator_id,
            title: content.title,
            place: content.place || null,
            name,
            email,
            message: message || null,
            starts_at,
            ends_at: new Date(starts_at.getTime() + (content.minutes ?? BOOKING_DEFAULTS.minutes) * MINUTE),
            time_zone,
            locale: requestLocale(request),
          },
        });
      });
      await notify(request, { id, to: 'visitor', event: 'booked' }, { id, to: 'creator', event: 'booked' });
      return reply.code(204).send();
    },
  );

  async function byToken(value: string) {
    const booking = await db.link_bookings.findUnique({
      where: { cancel_token_hash: hashToken(value) },
      include: { creators: true },
    });
    if (!booking) throw notFound();
    return booking;
  }
  app.post('/link-bookings/view', { config: { perMinute: 30 }, schema: { body: token } }, async (request) => {
    const { creators, title, starts_at, ends_at, time_zone, canceled_at } = await byToken(request.body.token);
    const status = canceled_at ? 'canceled' : starts_at <= new Date() ? 'past' : 'booked';
    return { creator_name: creators.name, title, starts_at, ends_at, time_zone, status };
  });
  /** Sagt einen kommenden Termin ab; ergibt false, wenn er vorbei oder schon abgesagt ist. */
  const cancel = async (id: string, canceled_by: 'creator' | 'visitor', creator_id?: string) => {
    const { count } = await db.link_bookings.updateMany({
      where: { id, creator_id, canceled_at: null, starts_at: { gt: new Date() } },
      data: { canceled_at: new Date(), canceled_by },
    });
    return count > 0;
  };
  app.post(
    '/link-bookings/cancel',
    { config: { perMinute: 30 }, schema: { body: token } },
    async (request, reply) => {
      const { id } = await byToken(request.body.token);
      if (!(await cancel(id, 'visitor')))
        throw new Problem(409, 'booking_closed', 'Dieser Termin ist vorbei oder schon abgesagt');
      await notify(request, { id, to: 'creator', event: 'canceled' });
      return reply.code(204).send();
    },
  );

  app.get('/link-page/bookings', { config: { access: 'user' } }, async (request) => {
    const { creatorId: creator_id } = requireCreator(request);
    const rows = await db.link_bookings.findMany({
      where: { creator_id, canceled_at: null, ends_at: { gt: new Date() } },
      orderBy: { starts_at: 'asc' },
      take: 200,
    });
    return rows.map(bookingView);
  });

  app.post(
    '/link-page/bookings/:bookingId/cancel',
    { config: { access: 'user' }, schema: { params: z.object({ bookingId: z.uuid() }) } },
    async (request, reply) => {
      const { bookingId: id } = request.params;
      if (!(await cancel(id, 'creator', requireCreator(request).creatorId))) throw notFound();
      await notify(request, { id, to: 'visitor', event: 'canceled' });
      return reply.code(204).send();
    },
  );
}
