import type { Db, DbLike } from './index';
import { RefundError, requestRefund } from './refunds';

/*
 * Bezahlte Nachrichten (D-2). Der Text entsteht mit der Bestellung und bleibt verborgen, bis das Geld da ist. Antwortet
 * der Creator innert Frist, wird seine Überweisung frei; sonst geht der Betrag an den Fan zurück.
 */

const DAY = 24 * 3600 * 1000;

/** Hält die Nachricht zu einer neuen Bestellung fest. */
export async function draftPaidMessage(
  tx: DbLike,
  order: { id: string; creator_id: string; user_id: string },
  { text, replyDays }: { text: string; replyDays: number },
) {
  const { creator_id, user_id } = order;
  const conversation = await tx.conversations.upsert({
    where: { creator_id_user_id: { creator_id, user_id } },
    create: { creator_id, user_id },
    update: {},
  });
  const now = new Date();
  const message = await tx.messages.create({
    data: {
      creator_id,
      conversation_id: conversation.id,
      sender_user_id: user_id,
      from_creator: false,
      body: text,
      status: 'awaiting_payment',
      created_at: now,
    },
  });
  await tx.paid_messages.create({
    data: {
      creator_id,
      message_id: message.id,
      order_id: order.id,
      reply_due_at: new Date(now.getTime() + replyDays * DAY),
    },
  });
}

/** Stellt die bezahlte Nachricht zu. Die zugesagte Frist beginnt erst jetzt. */
export async function deliverPaidMessage(tx: DbLike, orderId: string) {
  const { message_id, reply_due_at } = await tx.paid_messages.findUniqueOrThrow({
    where: { order_id: orderId },
  });
  const draft = await tx.messages.findUniqueOrThrow({ where: { id: message_id } });
  const now = new Date();
  await tx.messages.update({ where: { id: message_id }, data: { status: 'sent', created_at: now } });
  await tx.paid_messages.update({
    where: { message_id },
    data: { reply_due_at: new Date(now.getTime() + reply_due_at.getTime() - draft.created_at.getTime()) },
  });
  await tx.conversations.update({
    where: { id: draft.conversation_id },
    data: { last_message_at: now, user_read_at: now },
  });
}

/** Eine Antwort des Creators gilt für alle offenen bezahlten Nachrichten des Gesprächs und gibt ihr Geld frei. */
export async function answerPaidMessages(tx: DbLike, conversationId: string, answerId: string) {
  // Buchung und Erstattung sperren dieselbe Zahlung. So entscheidet genau eine Seite über das Geld.
  const open = await tx.$queryRaw<{ payment_id: string; message_id: string }[]>`
    select p.id as payment_id, pm.message_id
    from paid_messages pm
    join messages m on m.id = pm.message_id
    join payments p on p.order_id = pm.order_id
    where m.conversation_id = ${conversationId}::uuid and m.status = 'sent' and pm.status = 'awaiting_reply'
    order by p.id
    for update of p`;
  for (const { payment_id, message_id } of open) {
    const { count } = await tx.paid_messages.updateMany({
      where: { message_id, status: 'awaiting_reply' },
      data: { status: 'answered', answered_message_id: answerId, resolved_at: new Date() },
    });
    if (!count) continue;
    await tx.transfers.updateMany({
      where: { payment_id, status: 'awaiting_delivery' },
      data: { status: 'scheduled' },
    });
  }
}

/** Was nach einem Kauf oder einer Erstattung im Postfach zu melden ist. */
export interface MessageNotice {
  message_id: string;
  conversation_id: string;
  /** Konten von Fan und Creator. */
  users: string[];
}

/** Welche Nachricht eine Bestellung betrifft; null, wenn sie nichts mit dem Postfach zu tun hat. */
export async function messageNotice(db: DbLike, orderId: string): Promise<MessageNotice | null> {
  const order = await db.orders.findUniqueOrThrow({
    where: { id: orderId },
    include: {
      creators: true,
      paid_messages: true,
      order_items: { include: { message_unlocks: true } },
    },
  });
  const message_id = order.paid_messages?.message_id ?? order.order_items[0]?.message_unlocks?.message_id;
  if (!message_id) return null;
  const { conversation_id } = await db.messages.findUniqueOrThrow({ where: { id: message_id } });
  return { message_id, conversation_id, users: [order.user_id, order.creators.owner_user_id] };
}

/** Erstattet bezahlte Nachrichten, deren Frist ohne Antwort abgelaufen ist. */
export async function refundUnanswered(db: Db, report: (err: unknown, id: string) => void) {
  const due = await db.$queryRaw<{ message_id: string; order_id: string; payment_id: string }[]>`
    select pm.message_id, pm.order_id, p.id as payment_id
    from paid_messages pm
    join messages m on m.id = pm.message_id
    join payments p on p.order_id = pm.order_id
    where pm.status = 'awaiting_reply' and pm.reply_due_at < now() and m.status <> 'awaiting_payment'
      -- Bei einem Streitfall entscheidet die Bank.
      and p.status in ('succeeded', 'partially_refunded')
    order by pm.reply_due_at
    limit 50`;
  const done: MessageNotice[] = [];
  for (const { message_id, order_id, payment_id } of due) {
    try {
      const refunded = await db.$transaction(async (tx) => {
        await tx.$queryRaw`select id from payments where id = ${payment_id}::uuid for update`;
        const { count } = await tx.paid_messages.updateMany({
          where: { message_id, status: 'awaiting_reply' },
          data: { status: 'refunded', resolved_at: new Date() },
        });
        if (!count) return false;
        try {
          await requestRefund(tx, { paymentId: payment_id, reason: 'message_unanswered' });
        } catch (err) {
          // Der Creator hat schon alles erstattet, nur Stripe hat es noch nicht bestätigt.
          if (!(err instanceof RefundError)) throw err;
        }
        return true;
      });
      const notice = refunded && (await messageNotice(db, order_id));
      if (notice) done.push(notice);
    } catch (err) {
      report(err, message_id);
    }
  }
  return done;
}
