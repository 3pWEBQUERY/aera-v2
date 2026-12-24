import { CANCEL_HOURS } from '@aera/core/calls';
import {
  SEATS_MAX,
  SEATS_MIN,
  SESSION_AHEAD_DAYS,
  SESSION_MINUTES,
  SESSIONS_MAX,
} from '@aera/core/group-sessions';
import { PRICE_MAX, PRICE_MIN } from '@aera/core/onboarding';
import type { SessionEmailJob } from '@aera/core/queues';
import type { DbLike } from '@aera/db';
import { appointments, lockCalendar } from '@aera/db/bookings';
import { cancelSession, closeSeat, lockSession, seatsTaken } from '@aera/db/group-sessions';
import type { FastifyRequest } from 'fastify';
import { z } from 'zod';
import { editing, paidOffersVisible } from '../lib/creators';
import { mayLeave, sessionInclude, sessionViews, type SessionRow } from '../lib/group-sessions';
import { requirePaidContact, type Side } from '../lib/inbox';
import { page, pageArgs, pageQuery } from '../lib/pagination';
import { invalidField, notFound, Problem } from '../lib/problem';
import { actsFor, requireAuth, requireCreator } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const DAY = 24 * 3600 * 1000;
const params = z.object({ sessionId: z.uuid() });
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

