import { BOOKING_AHEAD, BOOKING_GAPS, BOOKING_MINUTES, BOOKING_NOTICE, HOURS_MAX } from '@aera/core/booking';
import { calendarFile } from '@aera/core/calendar';
import { calendarSequence, CALL_TYPES_MAX, CANCEL_HOURS } from '@aera/core/calls';
import { PRICE_MAX, PRICE_MIN } from '@aera/core/onboarding';
import { callEmails, type CallEmailJob } from '@aera/core/queues';
import { createToken, hashToken } from '@aera/core/tokens';
import { callRules, callSlots, closeBooking, lockCalendar, moveBooking, SlotTaken } from '@aera/db/bookings';
import type { FastifyRequest } from 'fastify';
import { z } from 'zod';
import {
  callInclude,
  callOffers,
  callOfferView,
  callTypeInclude,
  callViews,
  fanMay,
  slotTaken,
} from '../lib/calls';
import { editing } from '../lib/creators';
import { requirePaidContact, type Side } from '../lib/inbox';
import { page, pageArgs, pageQuery } from '../lib/pagination';
import { invalidField, notFound, Problem } from '../lib/problem';
import { rateLimit } from '../lib/rate-limit';
import { actsFor, requireAuth, requireCreator } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const DAY = 24 * 3600 * 1000;
const typeParams = z.object({ bookingTypeId: z.uuid() });
const params = z.object({ callId: z.uuid() });
/** Mehrzeiliger Text. Postgres speichert kein Nullzeichen. */
const optionalText = (max: number) =>
  z
    .string()
    .transform((v) => v.replaceAll('\0', '').trim())
    .pipe(z.string().max(max))
    .transform((v) => v || null)
    .nullable()
    .default(null);
const oneOf = (values: readonly number[]) =>
  z
    .number()
    .int()
    .refine((value) => values.includes(value), 'Dieser Wert steht nicht zur Auswahl');

const typeBody = z.strictObject({
  title: z.string().trim().min(1).max(80),
  description: optionalText(600),
  minutes: oneOf(BOOKING_MINUTES),
  prices: z
    .array(
      z.strictObject({
        currency: z.enum(['CHF', 'EUR', 'USD']),
        amount_minor: z.number().int().min(PRICE_MIN).max(PRICE_MAX),
      }),
    )
    .max(3)
    .refine((list) => new Set(list.map((p) => p.currency)).size === list.length, 'Jede Währung einmal'),
  published: z.boolean(),
});

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const settingsBody = z.strictObject({
  hours: z
    .array(
      z
        .strictObject({ weekday: z.number().int().min(1).max(7), from: time, to: time })
        .refine(({ from, to }) => to > from, { path: ['to'], message: 'Das Ende liegt vor dem Beginn' }),
    )
    .max(HOURS_MAX),
  gap_minutes: oneOf(BOOKING_GAPS),
  notice_hours: oneOf(BOOKING_NOTICE),
  ahead_days: oneOf(BOOKING_AHEAD),
  cancel_hours: oneOf(CANCEL_HOURS),
  away_from: z.iso.date().nullable().default(null),
  away_until: z.iso.date().nullable().default(null),
});

