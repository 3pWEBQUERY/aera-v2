import { ROUND_ANSWER_DAYS } from '@aera/core/forum';
import type { Db, DbLike, Prisma } from './index';
import { RefundError, requestRefund } from './refunds';

/*
 * Was beim Schreiben im Forum immer dazugehört, in der API wie im Worker, und die bezahlten Fragen einer Fragerunde
 * (FO-18): Der Text wartet bei der Bestellung, bis das Geld da ist, und wird dann zu einem Eintrag im Thema. Antwortet
 * der Creator darauf, wird seine Überweisung frei; sonst geht der Betrag an den Fan zurück.
 */

const DAY = 24 * 3600 * 1000;

interface Block {
  content: { text: string; styles?: { type: string; user_id?: string }[] };
}
/** Wer in diesem Text erwähnt ist. */
export const mentionedIn = (blocks: Block[]) => [
  ...new Set(
    blocks.flatMap(({ content }) =>
      (content.styles ?? []).flatMap((s) => (s.type === 'mention' && s.user_id ? [s.user_id] : [])),
    ),
  ),
];

/** Legt die Person im Forum an und zählt, was von ihr sichtbar geworden ist. */
export const joinForum = (
  db: DbLike,
  { creator_id, forum_id, user_id }: { creator_id: string; forum_id: string; user_id: string },
  approved: boolean,
) =>
  db.forum_members.upsert({
    where: { forum_id_user_id: { forum_id, user_id } },
    create: { forum_id, user_id, creator_id, approved_count: approved ? 1 : 0 },
    update: approved ? { approved_count: { increment: 1 } } : {},
  });

/** Zählt neu, was am Thema und am Ansehen seiner Verfasser hängt. */
export async function recount(db: DbLike, { threadId, authors }: { threadId: string; authors: string[] }) {
  // Kanäle zeigen weder Anzahl noch Ansehen, und dort wäre das Zählen teuer.
  if (await db.forum_threads.count({ where: { id: threadId, type: 'chat' } })) return;
  await db.$executeRaw`update forum_threads t set comment_count = (
    select count(*) from forum_comments c where c.thread_id = t.id and c.status = 'visible' and c.deleted_at is null)
    where t.id = ${threadId}::uuid`;
  for (const author of new Set(authors))
    await db.$executeRaw`select forum_recount_member(forum_id, ${author}::uuid) from forum_threads where id = ${threadId}::uuid`;
}

export interface NoticeRow {
  id: string;
  user_id: string;
}

/**
 * Mitteilungen zu einem Eintrag, der eben sichtbar wurde (FO-12): an Erwähnte, an die Person darüber und an alle, die
 * dem Thema folgen, im Kanal an alle aus derselben Unterhaltung. Von einer bezahlten Frage erfährt der Creator immer
 * (FO-18). Jede Person erhält höchstens eine, und nur, wenn sie das Thema lesen darf.
 */
export async function announce(
  db: DbLike,
  entry: { thread_id: string; comment_id?: string; user_id: string; blocks: Block[] },
) {
  const { thread_id, comment_id = null, user_id: actor } = entry;
  return db.$queryRaw<NoticeRow[]>`
    insert into community_notices (creator_id, user_id, kind, actor_user_id, thread_id, comment_id)
    select t.creator_id, x.user_id, case when bool_or(x.kind = 'question') then 'question' else min(x.kind) end,
      ${actor}::uuid, t.id, ${comment_id}::uuid
    from forum_threads t, lateral (
      select unnest(${mentionedIn(entry.blocks)}::uuid[]) as user_id, 'mention' as kind
      union all select m.user_id, case when ${comment_id}::uuid is not null then 'reply'
        when t.is_announcement then 'announcement' else 'topic' end
        from forum_members m where m.forum_id = t.forum_id and t.type <> 'chat' and (
          m.notifications = 'all' or (${comment_id}::uuid is null and (
            m.notifications = 'topics' or (t.is_announcement and m.notifications = 'announcements')
          ))
        )
      union all select p.user_id, 'reply' from forum_comments c join forum_comments p on p.id = c.parent_id
        where c.id = ${comment_id}::uuid and p.deleted_at is null
      union all select f.user_id, 'reply' from forum_thread_follows f
        where f.thread_id = t.id and f.followed_at is not null and ${comment_id}::uuid is not null
      union all select o.user_id, 'reply' from forum_comments c join forum_comments o on o.parent_id = c.parent_id
        where c.id = ${comment_id}::uuid and t.type = 'chat' and o.status = 'visible' and o.deleted_at is null
      union all select r.owner_user_id, 'question' from forum_paid_questions q join creators r on r.id = q.creator_id
        where q.comment_id = ${comment_id}::uuid and q.status = 'open'
    ) x join users u on u.id = x.user_id and u.status = 'active'
    where t.id = ${thread_id}::uuid and x.user_id <> ${actor}::uuid and can_access(x.user_id, 'forum_thread', t.id)
    group by t.creator_id, t.id, x.user_id
    returning id, user_id`;
}

// ───────────────────────────── Bezahlte Fragen ─────────────────────────────

export interface QuestionDraft {
  threadId: string;
  blocks: Prisma.InputJsonArray;
  /** Der Wortfilter oder eine Regel verlangt eine Freigabe. */
  held: boolean;
}

/** Hält die Frage zu einer neuen Bestellung fest. */
export const draftQuestion = (
  tx: DbLike,
  order: { id: string; creator_id: string },
  { threadId, blocks, held }: QuestionDraft,
) =>
  tx.forum_paid_questions.create({
    data: { order_id: order.id, creator_id: order.creator_id, thread_id: threadId, blocks, held },
  });

