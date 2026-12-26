import { sealed } from '@aera/core/group-seal';
import { PRICE_MIN, PRICE_MAX } from '@aera/core/onboarding';
import { directSecurityRoutes } from './direct-security';
import { verifyDirect } from '../lib/direct-security';
import { blobPath, invalid } from '../lib/group-security';
import { notifyUsers, userChannel } from '@aera/core/realtime';
import type { creators } from '@aera/db';
import { answerPaidMessages, discardPrepared } from '@aera/db/inbox';
import { creatorUsers } from '@aera/db/team';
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
  messageViews,
  openConversation,
  paidMessageOffer,
  requirePaidContact,
  requireReachable,
  visibleTo,
  attachmentsNotAllowed,
  writingNotAllowed,
  writingRules,
  type Side,
} from '../lib/inbox';
import { groupList } from '../lib/inbox-groups';
import { pageQuery } from '../lib/pagination';
import { invalidField, notFound, Problem } from '../lib/problem';
import { chatRelay } from '../lib/chat';
import { fanDetail } from '../lib/members';
import { rateLimit } from '../lib/rate-limit';
import { timeCursor, timeCursorOf } from '../lib/time-cursor';
import { requireOurOrigin } from '../plugins/realtime';
import { requireAuth, requireCreator, type Auth } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const params = z.object({ conversationId: z.uuid() });
const messageBody = z.strictObject({
  seal: sealed,
  reply_to_id: z.uuid().optional(),
  file_seal: sealed.optional(),
  unlock_price: z
    .strictObject({
      currency: z.enum(['CHF', 'EUR', 'USD']),
      amount_minor: z.number().int().min(PRICE_MIN).max(PRICE_MAX),
    })
    .optional(),
});

function readCursor(cursor: string | undefined) {
  if (cursor === undefined) return undefined;
  const result = timeCursor.safeParse(cursor);
  if (!result.success) throw new Problem(400, 'bad_request', 'Cursor ist ungültig');
  return result.data;
}