/** Kalender nennen ihre Adressen oft mit webcal://. */
const calendarUrl = z
  .string()
  .trim()
  .max(2000)
  .transform((value) => value.replace(/^webcals?:\/\//i, 'https://'))
  .refine(
    (value) => URL.canParse(value) && new URL(value).protocol === 'https:' && !new URL(value).username,
    'Die Adresse muss mit https:// beginnen',
  );

const closed = () => new Problem(409, 'booking_closed', 'Dieser Call ist vorbei oder schon abgesagt');

/** Buchbare Video-Calls (D-7): Angebote, Zeiten und gebuchte Calls. Verkauft werden sie in der Kasse. */
export async function callRoutes(app: App) {
  const { db, env, redis, sendCallEmail } = app.ctx;
  const config = { access: 'user' } as const;

  const typeView = (row: Parameters<typeof callOfferView>[0]) => ({
    ...callOfferView(row),
    status: row.status,
  });

  app.get('/booking-types', { config }, async (request) => {
    const rows = await db.booking_types.findMany({
      where: { creator_id: requireCreator(request).creatorId, status: { not: 'archived' } },
      include: callTypeInclude,
      orderBy: { id: 'asc' },
    });
    return { items: rows.map(typeView) };
  });

  const save = (request: FastifyRequest, given: z.infer<typeof typeBody>, id?: string) =>
    editing(request, async (tx, creator) => {
      const { prices, published, ...data } = given;
      const creator_id = creator.id;
      if (published) {
        await requirePaidContact(tx, creator);
        if (!prices.length) throw invalidField('prices', 'required', 'Der Preis fehlt');
      }
      const status = published ? 'published' : 'draft';
      if (id) {
        const { count } = await tx.booking_types.updateMany({
          where: { id, creator_id, status: { not: 'archived' } },
          data: { ...data, status, updated_at: new Date() },
        });
        if (!count) throw notFound();
        await tx.booking_type_prices.deleteMany({ where: { booking_type_id: id } });
      } else if (
        (await tx.booking_types.count({ where: { creator_id, status: { not: 'archived' } } })) >=
        CALL_TYPES_MAX
      ) {
        throw new Problem(409, 'limit_reached', `Höchstens ${CALL_TYPES_MAX} Angebote`);
      }
      const booking_type_id =
        id ?? (await tx.booking_types.create({ data: { ...data, status, creator_id } })).id;
      await tx.booking_type_prices.createMany({
        data: prices.map((price) => ({ ...price, creator_id, booking_type_id })),
      });
      return typeView(
        await tx.booking_types.findUniqueOrThrow({
          where: { id: booking_type_id },
          include: callTypeInclude,
        }),
      );
    });

  app.post('/booking-types', { config, schema: { body: typeBody } }, async (request, reply) =>
    reply.code(201).send(await save(request, request.body)),
  );
  app.put(
    '/booking-types/:bookingTypeId',
    { config, schema: { params: typeParams, body: typeBody } },
    (request) => save(request, request.body, request.params.bookingTypeId),
  );

  /** Verkaufte Angebote bleiben für ihre Calls stehen, nur unsichtbar. */
  app.delete(
    '/booking-types/:bookingTypeId',
    { config, schema: { params: typeParams } },
    async (request, reply) => {
      const { bookingTypeId: id } = request.params;
      await editing(request, async (tx, { id: creator_id }) => {
        const where = { id, creator_id, status: { not: 'archived' } };
        if (!(await tx.booking_types.count({ where }))) throw notFound();
        if (await tx.bookings.count({ where: { booking_type_id: id } }))
          await tx.booking_types.update({
            where: { id },
            data: { status: 'archived', updated_at: new Date() },
          });
        else await tx.booking_types.delete({ where: { id } });
      });
      return reply.code(204).send();
    },
  );

  /** Freie Zeiten eines Angebots. Sie stehen allen offen wie das Angebot selbst. */
  app.get(
    '/booking-types/:bookingTypeId/slots',
    { config: { perMinute: 60 }, schema: { params: typeParams } },
    async (request) => {
      const { bookingTypeId: id } = request.params;
      const type = await db.booking_types.findFirst({
        where: { id, creators: { status: 'published' } },
        include: { creators: true },
      });
      if (!type || !(await callOffers(db, type.creators)).some((offer) => offer.id === id)) throw notFound();
      const [{ cancelHours }, slots] = await Promise.all([
        callRules(db, type.creator_id),
        callSlots(db, type.creator_id, type.minutes),
      ]);
      return { slots, cancel_hours: cancelHours };
    },
  );

  /* Zeiten, Regeln und Kalender */

  async function settingsView(request: FastifyRequest) {
    const { creatorId: creator_id } = requireCreator(request);
    const [{ rules, cancelHours }, row, owner] = await Promise.all([
      callRules(db, creator_id),
      db.booking_settings.findUnique({ where: { creator_id } }),
      db.users.findFirstOrThrow({
        where: { creators_creators_owner_user_idTousers: { id: creator_id } },
        select: { time_zone: true },
      }),
    ]);
    const { calendar_url, calendar_checked_at: checked, calendar_synced_at: synced } = row ?? {};
    return {
      hours: rules.items.map(({ weekday, from, to }) => ({ weekday: Number(weekday), from, to })),
      gap_minutes: rules.gap,
      notice_hours: rules.notice,
      ahead_days: rules.ahead,
      cancel_hours: cancelHours,
      away_from: rules.away_from ?? null,
      away_until: rules.away_until ?? null,
      time_zone: owner.time_zone,
      feed_active: Boolean(row?.feed_token_hash),
      calendar: calendar_url
        ? {
            host: new URL(calendar_url).hostname,
            status: !checked ? 'pending' : synced && synced >= checked ? 'ok' : 'failed',
            synced_at: synced ?? null,
          }
        : null,
    };
  }

  app.get('/booking-settings', { config }, settingsView);

  app.put('/booking-settings', { config, schema: { body: settingsBody } }, async (request) => {
    const { hours, away_from, away_until, ...rest } = request.body;
    if (away_from && away_until && away_until < away_from)
      throw invalidField('away_until', 'invalid', 'Das Ende liegt vor dem Beginn');
    const date = (value: string | null) => value && new Date(value);
    await editing(request, async (tx, { id: creator_id }) => {
      const data = {
        ...rest,
        away_from: date(away_from),
        away_until: date(away_until),
        updated_at: new Date(),
      };
      await tx.booking_settings.upsert({
        where: { creator_id },
        create: { creator_id, ...data },
        update: data,
      });
      await tx.availability_rules.deleteMany({ where: { creator_id } });
      await tx.availability_rules.createMany({
        data: hours.map(({ weekday, from, to }) => ({
          creator_id,
          weekday,
          from_time: from,
          to_time: to,
        })),
      });
    });
    return settingsView(request);
  });

  /** Eigener Kalender, dessen Termine Calls verhindern. Der Worker liest ihn innert einer Minute und dann regelmässig. */
  app.put(
    '/booking-settings/calendar',
    { config, schema: { body: z.strictObject({ url: calendarUrl.nullable() }) } },
    async (request) => {
      const { url } = request.body;
      await editing(request, async (tx, { id: creator_id }) => {
        const data = { calendar_url: url, calendar_checked_at: null, calendar_synced_at: null };
        await tx.booking_settings.upsert({
          where: { creator_id },
          create: { creator_id, ...data },
          update: data,
        });
        await tx.calendar_busy.deleteMany({ where: { creator_id } });
      });
      return settingsView(request);
    },
  );

  /** Neue Adresse, unter der ein Kalender die Termine abonniert. Die bisherige gilt nicht mehr. */
  app.post('/booking-settings/feed', { config }, async (request, reply) => {
    const token = createToken();
    await editing(request, (tx, { id: creator_id }) => {
      const data = { feed_token_hash: hashToken(token) };
      return tx.booking_settings.upsert({
        where: { creator_id },
        create: { creator_id, ...data },
        update: data,
      });
    });
    return reply.code(201).send({ url: `${env.WEB_ORIGIN}/v1/calendars/${token}` });
  });
  app.delete('/booking-settings/feed', { config }, async (request, reply) => {
    await db.booking_settings.updateMany({
      where: { creator_id: requireCreator(request).creatorId },
      data: { feed_token_hash: null },
    });
    return reply.code(204).send();
  });

  /** Wer die Adresse kennt, sieht die Termine: Kalender melden sich nicht an. */
  app.get(
    '/calendars/:calendarToken',
    {
      config: { perMinute: 30 },
      schema: { params: z.object({ calendarToken: z.string().min(20).max(100) }) },
    },
    async (request, reply) => {
      const settings = await db.booking_settings.findUnique({
        where: { feed_token_hash: hashToken(request.params.calendarToken) },
        include: { creators: true },
      });
      if (!settings || settings.creators.status === 'deleted') throw notFound();
      const { creator_id, creators: creator } = settings;
      const recent = { gt: new Date(Date.now() - 30 * DAY) };
      const [calls, sessions, appointments] = await Promise.all([
        db.bookings.findMany({
          where: { creator_id, status: { in: ['booked', 'completed'] }, ends_at: recent },
          include: { users: { select: { display_name: true } } },
          orderBy: { starts_at: 'asc' },
          take: 500,
        }),
        db.group_sessions.findMany({
          where: { creator_id, status: { in: ['published', 'completed'] }, ends_at: recent },
          orderBy: { starts_at: 'asc' },
          take: 500,
        }),
        db.link_bookings.findMany({
          where: { creator_id, canceled_at: null, ends_at: recent },
          orderBy: { starts_at: 'asc' },
          take: 500,
        }),
      ]);
      const events = [
        ...calls.map((call) => ({
          id: call.id,
          title: `${call.title} (${call.users.display_name ?? 'Fan'})`,
          place: `${env.WEB_ORIGIN}/studio/calls/${call.id}`,
          from: call.starts_at,
          to: call.ends_at,
          sequence: calendarSequence(call.planned_at),
        })),
        ...sessions.map((session) => ({
          id: session.id,
          title: session.title,
          place: `${env.WEB_ORIGIN}/studio/calls/gruppen/${session.id}`,
          from: session.starts_at,
          to: session.ends_at,
          sequence: calendarSequence(session.updated_at),
        })),
        ...appointments.map((row) => ({
          id: row.id,
          title: `${row.title} (${row.name})`,
          place: row.place,
          from: row.starts_at,
          to: row.ends_at,
        })),
      ];
      return reply
        .type('text/calendar; charset=utf-8')
        .header('cache-control', 'private, no-store')
        .send(calendarFile(events, creator.name));
    },
  );

  /* Gebuchte Calls */

  app.get(
    '/bookings',
    {
      config,
      schema: {
        querystring: pageQuery.extend({
          as: z.enum(['fan', 'creator']).default('fan'),
          state: z.enum(['open', 'done']).default('open'),
        }),
      },
    },
    async (request) => {
      const { as, state, limit } = request.query;
      const { userId } = requireAuth(request);
      const mine = as === 'creator' ? { creator_id: requireCreator(request).creatorId } : { user_id: userId };
      if (state === 'open') {
        // Der nächste Call zuerst, darum ohne Blättern.
        const rows = await db.bookings.findMany({
          where: { ...mine, status: 'booked' },
          include: callInclude,
          orderBy: [{ starts_at: 'asc' }, { id: 'asc' }],
          take: 200,
        });
        return { items: await callViews(db, env, as, rows, userId), next_cursor: null };
      }
      const { where, ...args } = pageArgs(request.query);
      const rows = await db.bookings.findMany({
        where: { ...where, ...mine, status: { notIn: ['awaiting_payment', 'booked'] } },
        include: callInclude,
        ...args,
      });
      const { items, next_cursor } = page(rows, limit, (row) => row);
      return { items: await callViews(db, env, as, items, userId), next_cursor };
    },
  );

  /** Für alle ausser Fan und Creator gibt es den Call nicht. */
  async function open(request: FastifyRequest, id: string) {
    const auth = requireAuth(request);
    const row = await db.bookings.findFirst({
      where: { id, status: { not: 'awaiting_payment' } },
      include: callInclude,
    });
    const side: Side | null =
      row?.user_id === auth.userId ? 'fan' : row && actsFor(auth, row.creator_id, []) ? 'creator' : null;
    if (!row || !side) throw notFound();
    return { row, side, userId: auth.userId };
  }
  const view = async (request: FastifyRequest, id: string) => {
    const { row, side, userId } = await open(request, id);
    return (await callViews(db, env, side, [row], userId))[0];
  };
  /** Die Änderung steht schon; fällt die Warteschlange aus, fehlt nur die E-Mail. */
  const tell = (request: FastifyRequest, ...jobs: CallEmailJob[]) =>
    Promise.all(jobs.map((job) => sendCallEmail(job))).catch((err) =>
      request.log.error({ err, call: jobs[0]?.id }, 'Call liess sich nicht per E-Mail melden'),
    );

  app.get('/bookings/:callId', { config, schema: { params } }, (request) =>
    view(request, request.params.callId),
  );

  /** Zeiten, auf die der Fan diesen Call verschieben kann. */
  app.get('/bookings/:callId/slots', { config, schema: { params } }, async (request) => {
    const { row, side } = await open(request, request.params.callId);
    if (side !== 'fan') throw notFound();
    const { creator_id, minutes, id } = row;
    const [{ cancelHours }, slots] = await Promise.all([
      callRules(db, creator_id),
      callSlots(db, creator_id, minutes, id),
    ]);
    return {
      slots: slots.filter((slot) => slot.getTime() !== row.starts_at.getTime()),
      cancel_hours: cancelHours,
    };
  });

  app.post(
    '/bookings/:callId/move',
    { config, schema: { params, body: z.strictObject({ start: z.iso.datetime() }) } },
    async (request) => {
      const { callId: id } = request.params;
      const { row, side, userId } = await open(request, id);
      if (side !== 'fan') throw notFound();
      await rateLimit(redis, `call-move:${userId}`, 20, 3600);
      await db
        .$transaction(async (tx) => {
          await lockCalendar(tx, row.creator_id);
          const now = await tx.bookings.findUniqueOrThrow({ where: { id }, include: callInclude });
          if (now.status !== 'booked') throw closed();
          if (!fanMay(now).move) throw new Problem(409, 'too_late', 'Verschieben geht nicht mehr');
          if (!(await moveBooking(tx, now, new Date(request.body.start), !now.move_asked_at))) throw closed();
        })
        .catch((err) => {
          throw err instanceof SlotTaken ? slotTaken() : err;
        });
      await tell(request, ...callEmails(id, 'moved'));
      return view(request, id);
    },
  );

  /** Der Creator kann nicht und bittet den Fan um eine andere Zeit. Der Fan darf stattdessen kostenlos absagen. */
  app.post(
    '/bookings/:callId/ask-to-move',
    { config, schema: { params, body: z.strictObject({ note: optionalText(500) }) } },
    async (request) => {
      const { callId: id } = request.params;
      if ((await open(request, id)).side !== 'creator') throw notFound();
      const { count } = await db.bookings.updateMany({
        where: { id, status: 'booked', move_asked_at: null, starts_at: { gt: new Date() } },
        data: { move_asked_at: new Date(), note: request.body.note },
      });
      if (!count) throw closed();
      await tell(request, { id, to: 'fan', event: 'move_asked' });
      return view(request, id);
    },
  );

  /** Absage mit ganzer Erstattung: Fans bis zu ihrer Frist, Creator bis zum Beginn. */
  app.post(
    '/bookings/:callId/cancel',
    { config, schema: { params, body: z.strictObject({ note: optionalText(500) }) } },
    async (request) => {
      const { callId: id } = request.params;
      const { row, side, userId } = await open(request, id);
      if (row.status !== 'booked') throw closed();
      if (side === 'fan' && !fanMay(row).cancel)
        throw new Problem(409, 'too_late', 'Kostenlos absagen geht nicht mehr');
      const { note } = request.body;
      const done = await db.$transaction((tx) =>
        closeBooking(tx, id, {
          from: 'booked',
          status: 'canceled',
          ahead: true,
          by: side,
          note,
          initiatedBy: userId,
        }),
      );
      if (!done) throw closed();
      await tell(request, { id, to: side === 'fan' ? 'creator' : 'fan', event: 'canceled' });
      return view(request, id);
    },
  );
}
