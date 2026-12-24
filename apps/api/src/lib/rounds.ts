import { ROUND_ANSWER_DAYS, ROUND_DAYS_MAX, roundState } from '@aera/core/forum';
import { PRICE_MAX, PRICE_MIN } from '@aera/core/onboarding';
import type { creators, DbLike, Prisma } from '@aera/db';
import { z } from 'zod';
import { isMinor } from './birth-date';
import { paidOffersVisible } from './creators';
import { money } from './fan-views';
import {
  canOpenThread,
  forumInclude,
  moderates,
  moderatorsAmong,
  type CommentRow,
  type ForumViewer,
} from './forum';
import { forumBlocks, judge, requireRight } from './forum-write';
import { invalidField, notFound, Problem } from './problem';

/*
 * Fragerunden (FO-18): ein Thema mit Zeitraum. Die Einträge der obersten Ebene sind Fragen, der Creator antwortet
 * darunter. Gekauft wird eine Frage in der Kasse; was danach geschieht, steht in @aera/db/forum.
 */

const DAY = 24 * 3600_000;

export const roundBody = z.strictObject({
  /** Ohne Angabe beginnt sie sofort. */
  starts_at: z.iso.datetime({ offset: true }).nullable().optional(),
  ends_at: z.iso.datetime({ offset: true }),
  prices: z
    .array(
      z.strictObject({
        currency: z.enum(['CHF', 'EUR', 'USD']),
        amount_minor: z.number().int().min(PRICE_MIN).max(PRICE_MAX),
      }),
    )
    .max(3)
    .refine((list) => new Set(list.map((p) => p.currency)).size === list.length, 'Jede Währung einmal')
    .default([]),
});

/** Prüft den Zeitraum einer neuen Runde. */
export function roundTimes({ starts_at, ends_at }: z.infer<typeof roundBody>) {
  const now = Date.now();
  const starts = starts_at ? new Date(starts_at) : new Date(now);
  const ends = new Date(ends_at);
  // Beim Ausfüllen vergeht Zeit; ein eben verstrichener Beginn heisst «jetzt».
  if (starts.getTime() < now - DAY)
    throw invalidField('round.starts_at', 'in_past', 'Der Beginn liegt in der Vergangenheit');
  if (ends.getTime() <= now)
    throw invalidField('round.ends_at', 'in_past', 'Das Ende liegt in der Vergangenheit');
  if (ends <= starts) throw invalidField('round.ends_at', 'before_start', 'Das Ende liegt vor dem Anfang');
  if (ends.getTime() - starts.getTime() > ROUND_DAYS_MAX * DAY)
    throw invalidField('round.ends_at', 'too_long', `Höchstens ${ROUND_DAYS_MAX} Tage`);
  return { starts_at: starts, ends_at: ends };
}

/** Ob dieser Creator jetzt Fragen verkaufen kann. Unter 18 gibt es das nie (ON-9). */
async function sellsQuestions(db: DbLike, creator: creators) {
  const owner = await db.users.findUniqueOrThrow({ where: { id: creator.owner_user_id } });
  return !isMinor(owner.birth_date) && (await paidOffersVisible(db, creator.id));
}

/** Schema `QuestionRound` je Thema. */
export async function roundViews(
  db: DbLike,
  creator: creators,
  threads: { id: string; type: string; locked_at: Date | null }[],
  viewer: ForumViewer,
) {
  const ids = threads.filter((thread) => thread.type === 'questions').map((thread) => thread.id);
  if (!ids.length) return new Map<string, null>();
  const [rounds, counts, sells] = await Promise.all([
    db.forum_question_rounds.findMany({
      where: { thread_id: { in: ids } },
      include: { forum_question_prices: { orderBy: { currency: 'asc' } } },
    }),
    db.$queryRaw<{ id: string; questions: number; answered: number; paid_open: number }[]>`
      select c.thread_id as id, count(*)::int as questions,
        count(*) filter (where exists (select 1 from forum_comments a where a.parent_id = c.id
          and a.user_id = ${creator.owner_user_id}::uuid and a.status = 'visible' and a.deleted_at is null))::int as answered,
        count(*) filter (where exists (select 1 from forum_paid_questions q
          where q.comment_id = c.id and q.status = 'open'))::int as paid_open
      from forum_comments c
      where c.thread_id = any(${ids}::uuid[]) and c.parent_id is null and c.status = 'visible' and c.deleted_at is null
      group by 1`,
    sellsQuestions(db, creator),
  ]);
  return new Map(
    rounds.map((round) => {
      const count = counts.find((row) => row.id === round.thread_id);
      const locked = threads.find((thread) => thread.id === round.thread_id)?.locked_at != null;
      return [
        round.thread_id,
        {
          starts_at: round.starts_at,
          ends_at: round.ends_at,
          state: roundState(round, locked),
          prices: sells ? round.forum_question_prices.map((p) => money(p.amount_minor, p.currency)) : [],
          answer_days: ROUND_ANSWER_DAYS,
          question_count: count?.questions ?? 0,
          answered_count: count?.answered ?? 0,
          /** Nur für Creator und Moderation. */
          paid_open_count: moderates(viewer) ? (count?.paid_open ?? 0) : null,
        },
      ];
    }),
  );
}

