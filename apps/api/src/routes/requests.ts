import { PRICE_MAX, PRICE_MIN } from '@aera/core/onboarding';
import { notifyUsers } from '@aera/core/realtime';
import type { RequestEmailJob } from '@aera/core/queues';
import { FIELDS_MAX, REQUEST_KINDS, REQUEST_TYPES_MAX, requestField } from '@aera/core/requests';
import type { DbLike } from '@aera/db';
import { answerPaidMessages } from '@aera/db/inbox';
import { closeRequest, finishDelivery, startDelivery } from '@aera/db/requests';
import { creatorUsers } from '@aera/db/team';
import type { FastifyRequest } from 'fastify';
import { z } from 'zod';
import { editing } from '../lib/creators';
import {
  addMessage,
  messageContent,
  requireMessageFiles,
  requirePaidContact,
  requireReachable,
  type Side,
} from '../lib/inbox';
import { page, pageArgs, pageQuery } from '../lib/pagination';
import { invalidField, notFound, Problem } from '../lib/problem';
import { rateLimit } from '../lib/rate-limit';
import { offerView, requestInclude, requestViews, typeInclude } from '../lib/requests';
import { actsFor, requireAuth, requireCreator } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const typeParams = z.object({ requestTypeId: z.uuid() });
const params = z.object({ wishRequestId: z.uuid() });
/** Mehrzeiliger Text. Postgres speichert kein Nullzeichen. */
const optionalText = (max: number) =>
  z
    .string()
    .transform((v) => v.replaceAll('\0', '').trim())
    .pipe(z.string().max(max))
    .transform((v) => v || null)
    .nullable()
    .default(null);
