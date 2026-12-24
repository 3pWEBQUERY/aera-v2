import { ATTACHMENTS_MAX, MESSAGE_REACTIONS } from '@aera/core/inbox';
import { PRICE_MAX, PRICE_MIN } from '@aera/core/onboarding';
import { notifyUsers, userChannel } from '@aera/core/realtime';
import type { creators, DbLike } from '@aera/db';
import { answerPaidMessages, discardPrepared } from '@aera/db/inbox';
import type { FastifyRequest } from 'fastify';
import { z } from 'zod';
import {
  addMessage,
  conversationRows,
  conversationViews,
  delivered,
  fanMayAttach,
  findConversation,
  inboxFilter,
  inboxSettings,
  messageInclude,
  messageText as text,
  messageViews,
  openConversation,
  paidMessageOffer,
  visibleTo,
  attachmentsNotAllowed,
  writingNotAllowed,
  writingRules,
  type Side,
} from '../lib/inbox';
import { pageQuery } from '../lib/pagination';
import { invalidField, notFound, Problem } from '../lib/problem';
import { paidOffersVisible } from '../lib/creators';
import { isMinor } from '../lib/birth-date';
import { fanDetail } from '../lib/members';
import { rateLimit } from '../lib/rate-limit';
import { timeCursor, timeCursorOf } from '../lib/time-cursor';
import { requireOwnOrigin } from '../plugins/realtime';
import { requireAuth, requireCreator, type Auth } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const params = z.object({ conversationId: z.uuid() });
const messageBody = z
  .strictObject({
    body: text.optional(),
    reply_to_id: z.uuid().optional(),
    media_ids: z
      .array(z.uuid())
      .max(ATTACHMENTS_MAX)
      .refine((ids) => new Set(ids).size === ids.length, 'Jeder Anhang einmal')
      .default([]),
    unlock_price: z
      .strictObject({
        currency: z.enum(['CHF', 'EUR', 'USD']),
        amount_minor: z.number().int().min(PRICE_MIN).max(PRICE_MAX),
      })
      .optional(),
  })
  .refine((m) => m.body || m.media_ids.length, { path: ['body'], message: 'Die Nachricht ist leer' })
  .refine((m) => !m.unlock_price || m.media_ids.length, {
    path: ['unlock_price'],
    message: 'Ein Preis gehört zu einem Anhang',
  });

function readCursor(cursor: string | undefined) {
  if (cursor === undefined) return undefined;
  const result = timeCursor.safeParse(cursor);
  if (!result.success) throw new Problem(400, 'bad_request', 'Cursor ist ungültig');
  return result.data;
}

/** Unter 18 gibt es keinen bezahlten Direktkontakt (ON-9), und ohne Auszahlung könnte niemand bezahlen. */
async function requirePaidContact(db: DbLike, creator: creators) {
  const owner = await db.users.findUniqueOrThrow({ where: { id: creator.owner_user_id } });
  if (isMinor(owner.birth_date)) {
    throw new Problem(403, 'age_restricted', 'Bezahlte Anhänge gibt es erst ab 18 Jahren');
  }
  if (!(await paidOffersVisible(db, creator.id))) {
    throw new Problem(409, 'payout_missing', 'Zuerst muss die Auszahlung eingerichtet sein');
  }
}