/** Ob eine Fragerunde jetzt Fragen annimmt; sonst bricht es ab. */
export async function requireOpenRound(db: DbLike, thread: { id: string; locked_at: Date | null }) {
  const round = await db.forum_question_rounds.findUniqueOrThrow({ where: { thread_id: thread.id } });
  const state = roundState(round, thread.locked_at !== null);
  if (state === 'upcoming')
    throw new Problem(409, 'round_not_open', 'Diese Fragerunde hat noch nicht begonnen');
  if (state === 'closed') throw new Problem(409, 'round_closed', 'Diese Fragerunde ist zu Ende');
}

/** Zeigt zu jeder Frage, ob sie bezahlt und ob sie beantwortet ist (Schema `ForumComment.question`). */
export async function questionViews(db: DbLike, creator: creators, rows: CommentRow[], viewer: ForumViewer) {
  const roots = rows.filter((row) => row.parent_id === null);
  const threads = await db.forum_threads.findMany({
    where: { id: { in: [...new Set(roots.map((row) => row.thread_id))] }, type: 'questions' },
    select: { id: true },
  });
  const ids = roots.filter((row) => threads.some((t) => t.id === row.thread_id)).map((row) => row.id);
  if (!ids.length) return () => null;
  const [paid, answers] = await Promise.all([
    db.forum_paid_questions.findMany({
      where: { comment_id: { in: ids } },
      include: { orders: { select: { user_id: true, total_minor: true, currency: true } } },
    }),
    db.forum_comments.findMany({
      where: { parent_id: { in: ids }, user_id: creator.owner_user_id, status: 'visible', deleted_at: null },
      select: { parent_id: true },
    }),
  ]);
  return ({ id }: CommentRow) => {
    if (!ids.includes(id)) return null;
    const sale = paid.find((row) => row.comment_id === id);
    // Betrag und Frist gehen nur den Creator und die Person an, die gefragt hat.
    const involved = sale && (viewer.role === 'creator' || sale.orders.user_id === viewer.userId);
    return {
      answered: answers.some((answer) => answer.parent_id === id),
      paid: sale !== undefined && sale.status !== 'refunded',
      sale: involved
        ? {
            status: sale.status,
            amount: money(sale.orders.total_minor, sale.orders.currency),
            answer_due_at: sale.answer_due_at,
          }
        : null,
    };
  };
}

/** Runde, in der gerade Fragen zu kaufen sind. */
export async function findPaidRound(db: DbLike, creator: creators, threadId: string) {
  const thread = await db.forum_threads.findFirst({
    where: {
      id: threadId,
      creator_id: creator.id,
      type: 'questions',
      status: 'visible',
      deleted_at: null,
      forums: { deleted_at: null },
    },
    include: {
      forums: { select: { slug: true, kind: true } },
      forum_question_rounds: { include: { forum_question_prices: true } },
    },
  });
  if (!thread) return null;
  await requireOpenRound(db, thread);
  if (!(await sellsQuestions(db, creator))) return null;
  return { thread, prices: thread.forum_question_rounds!.forum_question_prices };
}

/** Darf diese Person hier fragen, und muss die Moderation die Frage zuerst freigeben? Was gar nicht geht, bricht ab. */
export async function questionHeld(
  db: DbLike,
  creator: creators,
  { threadId, blocks }: { threadId: string; blocks: Prisma.InputJsonArray },
  userId: string,
) {
  if (!(await canOpenThread(db, userId, threadId))) throw notFound();
  const { forums: forum } = await db.forum_threads.findUniqueOrThrow({
    where: { id: threadId },
    include: { forums: { include: forumInclude } },
  });
  const moderator = (await moderatorsAmong(db, creator.id, [userId])).length > 0;
  const viewer: ForumViewer = { readerId: userId, userId, role: moderator ? 'moderator' : 'fan' };
  await requireRight(db, forum, viewer, 'comment');
  const draft = { kind: 'comment', blocks: forumBlocks.parse(blocks) } as const;
  return (await judge(db, forum, viewer, draft)) === 'pending';
}

/** Womit der Creator schon Geld verdient hat, bleibt stehen: die Antwort auf eine bezahlte Frage und ihr Thema. */
export async function requireUnsold(db: DbLike, where: Prisma.forum_paid_questionsWhereInput) {
  if (await db.forum_paid_questions.count({ where: { ...where, status: 'answered' } }))
    throw new Problem(409, 'question_answered', 'Bezahlte Antworten lassen sich nicht löschen, nur ändern');
}