const typeBody = z.strictObject({
  kind: z.enum(REQUEST_KINDS),
  title: z.string().trim().min(1).max(80),
  description: optionalText(600),
  delivery_days: z.number().int().min(1).max(30),
  fields: z
    .array(requestField)
    .max(FIELDS_MAX)
    .refine((list) => new Set(list.map((f) => f.id)).size === list.length, 'Jede Kennung einmal'),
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

const ACTIVE = ['open', 'accepted', 'delivering'];
const changed = () => new Problem(409, 'request_closed', 'Diese Anfrage ist schon erledigt');

/** Wunsch-Anfragen (D-6): Angebote des Creators und was Fans daraus gekauft haben. Verkauft werden sie in der Kasse. */
export async function requestRoutes(app: App) {
  const { db, env, redis, sendRequestEmail, sendMessageEmail, sendPush } = app.ctx;
  /** Was angeboten wird, bestimmt der Inhaber. Bearbeiten darf auch das Team im Postfach (ST-9). */
  const config = { access: 'user' } as const;
  const shared = { access: 'user' as const, team: ['inbox' as const] };

  const typeView = (row: Parameters<typeof offerView>[0]) => ({ ...offerView(row), status: row.status });

  app.get('/request-types', { config }, async (request) => {
    const rows = await db.request_types.findMany({
      where: { creator_id: requireCreator(request).creatorId, status: { not: 'archived' } },
      include: typeInclude,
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
        const { count } = await tx.request_types.updateMany({
          where: { id, creator_id, status: { not: 'archived' } },
          data: { ...data, status, updated_at: new Date() },
        });
        if (!count) throw notFound();
        await tx.request_type_prices.deleteMany({ where: { request_type_id: id } });
      } else if (
        (await tx.request_types.count({ where: { creator_id, status: { not: 'archived' } } })) >=
        REQUEST_TYPES_MAX
      ) {
        throw new Problem(409, 'limit_reached', `Höchstens ${REQUEST_TYPES_MAX} Angebote`);
      }
      const request_type_id =
        id ?? (await tx.request_types.create({ data: { ...data, status, creator_id } })).id;
      await tx.request_type_prices.createMany({
        data: prices.map((price) => ({ ...price, creator_id, request_type_id })),
      });
      return typeView(
        await tx.request_types.findUniqueOrThrow({ where: { id: request_type_id }, include: typeInclude }),
      );
    });

  app.post('/request-types', { config, schema: { body: typeBody } }, async (request, reply) =>
    reply.code(201).send(await save(request, request.body)),
  );
  app.put(
    '/request-types/:requestTypeId',
    { config, schema: { params: typeParams, body: typeBody } },
    (request) => save(request, request.body, request.params.requestTypeId),
  );

  /** Verkaufte Angebote bleiben für ihre Anfragen stehen, nur unsichtbar. */
  app.delete(
    '/request-types/:requestTypeId',
    { config, schema: { params: typeParams } },
    async (request, reply) => {
      const { requestTypeId: id } = request.params;
      await editing(request, async (tx, { id: creator_id }) => {
        const where = { id, creator_id, status: { not: 'archived' } };
        if (!(await tx.request_types.count({ where }))) throw notFound();
        if (await tx.requests.count({ where: { request_type_id: id } }))
          await tx.request_types.update({
            where: { id },
            data: { status: 'archived', updated_at: new Date() },
          });
        else await tx.request_types.delete({ where: { id } });
      });
      return reply.code(204).send();
    },
  );

  app.get(
    '/requests',
    {
      config: shared,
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
        // Die nächste Frist zuerst, darum ohne Blättern.
        const rows = await db.requests.findMany({
          where: { ...mine, status: { in: ACTIVE } },
          include: requestInclude,
          orderBy: [{ due_at: 'asc' }, { id: 'asc' }],
          take: 200,
        });
        return { items: await requestViews(db, env, as, rows, userId), next_cursor: null };
      }
      const { where, ...args } = pageArgs(request.query);
      const rows = await db.requests.findMany({
        where: { ...where, ...mine, status: { notIn: ['awaiting_payment', ...ACTIVE] } },
        include: requestInclude,
        ...args,
      });
      const { items, next_cursor } = page(rows, limit, (row) => row);
      return { items: await requestViews(db, env, as, items, userId), next_cursor };
    },
  );

  /** Für alle ausser Fan, Creator und dessen Team im Postfach gibt es die Anfrage nicht. */
  async function open(request: FastifyRequest, id: string) {
    const auth = requireAuth(request);
    const row = await db.requests.findFirst({
      where: { id, status: { not: 'awaiting_payment' } },
      include: { ...requestInclude, conversations: true },
    });
    const side: Side | null =
      row?.user_id === auth.userId
        ? 'fan'
        : row && actsFor(auth, row.creator_id, ['inbox'])
          ? 'creator'
          : null;
    if (!row || !side) throw notFound();
    return { row, side, userId: auth.userId };
  }
  const view = async (request: FastifyRequest, id: string) => {
    const { row, side, userId } = await open(request, id);
    return (await requestViews(db, env, side, [row], userId))[0];
  };
  /** Die Änderung steht schon; fällt die Warteschlange aus, fehlt nur die E-Mail. */
  const tell = (request: FastifyRequest, job: RequestEmailJob) =>
    sendRequestEmail(job).catch((err) =>
      request.log.error({ err, request: job.id }, 'Anfrage liess sich nicht per E-Mail melden'),
    );

  app.get('/requests/:wishRequestId', { config: shared, schema: { params } }, (request) =>
    view(request, request.params.wishRequestId),
  );

  app.post('/requests/:wishRequestId/accept', { config: shared, schema: { params } }, async (request) => {
    const { wishRequestId: id } = request.params;
    const { side } = await open(request, id);
    if (side !== 'creator') throw notFound();
    const { count } = await db.requests.updateMany({
      where: { id, status: 'open', decide_by: { gt: new Date() } },
      // Für die Lieferfrist gibt es eine eigene Erinnerung.
      data: { status: 'accepted', reminded_at: null },
    });
    if (!count) throw changed();
    await tell(request, { id, event: 'accepted' });
    return view(request, id);
  });

  const close = async (tx: DbLike, id: string, options: Parameters<typeof closeRequest>[2]) => {
    if (!(await closeRequest(tx, id, options))) throw changed();
  };

  /** Absage des Creators, auch noch nach der Zusage. Der Fan bekommt alles zurück. */
  app.post(
    '/requests/:wishRequestId/decline',
    { config: shared, schema: { params, body: z.strictObject({ note: optionalText(500) }) } },
    async (request) => {
      const { wishRequestId: id } = request.params;
      const { side, userId } = await open(request, id);
      if (side !== 'creator') throw notFound();
      const { note } = request.body;
      await db.$transaction((tx) =>
        close(tx, id, { from: ['open', 'accepted'], status: 'declined', note, initiatedBy: userId }),
      );
      await tell(request, { id, event: 'declined' });
      return view(request, id);
    },
  );

  /** Der Fan zieht zurück, solange der Creator nicht zugesagt hat. */
  app.post('/requests/:wishRequestId/cancel', { config, schema: { params } }, async (request) => {
    const { wishRequestId: id } = request.params;
    const { side, userId } = await open(request, id);
    if (side !== 'fan') throw notFound();
    await db.$transaction((tx) => close(tx, id, { from: ['open'], status: 'canceled', initiatedBy: userId }));
    await tell(request, { id, event: 'canceled' });
    return view(request, id);
  });

  /** Lieferung als Nachricht im Gespräch. Ein Video darf dabei noch umgewandelt werden. */
  app.post(
    '/requests/:wishRequestId/deliver',
    { config: shared, schema: { params, body: messageContent({}) } },
    async (request) => {
      const { wishRequestId: id } = request.params;
      const { row, side, userId } = await open(request, id);
      if (side !== 'creator') throw notFound();
      const { body = null, media_ids: mediaIds, unlock_price } = request.body;
      if (unlock_price) throw invalidField('unlock_price', 'unsupported', 'Die Lieferung ist schon bezahlt');
      const { creators: creator, conversations: conversation } = row;
      await requireReachable(db, creator, conversation);
      const preparing = await requireMessageFiles(db, { creator_id: creator.id }, mediaIds);
      await rateLimit(redis, `message:${userId}`, 60, 60);
      const message = await db.$transaction(async (tx) => {
        const added = await addMessage(tx, {
          conversation,
          side,
          userId,
          body,
          mediaIds,
          preparing,
        });
        if (!(await startDelivery(tx, id, added.id))) throw changed();
        if (!preparing) {
          await finishDelivery(tx, added.id);
          await answerPaidMessages(tx, conversation.id, added.id);
        }
        return added;
      });
      const staff = await creatorUsers(db, creator, 'inbox');
      await notifyUsers(redis, preparing ? staff : [...staff, row.user_id], {
        type: 'message',
        conversation_id: conversation.id,
      });
      if (!preparing)
        await Promise.all([
          sendMessageEmail({ id: message.id }),
          sendPush({ kind: 'message', id: message.id }),
        ]).catch((err) => request.log.error({ err, message: message.id }, 'Lieferung nicht gemeldet'));
      return view(request, id);
    },
  );
}