const sessionBody = z.strictObject({
  title: z.string().trim().min(1).max(80),
  description: optionalText(1000),
  starts_at: z.iso.datetime(),
  minutes: oneOf(SESSION_MINUTES),
  seats: z.number().int().min(SEATS_MIN).max(SEATS_MAX),
  cancel_hours: oneOf(CANCEL_HOURS),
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

const closed = () => new Problem(409, 'session_closed', 'Diese Session ist vorbei oder schon abgesagt');
const sold = () => new Problem(409, 'session_sold', 'Es sind schon Plätze verkauft');

/** Gruppen-Sessions mit Platzlimit (D-8). Verkauft werden die Plätze in der Kasse. */
export async function groupSessionRoutes(app: App) {
  const { db, env, sendSessionEmail } = app.ctx;
  const config = { access: 'user' } as const;

  const viewOf = async (tx: DbLike, row: SessionRow, side: Side, userId: string | undefined) =>
    (await sessionViews(tx, env, side, [row], userId))[0]!;
  /** Die Änderung steht schon; fällt die Warteschlange aus, fehlt nur die E-Mail. */
  const tell = (request: FastifyRequest, jobs: SessionEmailJob[]) =>
    Promise.all(jobs.map((job) => sendSessionEmail(job))).catch((err) =>
      request.log.error({ err, session: jobs[0]?.id }, 'Session liess sich nicht per E-Mail melden'),
    );

  const save = (request: FastifyRequest, given: z.infer<typeof sessionBody>, id?: string) =>
    editing(request, async (tx, creator, auth) => {
      const { prices, published, minutes, starts_at: start, ...data } = given;
      const creator_id = creator.id;
      const now = new Date();
      const starts_at = new Date(start);
      const times = { starts_at, ends_at: new Date(starts_at.getTime() + minutes * 60_000) };
      const before = id ? await lockSession(tx, id) : null;
      if (id && before?.creator_id !== creator_id) throw notFound();
      if (before && !['draft', 'published'].includes(before.status)) throw closed();
      if (before?.status === 'published' && before.starts_at <= now) throw closed();
      const taken = (id && (await seatsTaken(tx, [id])).get(id)) || 0;
      if (taken) {
        // Wer bezahlt hat, hat diese Zeit gebucht. Passt sie nicht mehr, bleibt die Absage.
        const moved =
          before!.starts_at.getTime() !== times.starts_at.getTime() ||
          before!.ends_at.getTime() !== times.ends_at.getTime();
        if (moved || !published) throw sold();
        if (data.seats < taken)
          throw invalidField('seats', 'too_small', `Schon ${taken} Plätze sind vergeben`);
      }
      if (published) {
        await requirePaidContact(tx, creator);
        if (!prices.length) throw invalidField('prices', 'required', 'Der Preis fehlt');
        if (starts_at <= now) throw invalidField('starts_at', 'too_small', 'Die Zeit ist schon vorbei');
        if (starts_at.getTime() > now.getTime() + SESSION_AHEAD_DAYS * DAY)
          throw invalidField('starts_at', 'too_big', 'Das liegt mehr als ein Jahr in der Zukunft');
        // Bezahlte Calls und Termine belegen dieselbe Person.
        await lockCalendar(tx, creator_id);
        const busy = await appointments(tx, creator_id, { session: id });
        if (busy.some((b) => b.starts_at < times.ends_at && b.ends_at > times.starts_at))
          throw new Problem(409, 'calendar_busy', 'Zu dieser Zeit hast du schon einen Termin');
      }
      if (!id) {
        const open = await tx.group_sessions.count({
          where: { creator_id, status: { in: ['draft', 'published'] } },
        });
        if (open >= SESSIONS_MAX)
          throw new Problem(409, 'limit_reached', `Höchstens ${SESSIONS_MAX} Sessions`);
      }
      const values = { ...data, ...times, status: published ? 'published' : 'draft', updated_at: now };
      const { id: session_id } = id
        ? await tx.group_sessions.update({ where: { id }, data: values })
        : await tx.group_sessions.create({ data: { ...values, creator_id } });
      await tx.group_session_prices.deleteMany({ where: { session_id } });
      await tx.group_session_prices.createMany({
        data: prices.map((price) => ({ ...price, creator_id, session_id })),
      });
      const row = await tx.group_sessions.findUniqueOrThrow({
        where: { id: session_id },
        include: sessionInclude,
      });
      return viewOf(tx, row, 'creator', auth.userId);
    });

  app.post('/group-sessions', { config, schema: { body: sessionBody } }, async (request, reply) =>
    reply.code(201).send(await save(request, request.body)),
  );
  app.put('/group-sessions/:sessionId', { config, schema: { params, body: sessionBody } }, (request) =>
    save(request, request.body, request.params.sessionId),
  );

  /** Nur ohne verkaufte Plätze; sonst gibt es die Absage. */
  app.delete('/group-sessions/:sessionId', { config, schema: { params } }, async (request, reply) => {
    const { sessionId: id } = request.params;
    await editing(request, async (tx, { id: creator_id }) => {
      const row = await lockSession(tx, id);
      if (row?.creator_id !== creator_id) throw notFound();
      if (!['draft', 'published'].includes(row.status)) throw closed();
      if ((await seatsTaken(tx, [id])).get(id)) throw sold();
      // Abgesagte Plätze brauchen ihre Session noch.
      if (await tx.group_seats.count({ where: { session_id: id } }))
        await tx.group_sessions.update({
          where: { id },
          data: { status: 'canceled', closed_at: new Date() },
        });
      else await tx.group_sessions.delete({ where: { id } });
    });
    return reply.code(204).send();
  });

  app.get(
    '/group-sessions',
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
      if (as === 'creator') {
        const { creatorId: creator_id } = requireCreator(request);
        const open = { in: ['draft', 'published'] };
        if (state === 'open') {
          const rows = await db.group_sessions.findMany({
            where: { creator_id, status: open },
            include: sessionInclude,
            orderBy: [{ starts_at: 'asc' }, { id: 'asc' }],
            take: 200,
          });
          return { items: await sessionViews(db, env, as, rows, userId), next_cursor: null };
        }
        const { where, ...args } = pageArgs(request.query);
        const rows = await db.group_sessions.findMany({
          where: { ...where, creator_id, status: { notIn: open.in } },
          include: sessionInclude,
          ...args,
        });
        const { items, next_cursor } = page(rows, limit, (row) => row);
        return { items: await sessionViews(db, env, as, items, userId), next_cursor };
      }
      // Fans blättern über ihre Plätze. Je Session zählt der neuste, darum fehlt eine frühere Absage in der Liste.
      const { where, ...args } = pageArgs(request.query);
      const include = { group_sessions: { include: sessionInclude } };
      const seats =
        state === 'open'
          ? await db.group_seats.findMany({
              where: { user_id: userId, status: 'booked' },
              include,
              orderBy: { group_sessions: { starts_at: 'asc' } },
              take: 200,
            })
          : await db.group_seats.findMany({
              where: {
                ...where,
                user_id: userId,
                status: { notIn: ['awaiting_payment', 'booked'] },
                group_sessions: { group_seats: { none: { user_id: userId, status: 'booked' } } },
              },
              include,
              ...args,
            });
      const { items, next_cursor } =
        state === 'open' ? { items: seats, next_cursor: null } : page(seats, limit, (row) => row);
      const rows = [...new Map(items.map((seat) => [seat.session_id, seat.group_sessions])).values()];
      return { items: await sessionViews(db, env, as, rows, userId), next_cursor };
    },
  );

  /** Eine Session steht allen offen, solange die Seite sie anbietet; danach nur noch jenen, die dabei sind. */
  app.get(
    '/group-sessions/:sessionId',
    { config: { perMinute: 120 }, schema: { params } },
    async (request) => {
      const row = await db.group_sessions.findUnique({
        where: { id: request.params.sessionId },
        include: sessionInclude,
      });
      if (!row) throw notFound();
      const { auth } = request;
      if (actsFor(auth, row.creator_id, [])) return viewOf(db, row, 'creator', auth!.userId);
      const view = await viewOf(db, row, 'fan', auth?.userId);
      const shown =
        row.status === 'published' &&
        row.creators.status === 'published' &&
        (await paidOffersVisible(db, row.creator_id));
      if (!view.seat && !shown) throw notFound();
      return view;
    },
  );

  async function requireOwn(request: FastifyRequest, id: string) {
    const { creatorId: creator_id } = requireCreator(request);
    const row = await db.group_sessions.findFirst({ where: { id, creator_id }, include: sessionInclude });
    if (!row) throw notFound();
    return row;
  }

  /** Wer einen Platz hat oder hatte, für den Creator. */
  app.get('/group-sessions/:sessionId/seats', { config, schema: { params } }, async (request) => {
    const { id } = await requireOwn(request, request.params.sessionId);
    const rows = await db.group_seats.findMany({
      where: { session_id: id, status: { not: 'awaiting_payment' } },
      include: { users: { select: { id: true, display_name: true } } },
      orderBy: { id: 'asc' },
      take: 500,
    });
    return {
      items: rows.map((row) => ({
        id: row.id,
        fan: { user_id: row.users.id, display_name: row.users.display_name },
        status: row.status === 'taken' ? 'canceled' : row.status,
        joined: row.joined_at !== null,
        booked_at: row.booked_at,
      })),
    };
  });

  /** Absage der ganzen Session: Alle bekommen ihr Geld zurück. */
  app.post(
    '/group-sessions/:sessionId/cancel',
    { config, schema: { params, body: z.strictObject({ note: optionalText(500) }) } },
    async (request) => {
      const { id } = await requireOwn(request, request.params.sessionId);
      const { userId } = requireAuth(request);
      const seats = await db.$transaction(
        (tx) => cancelSession(tx, id, { note: request.body.note, initiatedBy: userId }),
        { timeout: 20_000 },
      );
      if (!seats) throw closed();
      await tell(
        request,
        seats.map((seat_id) => ({ id, seat_id, to: 'fan', event: 'canceled' })),
      );
      return viewOf(db, await requireOwn(request, id), 'creator', userId);
    },
  );

  /** Der Fan gibt seinen Platz rechtzeitig auf und bekommt sein Geld zurück. */
  app.post('/group-sessions/:sessionId/leave', { config, schema: { params } }, async (request) => {
    const { sessionId: id } = request.params;
    const { userId } = requireAuth(request);
    const seat = await db.group_seats.findFirst({
      where: { session_id: id, user_id: userId, status: { not: 'awaiting_payment' } },
      include: { group_sessions: true },
      orderBy: { id: 'desc' },
    });
    if (!seat) throw notFound();
    if (seat.status !== 'booked') throw closed();
    if (!mayLeave(seat, seat.group_sessions))
      throw new Problem(409, 'too_late', 'Kostenlos absagen geht nicht mehr');
    const done = await db.$transaction((tx) =>
      closeSeat(tx, seat.id, { from: 'booked', status: 'canceled', by: 'fan', initiatedBy: userId }),
    );
    if (!done) throw closed();
    await tell(request, [{ id, seat_id: seat.id, to: 'creator', event: 'left' }]);
    const row = await db.group_sessions.findUniqueOrThrow({ where: { id }, include: sessionInclude });
    return viewOf(db, row, 'fan', userId);
  });
}