/** Postfach zwischen Creator und Fan (D-1). Beide Seiten nutzen dieselben Routen. */
export async function conversationRoutes(app: App) {
  const { db, env, redis, sendMessageEmail } = app.ctx;

  /** Hinweis per E-Mail an die andere Seite. Die Nachricht steht schon; fällt die Warteschlange aus, fehlt nur er. */
  const tell = (request: FastifyRequest, id: string) =>
    sendMessageEmail({ id }).catch((err) =>
      request.log.error({ err, message: id }, 'Nachricht liess sich nicht per E-Mail melden'),
    );

  const view = async (auth: Auth, side: Side, id: string) => {
    const [conversation] = await conversationViews(
      db,
      env,
      auth,
      side,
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
        can_attach: conversation && userId ? await fanMayAttach(db, creator, conversation.id, userId) : false,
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
        items: await conversationViews(db, env, auth, as, shown),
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
      const { id, message_id } = await db.$transaction(async (tx) => {
        const key = { creator_id, user_id: auth.userId };
        const conversation = await tx.conversations.upsert({
          where: { creator_id_user_id: key },
          create: key,
          update: {},
        });
        const message = await addMessage(tx, { conversation, side: 'fan', userId: auth.userId, body });
        return { id: conversation.id, message_id: message.id };
      });
      await notify(creator, auth.userId, id);
      await tell(request, message_id);
      return reply.code(201).send(await view(auth, 'fan', id));
    },
  );

  /** Der Creator schreibt einem Mitglied zuerst, etwa wenn es seltener da ist (B-7). Follower schreiben selbst an. */
  app.post(
    '/members/:userId/messages',
    {
      config: { access: 'user' },
      schema: { params: z.object({ userId: z.uuid() }), body: z.strictObject({ body: text }) },
    },
    async (request, reply) => {
      const { creatorId: creator_id, ...auth } = requireCreator(request);
      const { userId: user_id } = request.params;
      const creator = await db.creators.findUniqueOrThrow({ where: { id: creator_id } });
      if (creator.status === 'suspended')
        throw new Problem(403, 'creator_suspended', 'Diese Seite ist gesperrt');
      const member = await db.subscriptions.count({
        where: {
          creator_id,
          user_id,
          status: { in: ['active', 'past_due', 'paused'] },
          users: { status: 'active' },
        },
      });
      if (!member) throw notFound();
      await rateLimit(redis, `message:${auth.userId}`, 60, 60);
      const { id, message_id } = await db.$transaction(async (tx) => {
        const key = { creator_id, user_id };
        const conversation = await tx.conversations.upsert({
          where: { creator_id_user_id: key },
          create: key,
          update: {},
        });
        if (conversation.blocked_at)
          throw new Problem(409, 'conversation_blocked', 'Zuerst muss die Sperre weg');
        const message = await addMessage(tx, {
          conversation,
          side: 'creator',
          userId: auth.userId,
          body: request.body.body,
        });
        await answerPaidMessages(tx, conversation.id, message.id);
        return { id: conversation.id, message_id: message.id };
      });
      await notify(creator, user_id, id);
      await tell(request, message_id);
      return reply.code(201).send(await view(requireAuth(request), 'creator', id));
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
      const { conversation, side } = await openConversation(
        db,
        requireAuth(request),
        request.params.conversationId,
      );
      const before = readCursor(cursor);
      const rows = await db.messages.findMany({
        where: {
          conversation_id: conversation.id,
          AND: [
            visibleTo(side),
            before
              ? { OR: [{ created_at: { lt: before[0] } }, { created_at: before[0], id: { lt: before[1] } }] }
              : {},
          ],
        },
        include: messageInclude,
        orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
        take: limit + 1,
      });
      const shown = rows.slice(0, limit);
      const last = rows.length > limit ? shown.at(-1) : undefined;
      return {
        items: await messageViews(db, env, side, shown),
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
        body: messageBody,
      },
    },
    async (request, reply) => {
      const auth = requireAuth(request);
      const { conversation, creator, side } = await openConversation(db, auth, request.params.conversationId);
      const { body = null, reply_to_id: replyTo, media_ids: mediaIds, unlock_price: price } = request.body;
      if (side === 'fan') {
        if (price) throw invalidField('unlock_price', 'unsupported', 'Einen Preis setzt nur der Creator');
        if (!(await writingRules(db, creator, auth.userId)).can_write_free) throw writingNotAllowed();
        if (mediaIds.length && !(await fanMayAttach(db, creator, conversation.id, auth.userId)))
          throw attachmentsNotAllowed();
      } else {
        if (creator.status === 'suspended') {
          throw new Problem(403, 'creator_suspended', 'Diese Seite ist gesperrt');
        }
        if (conversation.blocked_at) {
          throw new Problem(409, 'conversation_blocked', 'Zuerst muss die Sperre weg');
        }
        const reachable = await db.users.count({ where: { id: conversation.user_id, status: 'active' } });
        if (!reachable) throw new Problem(409, 'recipient_unavailable', 'Dieses Konto gibt es nicht mehr');
        if (price) await requirePaidContact(db, creator);
      }
      const files = await db.media_assets.findMany({
        where: {
          id: { in: mediaIds },
          ...(side === 'creator'
            ? { creator_id: creator.id }
            : { creator_id: null, uploaded_by: auth.userId }),
          purpose: 'message',
          deleted_at: null,
          OR: [{ status: 'ready' }, { kind: 'video', status: { in: ['processing', 'failed', 'blocked'] } }],
        },
        select: { status: true },
      });
      if (files.some(({ status }) => status === 'failed'))
        throw new Problem(422, 'video_unreadable', 'Dieses Video lässt sich nicht umwandeln');
      if (files.some(({ status }) => status === 'blocked'))
        throw new Problem(422, 'file_blocked', 'Diese Datei wurde gesperrt');
      const preparing = files.some(({ status }) => status === 'processing');
      if (files.length !== mediaIds.length) {
        throw invalidField('media_ids', 'not_found', 'Diese Datei gibt es nicht');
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
        const added = await addMessage(tx, {
          conversation,
          side,
          userId: auth.userId,
          body,
          replyTo,
          mediaIds,
          price,
          preparing,
        });
        if (side === 'creator' && !preparing) await answerPaidMessages(tx, conversation.id, added.id);
        return added;
      });
      if (preparing) {
        // Nur die anderen Fenster derselben Person. Das Gegenüber erfährt erst beim Zustellen davon.
        await notifyUsers(redis, [auth.userId], { type: 'message', conversation_id: conversation.id });
        return reply.code(201).send((await messageViews(db, env, side, [message]))[0]);
      }
      await notify(creator, conversation.user_id, conversation.id);
      await tell(request, message.id);
      return reply.code(201).send((await messageViews(db, env, side, [message]))[0]);
    },
  );

  app.post(
    '/conversations/:conversationId/read',
    { config: { access: 'user' }, schema: { params } },
    async (request, reply) => {
      const { conversation, creator, side } = await openConversation(
        db,
        requireAuth(request),
        request.params.conversationId,
      );
      const now = new Date();
      await db.conversations.update({
        where: { id: conversation.id },
        data: side === 'creator' ? { creator_read_at: now } : { user_read_at: now },
      });
      await notifyUsers(redis, [creator.owner_user_id, conversation.user_id], {
        type: 'seen',
        conversation_id: conversation.id,
      });
      return reply.code(204).send();
    },
  );

  /** Verwirft eine eigene Nachricht, die noch auf ihr Video wartet. Gesendete bleiben stehen. */
  app.delete(
    '/conversations/:conversationId/messages/:messageId',
    { config: { access: 'user' }, schema: { params: params.extend({ messageId: z.uuid() }) } },
    async (request, reply) => {
      const auth = requireAuth(request);
      const { conversationId, messageId } = request.params;
      const { conversation, side } = await openConversation(db, auth, conversationId);
      const known = await db.messages.count({
        where: {
          id: messageId,
          conversation_id: conversation.id,
          from_creator: side === 'creator',
          ...visibleTo(side),
        },
      });
      if (!known) throw notFound();
      if (!(await db.$transaction((tx) => discardPrepared(tx, messageId))))
        throw new Problem(409, 'message_sent', 'Die Nachricht ist schon gesendet');
      await notifyUsers(redis, [auth.userId], { type: 'message', conversation_id: conversation.id });
      return reply.code(204).send();
    },
  );

  /** Reaktion auf eine Nachricht. Eine neue ersetzt die alte, null nimmt sie zurück. */
  app.put(
    '/conversations/:conversationId/messages/:messageId/reaction',
    {
      config: { access: 'user' },
      schema: {
        params: params.extend({ messageId: z.uuid() }),
        body: z.strictObject({ emoji: z.enum(MESSAGE_REACTIONS).nullable() }),
      },
    },
    async (request, reply) => {
      const { userId } = requireAuth(request);
      const { conversationId, messageId: message_id } = request.params;
      const { conversation, creator, side } = await openConversation(
        db,
        requireAuth(request),
        conversationId,
      );
      if (creator.status === 'suspended' || conversation.blocked_at) {
        if (side === 'fan') throw writingNotAllowed();
        throw new Problem(409, 'conversation_blocked', 'Zuerst muss die Sperre weg');
      }
      const known = await db.messages.count({
        where: { id: message_id, conversation_id: conversation.id, ...delivered },
      });
      if (!known) throw notFound();
      await rateLimit(redis, `reaction:${userId}`, 60, 60);
      const { emoji } = request.body;
      if (emoji) {
        await db.$executeRaw`
          insert into reactions (creator_id, user_id, message_id, emoji)
          values (${creator.id}::uuid, ${userId}::uuid, ${message_id}::uuid, ${emoji})
          on conflict (message_id, user_id) where message_id is not null do update set emoji = excluded.emoji`;
      } else {
        await db.reactions.deleteMany({ where: { message_id, user_id: userId } });
      }
      await notify(creator, conversation.user_id, conversation.id);
      return reply.code(204).send();
    },
  );

  /** Angaben zum Fan neben dem Gespräch (D-1). */
  app.get(
    '/conversations/:conversationId/fan',
    { config: { access: 'user' }, schema: { params } },
    async (request) => {
      const auth = requireAuth(request);
      const { conversation, side } = await openConversation(db, auth, request.params.conversationId);
      if (side !== 'creator') throw notFound();
      return fanDetail(db, conversation, { withEmail: auth.mfaVerified });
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
