import { notifyUsers, userChannel } from '@aera/core/realtime';
import type { creators } from '@aera/db';
import { answerPaidMessages } from '@aera/db/inbox';
import { z } from 'zod';
import {
  addMessage,
  conversationRows,
  conversationViews,
  delivered,
  findConversation,
  inboxFilter,
  inboxSettings,
  messageInclude,
  messageText as text,
  messageView,
  openConversation,
  paidMessageOffer,
  writingNotAllowed,
  writingRules,
  type Side,
} from '../lib/inbox';
import { pageQuery } from '../lib/pagination';
import { invalidField, notFound, Problem } from '../lib/problem';
import { rateLimit } from '../lib/rate-limit';
import { timeCursor, timeCursorOf } from '../lib/time-cursor';
import { requireOwnOrigin } from '../plugins/realtime';
import { requireAuth, requireCreator, type Auth } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const params = z.object({ conversationId: z.uuid() });

function readCursor(cursor: string | undefined) {
  if (cursor === undefined) return undefined;
  const result = timeCursor.safeParse(cursor);
  if (!result.success) throw new Problem(400, 'bad_request', 'Cursor ist ungültig');
  return result.data;
}

/** Postfach zwischen Creator und Fan (D-1). Beide Seiten nutzen dieselben Routen. */
export async function conversationRoutes(app: App) {
  const { db, env, redis } = app.ctx;

  const view = async (auth: Auth, side: Side, id: string) => {
    const [conversation] = await conversationViews(
      db,
      env,
      auth,
      await conversationRows(db, auth, side, { id, take: 1 }),
    );
    if (!conversation) throw notFound();
    return conversation;
  };
  const notify = (creator: creators, fanId: string, conversation_id: string) =>
    notifyUsers(redis, [creator.owner_user_id, fanId], { type: 'message', conversation_id });

  app.get(
    '/realtime',
    { config: { access: 'user' }, preValidation: requireOwnOrigin, websocket: true },
    (socket, request) => {
      void app.relay(socket, [userChannel(requireAuth(request).userId)], (message) => socket.send(message));
    },
  );

  app.get(
    '/creators/:handle/contact',
    { schema: { params: z.object({ handle: z.string().max(60) }) } },
    async (request) => {
      const userId = request.auth?.userId ?? null;
      const creator = await db.creators.findUnique({ where: { handle: request.params.handle } });
      const conversation = creator && userId ? await findConversation(db, creator.id, userId) : null;
      if (!creator || creator.status === 'deleted') throw notFound();
      if (creator.status !== 'published' && !conversation) throw notFound();
      const [rules, offer, settings] = await Promise.all([
        writingRules(db, creator, userId),
        paidMessageOffer(db, creator),
        inboxSettings(db, creator.id),
      ]);
      const paid = conversation?.blocked_at || creator.owner_user_id === userId ? null : offer;
      return {
        ...rules,
        conversation_id: conversation?.last_message_at ? conversation.id : null,
        paid_messages_enabled: paid !== null,
        prices: paid?.prices ?? [],
        reply_deadline_days: settings.reply_deadline_days,
      };
    },
  );

  app.get(
    '/conversations',
    {
      config: { access: 'user' },
      schema: {
        querystring: pageQuery.extend({
          as: z.enum(['fan', 'creator']).default('fan'),
          filter: inboxFilter.default('all'),
        }),
      },
    },
    async (request) => {
      const { as, filter, limit, cursor } = request.query;
      const auth = as === 'creator' ? requireCreator(request) : requireAuth(request);
      const rows = await conversationRows(db, auth, as, {
        filter,
        before: readCursor(cursor),
        take: limit + 1,
      });
      const shown = rows.slice(0, limit);
      const last = rows.length > limit ? shown.at(-1) : undefined;
      return {
        items: await conversationViews(db, env, auth, shown),
        next_cursor: last ? timeCursorOf(last.last_message_at, last.id) : null,
      };
    },
  );

  app.post(
    '/conversations',
    {
      config: { access: 'user' },
      schema: { body: z.strictObject({ creator_id: z.uuid(), body: text }) },
    },
    async (request, reply) => {
      const auth = requireAuth(request);
      const { creator_id, body } = request.body;
      const creator = await db.creators.findUnique({ where: { id: creator_id } });
      if (!creator || creator.status === 'deleted') throw notFound();
      if (!(await writingRules(db, creator, auth.userId)).can_write_free) throw writingNotAllowed();
      // Bremst Werbung an viele Creator auf einmal.
      await rateLimit(redis, `conversation:${auth.userId}`, 20, 3600);
      const id = await db.$transaction(async (tx) => {
        const key = { creator_id, user_id: auth.userId };
        const conversation = await tx.conversations.upsert({
          where: { creator_id_user_id: key },
          create: key,
          update: {},
        });
        await addMessage(tx, { conversation, side: 'fan', userId: auth.userId, body });
        return conversation.id;
      });
      await notify(creator, auth.userId, id);
      return reply.code(201).send(await view(auth, 'fan', id));
    },
  );

  app.get(
    '/conversations/:conversationId',
    { config: { access: 'user' }, schema: { params } },
    async (request) => {
      const auth = requireAuth(request);
      const { conversation, side } = await openConversation(db, auth, request.params.conversationId);
      return view(auth, side, conversation.id);
    },
  );

  app.get(
    '/conversations/:conversationId/messages',
    { config: { access: 'user' }, schema: { params, querystring: pageQuery } },
    async (request) => {
      const { limit, cursor } = request.query;
      const { conversation } = await openConversation(
        db,
        requireAuth(request),
        request.params.conversationId,
      );
      const before = readCursor(cursor);
      const rows = await db.messages.findMany({
        where: {
          conversation_id: conversation.id,
          ...delivered,
          ...(before && {
            OR: [{ created_at: { lt: before[0] } }, { created_at: before[0], id: { lt: before[1] } }],
          }),
        },
        include: messageInclude,
        orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
        take: limit + 1,
      });
      const shown = rows.slice(0, limit);
      const last = rows.length > limit ? shown.at(-1) : undefined;
      return {
        items: shown.map(messageView),
        next_cursor: last ? timeCursorOf(last.created_at, last.id) : null,
      };
    },
  );

  app.post(
    '/conversations/:conversationId/messages',
    {
      config: { access: 'user' },
      schema: {
        params,
        // Anhänge und ihr Preis kommen mit den bezahlten Anhängen (D-3).
        body: z.strictObject({ body: text, reply_to_id: z.uuid().optional() }),
      },
    },
    async (request, reply) => {
      const auth = requireAuth(request);
      const { conversation, creator, side } = await openConversation(db, auth, request.params.conversationId);
      const { body, reply_to_id: replyTo } = request.body;
      if (side === 'fan') {
        if (!(await writingRules(db, creator, auth.userId)).can_write_free) throw writingNotAllowed();
      } else {
        if (creator.status === 'suspended') {
          throw new Problem(403, 'creator_suspended', 'Diese Seite ist gesperrt');
        }
        if (conversation.blocked_at) {
          throw new Problem(409, 'conversation_blocked', 'Zuerst muss die Sperre weg');
        }
        const reachable = await db.users.count({ where: { id: conversation.user_id, status: 'active' } });
        if (!reachable) throw new Problem(409, 'recipient_unavailable', 'Dieses Konto gibt es nicht mehr');
      }
      if (
        replyTo &&
        !(await db.messages.count({
          where: { id: replyTo, conversation_id: conversation.id, ...delivered },
        }))
      ) {
        throw invalidField('reply_to_id', 'not_found', 'Diese Nachricht gibt es nicht');
      }
      await rateLimit(redis, `message:${auth.userId}`, 60, 60);
      const message = await db.$transaction(async (tx) => {
        const added = await addMessage(tx, { conversation, side, userId: auth.userId, body, replyTo });
        if (side === 'creator') await answerPaidMessages(tx, conversation.id, added.id);
        return added;
      });
      await notify(creator, conversation.user_id, conversation.id);
      return reply.code(201).send(messageView(message));
    },
  );

  app.post(
    '/conversations/:conversationId/read',
    { config: { access: 'user' }, schema: { params } },
    async (request, reply) => {
      const { conversation, side } = await openConversation(
        db,
        requireAuth(request),
        request.params.conversationId,
      );
      const now = new Date();
      await db.conversations.update({
        where: { id: conversation.id },
        data: side === 'creator' ? { creator_read_at: now } : { user_read_at: now },
      });
      return reply.code(204).send();
    },
  );

  for (const [method, blocked] of [
    ['PUT', true],
    ['DELETE', false],
  ] as const) {
    app.route({
      method,
      url: '/conversations/:conversationId/block',
      config: { access: 'user' },
      schema: { params },
      handler: async (request, reply) => {
        const { count } = await db.conversations.updateMany({
          where: { id: request.params.conversationId, creator_id: requireCreator(request).creatorId },
          data: { blocked_at: blocked ? new Date() : null },
        });
        if (!count) throw notFound();
        return reply.code(204).send();
      },
    });
  }
}
