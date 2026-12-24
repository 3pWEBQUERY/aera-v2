import { loyaltyBadges } from '@aera/db/loyalty';
import { REACTIONS } from '@aera/core/page';
import type { creators, DbLike, Prisma } from '@aera/db';
import type { Env } from '../env';
import { creatorImages } from './creators';

type Target = 'post_id' | 'comment_id';
interface ReactionCount {
  emoji: string;
  count: number;
  mine: boolean;
}

/** Schema `ReactionCount` je Beitrag oder Kommentar, in der Reihenfolge der Auswahl. */
export async function reactionCounts(db: DbLike, target: Target, ids: string[], userId: string | null) {
  const result = new Map<string, ReactionCount[]>();
  if (!ids.length) return result;
  const where = { [target]: { in: ids } };
  const [rows, own] = await Promise.all([
    db.reactions.groupBy({ by: [target, 'emoji'], where, _count: { _all: true } }),
    userId ? db.reactions.findMany({ where: { ...where, user_id: userId } }) : [],
  ]);
  for (const id of ids) {
    result.set(
      id,
      REACTIONS.flatMap((emoji) => {
        const row = rows.find((r) => r[target] === id && r.emoji === emoji);
        const mine = own.some((r) => r[target] === id && r.emoji === emoji);
        return row ? [{ emoji, count: row._count._all, mine }] : [];
      }),
    );
  }
  return result;
}

/** Sichtbare Kommentare je Beitrag. Antworten auf Verborgenes oder Gelöschtes zählen nicht. */
export async function commentCounts(db: DbLike, postIds: string[]) {
  if (!postIds.length) return new Map<string, number>();
  const rows = await db.$queryRaw<{ post_id: string; count: number }[]>`
    select c.post_id, count(*)::int as count
    from comments c left join comments parent on parent.id = c.parent_id
    where c.post_id = any(${postIds}::uuid[]) and c.status = 'visible' and c.deleted_at is null
      and (parent.id is null or (parent.status = 'visible' and parent.deleted_at is null))
    group by c.post_id`;
  return new Map(rows.map((r) => [r.post_id, r.count]));
}

export interface CommentViewer {
  userId: string | null;
  /** Der Creator des Beitrags: sieht auch Verborgenes, pinnt an und verbirgt. */
  moderator: boolean;
}

/** Verborgenes sehen nur der Creator und, wer es geschrieben hat. Von der Plattform Gesperrtes sieht niemand. */
export const visibleComments = ({ userId, moderator }: CommentViewer): Prisma.commentsWhereInput => ({
  deleted_at: null,
  OR: [
    { status: 'visible' },
    ...(moderator ? [{ status: 'hidden' }] : userId ? [{ status: 'hidden', user_id: userId }] : []),
  ],
});

export const commentInclude = {
  users: { select: { id: true, display_name: true, status: true } },
} satisfies Prisma.commentsInclude;
type CommentRow = Prisma.commentsGetPayload<{ include: typeof commentInclude }>;

/** Schema `Comment` aus openapi.yaml. */
export async function commentViews(
  db: DbLike,
  env: Env,
  creator: creators,
  rows: CommentRow[],
  { userId }: CommentViewer,
) {
  const byCreator = (row: CommentRow) => row.by_team || row.user_id === creator.owner_user_id;
  const [reactions, badges, images] = await Promise.all([
    reactionCounts(
      db,
      'comment_id',
      rows.map((r) => r.id),
      userId,
    ),
    loyaltyBadges(db, [creator.id], [...new Set(rows.map((r) => r.user_id))]),
    rows.some(byCreator) ? creatorImages(db, env, creator) : null,
  ]);
  return rows.map((row) => ({
    id: row.id,
    post_id: row.post_id,
    parent_id: row.parent_id,
    author: {
      // Wer im Team geschrieben hat, erfährt draussen niemand.
      user_id: row.by_team ? creator.owner_user_id : row.user_id,
      name: byCreator(row) ? creator.name : (row.users.display_name ?? ''),
      avatar: byCreator(row) ? (images?.avatar ?? null) : null,
      is_creator: byCreator(row),
      loyalty: byCreator(row) ? [] : badges(creator.id, row.user_id),
    },
    body: row.body,
    pinned: row.pinned_at !== null,
    hidden: row.status === 'hidden',
    mine: row.user_id === userId,
    reactions: reactions.get(row.id) ?? [],
    created_at: row.created_at,
    edited: row.edited_at !== null,
  }));
}