/** Postfach zwischen Creator und Fan (D-1). Beide Seiten nutzen dieselben Routen. */
export async function conversationRoutes(app: App) {
  await directSecurityRoutes(app);
  const { db, env, redis, sendMessageEmail, sendPush } = app.ctx;

  /** Hinweis an die andere Seite. Die Nachricht steht schon; fällt die Warteschlange aus, fehlt nur er. */
  const tell = (request: FastifyRequest, id: string) =>
    Promise.all([sendMessageEmail({ id }), sendPush({ kind: 'message', id })]).catch((err) =>
      request.log.error({ err, message: id }, 'Nachricht liess sich nicht melden'),
    );

  const view = async (auth: Pick<Auth, 'userId' | 'creatorId'>, side: Side, id: string) => {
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
  /** Beide Seiten erfahren davon, beim Creator auch sein Team im Postfach. */
  const notify = async (
    creator: creators,
    fanId: string,
    conversation_id: string,
    type: 'message' | 'seen' = 'message',
  ) => notifyUsers(redis, [...(await creatorUsers(db, creator, 'inbox')), fanId], { type, conversation_id });

  /** Meldungen für dieses Konto, mit `creator` auch aus den Kanälen seiner Seite, die es lesen darf. */
  app.get(
    '/realtime',
    {
      config: { access: 'user' },
      schema: { querystring: z.object({ creator: z.string().max(60).optional() }) },
      preValidation: requireOurOrigin,
      websocket: true,
    },
    async (socket, request) => {
      const { userId } = requireAuth(request);
      const own = userChannel(userId);
      const chat = request.query.creator ? await chatRelay(db, request, request.query.creator) : null;
      if (socket.readyState !== socket.OPEN) return;
      void app.relay(socket, chat ? [own, chat.channel] : [own], (message) => {
        if (!chat || chat.shows(message)) socket.send(message);
      });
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
      config: { access: 'user', team: ['inbox'] },
      schema: {
        querystring: pageQuery.extend({
          as: z.enum(['fan', 'creator']).default('fan'),
          filter: inboxFilter.default('all'),
          groups: z.literal('1').optional(),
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
        ...(request.query.groups &&
          !cursor &&
          (filter === 'all' || filter === 'unread') && {
            groups: await groupList(db, auth, as, filter === 'unread', limit === 1 ? 1 : undefined),
          }),
        next_cursor: last ? timeCursorOf(last.last_message_at!, last.id) : null,
      };
    },
  );

  app.post(
    '/conversations',
    {
      config: { access: 'user' },
      schema: { body: z.strictObject({ creator_id: z.uuid(), seal: sealed }) },
    },
    async (request, reply) => {
      const auth = requireAuth(request);
      const { creator_id, seal } = request.body;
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
        const { files, ...secure } = await verifyDirect(
          tx,
          creator,
          auth.userId,
          auth.userId,
          seal,
          'message',
        );
        if (files.length) throw attachmentsNotAllowed();
        const message = await addMessage(tx, {
          conversation,
          side: 'fan',
          userId: auth.userId,
          body: null,
          secure,
        });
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
      schema: { params: z.object({ userId: z.uuid() }), body: z.strictObject({ seal: sealed }) },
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
        const { files, ...secure } = await verifyDirect(
          tx,
          creator,
          user_id,
          auth.userId,
          request.body.seal,
          'message',
        );
        if (files.length) throw invalid();
        const message = await addMessage(tx, {
          conversation,
          side: 'creator',
          userId: auth.userId,
          body: null,
          secure,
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
      return view({ userId: auth.userId, creatorId: conversation.creator_id }, side, conversation.id);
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
      const { seal, file_seal, reply_to_id: replyTo, unlock_price: price } = request.body;
      if (side === 'fan') {
        if (price) throw invalidField('unlock_price', 'unsupported', 'Einen Preis setzt nur der Creator');
        if (!(await writingRules(db, creator, auth.userId)).can_write_free) throw writingNotAllowed();
      } else {
        await requireReachable(db, creator, conversation);
        if (price) await requirePaidContact(db, creator);
      }
      if (!!price !== !!file_seal) throw invalid();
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
        const { files, ...secure } = await verifyDirect(
          tx,
          creator,
          conversation.user_id,
          auth.userId,
          seal,
          price ? 'offer' : 'message',
          { reply: replyTo, price },
        );
        const ids = file_seal
          ? (
              await verifyDirect(tx, creator, conversation.user_id, auth.userId, file_seal, 'files', {
                post: secure.id,
                reply: replyTo,
                price,
              })
            ).files
          : files;
        if (ids.length) {
          if (side === 'fan' && !(await fanMayAttach(tx, creator, conversation.id, auth.userId)))
            throw attachmentsNotAllowed();
          const blobs = await tx.inbox_blobs.findMany({
            where: {
              id: { in: ids },
              conversation_id: conversation.id,
              user_id: auth.userId,
              used: false,
              created_at: { gt: new Date(Date.now() - 3600000) },
            },
          });
          if (blobs.length !== ids.length) throw invalid();
          await Promise.all(
            blobs.map(async (b) => {
              if ((await app.ctx.storage.size(blobPath(b.id))) !== b.bytes) throw invalid();
            }),
          );
        }
        const added = await addMessage(tx, {
          conversation,
          side,
          userId: auth.userId,
          body: null,
          secure: { ...secure, file_seal },
          replyTo,
          price,
        });
        if (ids.length) {
          const claimed = await tx.inbox_blobs.updateMany({
            where: { id: { in: ids }, used: false },
            data: { message_id: added.id, used: true },
          });
          if (claimed.count !== ids.length) throw invalid();
          added._count.inbox_blobs = ids.length;
        }
        if (side === 'creator') await answerPaidMessages(tx, conversation.id, added.id);
        return added;
      });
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
      await notify(creator, conversation.user_id, conversation.id, 'seen');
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
        body: z.strictObject({ seal: sealed.nullable() }),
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
      const { seal } = request.body;
      await db.$transaction(async (tx) => {
        await tx.$queryRaw`select id from messages where id=${message_id}::uuid for update`;
        const signed =
          seal &&
          (await verifyDirect(tx, creator, conversation.user_id, userId, seal, 'reaction', {
            post: message_id,
          }));
        await tx.reactions.deleteMany({
          where: { message_id, user_id: side === 'creator' ? { not: conversation.user_id } : userId },
        });
        if (signed)
          await tx.reactions.create({
            data: {
              creator_id: creator.id,
              user_id: userId,
              message_id,
              emoji: '',
              seal,
              key_id: signed.key_id,
            },
          });
      });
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
      return fanDetail(db, env, conversation, { withEmail: auth.mfaVerified });
    },
  );

  for (const [method, blocked] of [
    ['PUT', true],
    ['DELETE', false],
  ] as const) {
    app.route({
      method,
      url: '/conversations/:conversationId/block',
      config: { access: 'user', team: ['inbox'] },
      schema: { params },
      handler: async (request, reply) => {
        const creator_id = requireCreator(request).creatorId;
        const affected = await db.$transaction(async (tx) => {
          const conversation = await tx.conversations.findFirst({
            where: { id: request.params.conversationId, creator_id },
          });
          if (!conversation) throw notFound();
          await tx.conversations.update({
            where: { id: conversation.id },
            data: { blocked_at: blocked ? new Date() : null },
          });
          if (!blocked) return [];
          const where = { user_id: conversation.user_id, group: { creator_id } };
          const groups = await tx.inbox_participants.findMany({
            where,
            include: { group: { include: { creator: true, participants: true } } },
          });
          await tx.inbox_participants.deleteMany({ where });
          return groups;
        });
        for (const { group } of affected)
          await notifyUsers(
            redis,
            [
              ...(await creatorUsers(db, group.creator, 'inbox')),
              ...group.participants.map((p) => p.user_id),
            ],
            { type: 'message', conversation_id: group.id },
          ).catch((err) => request.log.error(err));
        return reply.code(204).send();
      },
    });
  }
}
