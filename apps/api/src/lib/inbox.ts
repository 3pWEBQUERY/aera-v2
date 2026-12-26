import {
  ATTACHMENTS_MAX,
  DUE_SOON_HOURS,
  INBOX_FILTERS,
  MESSAGE_MAX,
  type InboxFilter,
  type WhoCanWrite,
} from '@aera/core/inbox';
import { PRICE_MAX, PRICE_MIN } from '@aera/core/onboarding';
import { Prisma, type creators, type DbLike } from '@aera/db';
import { z } from 'zod';
import type { Env } from '../env';
import { actsFor, type Auth } from '../plugins/sessions';
import { isMinor } from './birth-date';
import { features, paidOffersVisible } from './creators';
import { money, publicCreators } from './fan-views';
import { imageView, memberImages } from './images';
import { mediaView } from './media';
import { invalidField, notFound, Problem } from './problem';

export type Side = 'fan' | 'creator';
export const inboxFilter = z.enum(INBOX_FILTERS);
/** Text einer Nachricht. Postgres speichert kein Nullzeichen. */
export const messageText = z
  .string()
  .transform((v) => v.replaceAll('\0', '').trim())
  .pipe(z.string().min(1).max(MESSAGE_MAX));
/** Text, Anhänge und Preis einer Nachricht oder Rundnachricht. */
export const messageContent = <T extends z.ZodRawShape>(more: T) =>
  z
    .strictObject({
      ...more,
      body: messageText.optional(),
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
    .superRefine((given, ctx) => {
      const { body, media_ids, unlock_price } = given as {
        body?: string;
        media_ids: string[];
        unlock_price?: object;
      };
      if (!body && !media_ids.length)
        ctx.addIssue({ code: 'custom', path: ['body'], message: 'Die Nachricht ist leer' });
      if (unlock_price && !media_ids.length)
        ctx.addIssue({ code: 'custom', path: ['unlock_price'], message: 'Ein Preis gehört zu einem Anhang' });
    });

/** Unter 18 gibt es keinen bezahlten Direktkontakt (ON-9), und ohne Auszahlung könnte niemand bezahlen. */
export async function requirePaidContact(db: DbLike, creator: creators) {
  const owner = await db.users.findUniqueOrThrow({ where: { id: creator.owner_user_id } });
  if (isMinor(owner.birth_date)) {
    throw new Problem(403, 'age_restricted', 'Bezahlte Anhänge gibt es erst ab 18 Jahren');
  }
  if (!(await paidOffersVisible(db, creator.id))) {
    throw new Problem(409, 'payout_missing', 'Zuerst muss die Auszahlung eingerichtet sein');
  }
}

/** Kann der Creator diesem Fan schreiben? */
export async function requireReachable(
  db: DbLike,
  creator: creators,
  conversation: { user_id: string; blocked_at: Date | null },
) {
  if (creator.status === 'suspended') {
    throw new Problem(403, 'creator_suspended', 'Diese Seite ist gesperrt');
  }
  if (conversation.blocked_at) {
    throw new Problem(409, 'conversation_blocked', 'Zuerst muss die Sperre weg');
  }
  const reachable = await db.users.count({ where: { id: conversation.user_id, status: 'active' } });
  if (!reachable) throw new Problem(409, 'recipient_unavailable', 'Dieses Konto gibt es nicht mehr');
}

/** Prüft die Anhänge einer Nachricht. Ergibt true, wenn ein Video noch umgewandelt wird. */
export async function requireMessageFiles(db: DbLike, owner: Prisma.media_assetsWhereInput, ids: string[]) {
  const files = await db.media_assets.findMany({
    where: {
      id: { in: ids },
      ...owner,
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
  if (files.length !== ids.length) throw invalidField('media_ids', 'not_found', 'Diese Datei gibt es nicht');
  return files.some(({ status }) => status === 'processing');
}

/** Ohne Zeile gilt, was die Datenbank als Startwert setzt: Follower und Mitglieder dürfen schreiben. */
export async function inboxSettings(db: DbLike, creator_id: string) {
  const row = await db.inbox_settings.findUnique({
    where: { creator_id },
    include: { inbox_prices: { orderBy: { currency: 'asc' } } },
  });
  return {
    who_can_write: (row?.who_can_write ?? 'followers') as WhoCanWrite,
    paid_messages_enabled: row?.paid_messages_enabled ?? false,
    reply_deadline_days: row?.reply_deadline_days ?? 7,
    prices: (row?.inbox_prices ?? []).map((p) => ({
      amount_minor: Number(p.amount_minor),
      currency: p.currency,
    })),
  };
}

/** Laufende Mitgliedschaften dieses Kontos. */
const membershipOf = (user_id: string, now = new Date()) =>
  ({
    user_id,
    resource_type: 'tier',
    revoked_at: null,
    starts_at: { lte: now },
    OR: [{ ends_at: null }, { ends_at: { gt: now } }],
  }) satisfies Prisma.entitlementsWhereInput;

export const findConversation = (db: DbLike, creator_id: string, user_id: string) =>
  db.conversations.findUnique({ where: { creator_id_user_id: { creator_id, user_id } } });

const hasAcceptedRequest = async (db: DbLike, conversation_id: string) =>
  (await db.requests.count({ where: { conversation_id, status: { in: ['accepted', 'delivering'] } } })) > 0;

/** Ob hier jemand Mitglied werden kann. Ohne eingerichtete Auszahlung steht keine Stufe zum Kauf. */
export async function membershipsOnSale(db: DbLike, creator_id: string, on: Set<string>) {
  if (!on.has('memberships') || !(await paidOffersVisible(db, creator_id))) return false;
  return (await db.tiers.count({ where: { creator_id, status: 'published' } })) > 0;
}

/**
 * Darf dieses Konto dem Creator kostenlos schreiben (D-1)? `needs` nennt, was dafür fehlt,
 * und bleibt leer, wenn der Fan daran nichts ändern kann. Wer gesperrt ist, erfährt
 * nur, dass es nicht geht. Geht die Seite offline, laufen bestehende Gespräche weiter.
 */
export async function writingRules(
  db: DbLike,
  creator: creators,
  userId: string | null,
): Promise<{ can_write_free: boolean; needs: 'follow' | 'membership' | null }> {
  const no = { can_write_free: false, needs: null };
  if (creator.status === 'suspended' || creator.owner_user_id === userId) return no;
  const [on, { who_can_write }, conversation] = await Promise.all([
    features(db, creator.id),
    inboxSettings(db, creator.id),
    userId ? findConversation(db, creator.id, userId) : null,
  ]);
  if (!on.has('inbox') || conversation?.blocked_at) return no;
  if (creator.status !== 'published' && !conversation) return no;
  // Zu einer angenommenen Wunsch-Anfrage gibt es oft Rückfragen (D-6).
  if (conversation && (await hasAcceptedRequest(db, conversation.id)))
    return { can_write_free: true, needs: null };
  if (who_can_write === 'nobody' || who_can_write === 'paid_only') return no;
  if (who_can_write === 'everyone') return { can_write_free: true, needs: null };
  const [member, follower] = userId
    ? await Promise.all([
        db.entitlements.count({ where: { creator_id: creator.id, ...membershipOf(userId) } }),
        db.follows.count({ where: { creator_id: creator.id, user_id: userId, unfollowed_at: null } }),
      ])
    : [0, 0];
  if (member || (follower && who_can_write === 'followers')) return { can_write_free: true, needs: null };
  if (who_can_write === 'followers') return { can_write_free: false, needs: 'follow' };
  return (await membershipsOnSale(db, creator.id, on)) ? { can_write_free: false, needs: 'membership' } : no;
}

/**
 * Darf dieser Fan Dateien schicken? Erst, wenn der Creator in diesem Gespräch geschrieben hat. So bekommt niemand
 * ungefragt Bilder von Unbekannten. Eine Rundnachricht zählt nicht, eine angenommene Wunsch-Anfrage schon.
 */
export async function fanMayAttach(db: DbLike, creator: creators, conversation_id: string, userId: string) {
  if (!(await writingRules(db, creator, userId)).can_write_free) return false;
  return (
    (await hasAcceptedRequest(db, conversation_id)) ||
    (await db.messages.count({
      where: { conversation_id, from_creator: true, automatic: false, broadcast_id: null, ...delivered },
    })) > 0
  );
}

/**
 * Preise und Frist, wenn der Creator bezahlte Nachrichten annimmt, sonst null (D-2). Unter 18 gibt es sie nie (ON-9).
 * Ob dieser Fan gesperrt ist, prüft, wer verkauft.
 */
export async function paidMessageOffer(db: DbLike, creator: creators) {
  if (creator.status !== 'published') return null;
  const [on, visible, settings, owner] = await Promise.all([
    features(db, creator.id),
    paidOffersVisible(db, creator.id),
    inboxSettings(db, creator.id),
    db.users.findUniqueOrThrow({ where: { id: creator.owner_user_id } }),
  ]);
  const { paid_messages_enabled, who_can_write, prices, reply_deadline_days } = settings;
  if (!on.has('inbox') || !visible || !paid_messages_enabled || who_can_write === 'nobody') return null;
  return prices.length && !isMinor(owner.birth_date) ? { prices, reply_deadline_days } : null;
}

/**
 * Gespräch und die Seite, auf der dieses Konto darin steht, beim Creator auch als Teil seines Teams (ST-9). Für alle
 * anderen gibt es das Gespräch nicht.
 */
export async function openConversation(db: DbLike, auth: Auth, id: string) {
  const conversation = await db.conversations.findUnique({ where: { id }, include: { creators: true } });
  const side: Side | null =
    conversation?.user_id === auth.userId
      ? 'fan'
      : conversation && actsFor(auth, conversation.creator_id, ['inbox'])
        ? 'creator'
        : null;
  if (!conversation || !side) throw notFound();
  return { conversation, creator: conversation.creators, side };
}

export const messageInclude = {
  conversations: { select: { user_id: true, creators: { select: { owner_user_id: true } } } },
  users: { select: { display_name: true } },
  inbox_keys: { select: { kid: true, sign: true, enc: true } },
  _count: { select: { inbox_blobs: true } },
  reactions: {
    orderBy: { id: 'asc' },
    include: { inbox_keys: { select: { kid: true, sign: true, enc: true } } },
  },
  message_unlocks: true,
  message_attachments: { include: { media_assets: true }, orderBy: { position: 'asc' } },
  paid_messages_paid_messages_creator_id_message_idTomessages: { include: { orders: true } },
} satisfies Prisma.messagesInclude;
type MessageRow = Prisma.messagesGetPayload<{ include: typeof messageInclude }>;

/** Nur zugestellte Nachrichten. Unbezahlte und von der Moderation gesperrte sieht niemand. */
export const delivered = { status: 'sent', deleted_at: null } satisfies Prisma.messagesWhereInput;

/** Zugestellte Nachrichten und eigene, die noch auf ihr Video warten. */
export const visibleTo = (side: Side) =>
  ({
    deleted_at: null,
    OR: [{ status: 'sent' }, { status: 'preparing', from_creator: side === 'creator' }],
  }) satisfies Prisma.messagesWhereInput;

/** Schema `Message`. Ein gesperrter Anhang zeigt dem Fan nur seine Art und ein unkenntliches Bild (D-3). */
export async function messageViews(db: DbLike, env: Env, side: Side, rows: MessageRow[]) {
  const locks = rows.flatMap((row) => row.message_unlocks?.id ?? []);
  // Ob gekauft wurde, gilt für den Fan des Gesprächs, auch in der Ansicht des Creators.
  const bought = locks.length
    ? await db.$queryRaw<{ id: string }[]>`
        select u.id from message_unlocks u
        join messages m on m.id = u.message_id
        join conversations c on c.id = m.conversation_id
        where u.id = any(${locks}::uuid[]) and can_access(c.user_id, 'message_unlock', u.id)`
    : [];
  return rows.map((message) => {
    const paid = message.paid_messages_paid_messages_creator_id_message_idTomessages;
    const lock = message.message_unlocks;
    const unlocked = bought.some((row) => row.id === lock?.id);
    const locked = side === 'fan' && lock !== null && !unlocked;
    return {
      id: message.id,
      conversation_id: message.conversation_id,
      from_creator: message.from_creator,
      // Im Studio steht, wer aus dem Team geschrieben hat. Der Fan sieht nur die Seite.
      sent_by:
        side === 'creator' &&
        message.from_creator &&
        message.sender_user_id !== message.conversations.creators.owner_user_id
          ? (message.users.display_name ?? '')
          : null,
      automatic: message.automatic,
      body: message.body,
      seal: message.seal,
      sender: message.inbox_keys,
      reply_to_id: message.reply_to_id,
      file_seal: locked ? null : message.file_seal,
      file_count: message._count.inbox_blobs,
      status:
        message.status !== 'preparing'
          ? 'sent'
          : message.message_attachments.some(({ media_assets: { status } }) =>
                ['failed', 'blocked'].includes(status),
              )
            ? 'failed'
            : 'preparing',
      attachments: message.message_attachments.map(({ media_assets: media }) => {
        const blurred = locked && ['image', 'video'].includes(media.kind) ? imageView(env, media) : null;
        return {
          kind: media.kind,
          locked,
          media: locked ? null : mediaView(media),
          blurred: blurred && {
            ...blurred,
            url: `${env.WEB_ORIGIN}/v1/images/${media.id}/blur`,
            // Die Beschreibung verriete, was gesperrt ist.
            alt: null,
          },
        };
      }),
      unlock: lock && {
        id: lock.id,
        price: money(lock.amount_minor, lock.currency),
        unlocked,
      },
      paid: paid && {
        amount: money(paid.orders.total_minor, paid.orders.currency),
        status: paid.status,
        reply_due_at: paid.reply_due_at,
      },
      reactions: message.reactions.map((row) => ({
        emoji: row.emoji,
        seal: row.seal,
        sender: row.inbox_keys,
        from_creator: row.user_id !== message.conversations.user_id,
      })),
      // Der Fan sieht nicht, dass andere dasselbe bekommen haben.
      broadcast: side === 'creator' && message.broadcast_id !== null,
      created_at: message.created_at,
    };
  });
}

interface ConversationRow {
  id: string;
  creator_id: string;
  user_id: string;
  fan_name: string | null;
  last_message_at: Date | null;
  blocked: boolean;
  unread: boolean;
  last_message_id: string | null;
  next_reply_due_at: Date | null;
  seen_at: Date | null;
}

const FILTERS: Record<InboxFilter, Prisma.Sql> = {
  all: Prisma.sql`true`,
  unread: Prisma.sql`c.unread`,
  // Gesperrten antwortet niemand mehr.
  unanswered: Prisma.sql`not c.last_from_me and not c.blocked`,
  paid: Prisma.sql`exists (select 1 from paid_messages p join messages m on m.id = p.message_id where m.conversation_id = c.id and m.status = 'sent')`,
  due_soon: Prisma.sql`c.next_reply_due_at < now() + make_interval(hours => ${DUE_SOON_HOURS}::int)`,
};

/**
 * Gespräche einer Seite, das neuste zuerst. Beim Creator zählen Rundnachrichten nicht mit: Sie rücken nichts nach oben,
 * und wo es sonst nichts gibt, erscheint das Gespräch erst, wenn der Fan antwortet.
 */
export function conversationRows(
  db: DbLike,
  auth: Pick<Auth, 'userId' | 'creatorId'>,
  side: Side,
  options: { id?: string; filter?: InboxFilter; before?: readonly [string, string]; take: number },
) {
  const creator = side === 'creator';
  const mine = creator
    ? Prisma.sql`c.creator_id = ${auth.creatorId}::uuid`
    : Prisma.sql`c.user_id = ${auth.userId}::uuid`;
  const readAt = creator ? Prisma.sql`c.creator_read_at` : Prisma.sql`c.user_read_at`;
  const lastAt = creator ? Prisma.sql`c.creator_last_at` : Prisma.sql`c.last_message_at`;
  const seenAt = creator ? Prisma.sql`c.user_read_at` : Prisma.sql`c.creator_read_at`;
  const { id, before } = options;
  return db.$queryRaw<ConversationRow[]>`
    select * from (
      select c.id, c.creator_id, c.user_id, u.display_name as fan_name, ${lastAt} as last_message_at, ${seenAt} as seen_at,
        ${creator ? Prisma.sql`c.blocked_at is not null` : Prisma.sql`false`} as blocked,
        exists (select 1 from messages m where m.conversation_id = c.id and m.from_creator = ${!creator}
          and m.status = 'sent' and m.deleted_at is null
          and m.created_at > coalesce(${readAt}, '-infinity')) as unread,
        l.id as last_message_id,
        -- Eine automatische Nachricht beantwortet nichts.
        coalesce((select a.from_creator = ${creator} from messages a
          where a.conversation_id = c.id and a.status = 'sent' and a.deleted_at is null and not a.automatic
          order by a.created_at desc, a.id desc limit 1), true) as last_from_me,
        (select min(p.reply_due_at) from paid_messages p join messages m on m.id = p.message_id
          where m.conversation_id = c.id and m.status = 'sent' and p.status = 'awaiting_reply') as next_reply_due_at
      from conversations c join users u on u.id = c.user_id
      left join lateral (
        select m.id from messages m
        where m.conversation_id = c.id and m.status = 'sent' and m.deleted_at is null
          ${creator ? Prisma.sql`and m.broadcast_id is null` : Prisma.empty}
        order by m.created_at desc, m.id desc limit 1
      ) l on true
      where ${mine} and ${id ? Prisma.sql`c.id = ${id}::uuid and c.last_message_at is not null` : Prisma.sql`${lastAt} is not null`}
        ${before ? Prisma.sql`and (${lastAt}, c.id) < (${before[0]}::timestamptz, ${before[1]}::uuid)` : Prisma.empty}
    ) c
    where ${FILTERS[options.filter ?? 'all']}
    order by c.last_message_at desc, c.id desc
    limit ${options.take}`;
}

/** Schema `Conversation` aus openapi.yaml. */
export async function conversationViews(
  db: DbLike,
  env: Env,
  auth: Pick<Auth, 'userId'>,
  side: Side,
  rows: ConversationRow[],
) {
  const messages = await db.messages.findMany({
    where: { id: { in: rows.map((r) => r.last_message_id).filter((id) => id !== null) } },
    include: messageInclude,
  });
  const views = await messageViews(db, env, side, messages);
  const creators = await publicCreators(
    db,
    env,
    await db.creators.findMany({ where: { id: { in: rows.map((r) => r.creator_id) } } }),
    auth.userId,
  );
  // Im Postfach eines Creators gehören alle Gespräche zu seiner Seite.
  const [first] = side === 'creator' ? rows : [];
  const imageOf =
    first &&
    (await memberImages(
      db,
      env,
      first.creator_id,
      rows.map((row) => row.user_id),
    ));
  return rows.map((row) => {
    return {
      id: row.id,
      creator: creators.get(row.creator_id)!,
      fan_name: row.fan_name ?? '',
      // Sein eigenes Bild braucht der Fan hier nicht.
      fan_avatar: imageOf?.(row.user_id) ?? null,
      fan_user_id: row.user_id,
      last_message: views.find((view) => view.id === row.last_message_id) ?? null,
      unread: row.unread,
      blocked: row.blocked,
      has_open_paid_message: row.next_reply_due_at !== null,
      next_reply_due_at: row.next_reply_due_at,
      seen_at: row.seen_at,
    };
  });
}

/** Speichert eine Nachricht und rückt das Gespräch nach oben. Wer schreibt, hat gelesen, was dasteht. */
export async function addMessage(
  tx: DbLike,
  {
    conversation,
    side,
    userId,
    body,
    replyTo,
    secure,
    mediaIds = [],
    price,
    preparing = false,
  }: {
    conversation: { id: string; creator_id: string };
    side: Side;
    userId: string;
    body: string | null;
    secure?: { id: string; key_id: string; seal: string; file_seal?: string };
    replyTo?: string;
    mediaIds?: string[];
    /** Sperrt die Anhänge, bis der Fan bezahlt (D-3). */
    price?: { amount_minor: number; currency: string };
    /** Ein Video ist noch nicht umgewandelt. Der Worker stellt die Nachricht danach zu. */
    preparing?: boolean;
  },
) {
  const now = new Date();
  const message = await tx.messages.create({
    data: {
      creator_id: conversation.creator_id,
      conversation_id: conversation.id,
      ...secure,
      sender_user_id: userId,
      from_creator: side === 'creator',
      body,
      status: preparing ? 'preparing' : 'sent',
      reply_to_id: replyTo,
      created_at: now,
      message_attachments: {
        create: mediaIds.map((media_id, position) => ({ media_id, position })),
      },
      message_unlocks: price && { create: price },
    },
    include: messageInclude,
  });
  await tx.conversations.update({
    where: { id: conversation.id },
    data: {
      last_message_at: preparing ? undefined : now,
      ...(side === 'creator' ? { creator_read_at: now } : { user_read_at: now }),
    },
  });
  return message;
}

export const writingNotAllowed = () =>
  new Problem(403, 'writing_not_allowed', 'Hier kann dieses Konto gerade nicht schreiben');
export const attachmentsNotAllowed = () =>
  new Problem(403, 'attachments_not_allowed', 'Dateien gehen erst, wenn der Creator geantwortet hat');