/** Die Zahlung ist da: Die Frage erscheint im Thema. Fehlt es inzwischen, erstattet der nächste Durchgang. */
export async function openQuestion(
  tx: DbLike,
  order: { id: string; creator_id: string; user_id: string },
  paidAt: Date,
) {
  const { creator_id, user_id } = order;
  const question = await tx.forum_paid_questions.findUniqueOrThrow({
    where: { order_id: order.id },
    include: { forum_threads: { include: { forum_question_rounds: true } } },
  });
  const thread = question.forum_threads;
  const ends = Math.max(paidAt.getTime(), thread?.forum_question_rounds?.ends_at.getTime() ?? 0);
  const [{ id } = { id: '' }] = await tx.$queryRaw<{ id: string }[]>`select uuid_v7() as id`;
  const blocks = question.blocks as unknown as Block[];
  const visible = !question.held;
  if (thread) {
    await tx.forum_comments.create({
      data: {
        id,
        path: [id],
        creator_id,
        forum_id: thread.forum_id,
        thread_id: thread.id,
        user_id,
        blocks: question.blocks as Prisma.InputJsonArray,
        search_text: blocks.map((block) => block.content.text).join('\n'),
        status: visible ? 'visible' : 'pending',
      },
    });
    await tx.$executeRaw`select forum_recount_comment(${id}::uuid)`;
    await joinForum(tx, { creator_id, forum_id: thread.forum_id, user_id }, visible);
    await recount(tx, { threadId: thread.id, authors: [] });
  }
  await tx.forum_paid_questions.update({
    where: { order_id: order.id },
    data: {
      status: 'open',
      comment_id: thread ? id : null,
      blocks: [],
      answer_due_at: new Date(ends + ROUND_ANSWER_DAYS * DAY),
    },
  });
  if (thread && visible) await announce(tx, { thread_id: thread.id, comment_id: id, user_id, blocks });
}

/** Mitteilungen, die mit einer eben bezahlten Frage entstanden sind. */
export const questionNotices = (db: DbLike, orderId: string): Promise<NoticeRow[]> =>
  db.community_notices.findMany({
    where: {
      forum_comments: {
        forum_paid_questions_forum_paid_questions_comment_idToforum_comments: { order_id: orderId },
      },
    },
    select: { id: true, user_id: true },
  });

/** Der Creator hat unter der Frage geantwortet: Ist sie bezahlt und noch offen, gehört das Geld jetzt ihm. */
export async function answerQuestion(tx: DbLike, questionId: string, answerId: string) {
  // Antwort und Erstattung sperren dieselbe Zahlung. So entscheidet genau eine Seite über das Geld.
  const [payment] = await tx.$queryRaw<{ id: string }[]>`
    select p.id from forum_paid_questions q join payments p on p.order_id = q.order_id
    where q.comment_id = ${questionId}::uuid for update of p`;
  const { count } = await tx.forum_paid_questions.updateMany({
    where: { comment_id: questionId, status: 'open' },
    data: { status: 'answered', answer_comment_id: answerId, resolved_at: new Date() },
  });
  if (!count || !payment) return;
  await tx.transfers.updateMany({
    where: { payment_id: payment.id, status: 'awaiting_delivery' },
    data: { status: 'scheduled' },
  });
}

/**
 * Erstattet bezahlte Fragen, deren Frist ohne Antwort abgelaufen ist oder die es nicht mehr gibt, weil die Frage, das
 * Thema oder das Forum gelöscht oder entfernt wurde. Ergibt die Bestellungen.
 */
export async function refundQuestions(db: Db, report: (err: unknown, id: string) => void) {
  const due = await db.$queryRaw<{ order_id: string; payment_id: string; gone: boolean }[]>`
    select * from (
      select q.order_id, p.id as payment_id, q.answer_due_at,
        (c.id is null or c.deleted_at is not null or c.status in ('removed', 'blocked')
          or t.deleted_at is not null or t.status in ('removed', 'blocked') or f.deleted_at is not null) as gone
      from forum_paid_questions q
      join payments p on p.order_id = q.order_id
      left join forum_comments c on c.id = q.comment_id
      left join forum_threads t on t.id = c.thread_id
      left join forums f on f.id = t.forum_id
      -- Bei einem Streitfall entscheidet die Bank.
      where q.status = 'open' and p.status in ('succeeded', 'partially_refunded')
    ) open where gone or answer_due_at < now()
    order by answer_due_at
    limit 50`;
  const done: string[] = [];
  for (const { order_id, payment_id, gone } of due) {
    try {
      const refunded = await db.$transaction(async (tx) => {
        await tx.$queryRaw`select id from payments where id = ${payment_id}::uuid for update`;
        const { count } = await tx.forum_paid_questions.updateMany({
          where: { order_id, status: 'open' },
          data: { status: 'refunded', resolved_at: new Date() },
        });
        if (!count) return false;
        try {
          await requestRefund(tx, {
            paymentId: payment_id,
            reason: gone ? 'question_removed' : 'question_unanswered',
          });
        } catch (err) {
          // Der Creator hat schon alles erstattet, nur Stripe hat es noch nicht bestätigt.
          if (!(err instanceof RefundError)) throw err;
        }
        return true;
      });
      if (refunded) done.push(order_id);
    } catch (err) {
      report(err, order_id);
    }
  }
  return done;
}
