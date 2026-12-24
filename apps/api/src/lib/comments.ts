import { loyaltyBadges } from '@aera/db/loyalty';
import { COMMENT_REACTIONS, REACTIONS } from '@aera/core/page';
import { rulesOf } from '@aera/core/sales-rules';
import type { creators, DbLike, posts, Prisma } from '@aera/db';
import type { FastifyRequest } from 'fastify';
import type { Env } from '../env';
import { actsFor, isStaff, type Auth } from '../plugins/sessions';
import { creatorImages } from './creators';
import { memberImage, packAvatars, userImage } from './images';
import { mediaView } from './media';
import { activeBan } from './forum';
import { hasPaid } from './post-rules';
import { notFound, Problem } from './problem';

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
      (target === 'post_id' ? REACTIONS : COMMENT_REACTIONS).flatMap((emoji) => {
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

/** Beitrag, dessen Kommentare diese Person lesen darf. */
export async function openPost(db: DbLike, request: FastifyRequest, id: string) {
  const userId = request.auth?.userId ?? null;
  const [access] = await db.$queryRaw<{ ok: boolean }[]>`
    select can_access(${userId}::uuid, 'post', ${id}::uuid) as ok`;
  const post = await db.posts.findFirst({ where: { id, deleted_at: null }, include: { creators: true } });
  if (!post) throw notFound();
  const moderator = actsFor(request.auth, post.creator_id, ['moderation']);
  // Wer im Team moderiert, braucht keinen eigenen Zugang. Entwürfe bleiben ihm verborgen.
  if (!access?.ok && !(moderator && ['published', 'archived'].includes(post.status))) throw notFound();
  // Gäste lesen mit, zum Mitreden braucht es ein Konto mit bestätigter E-Mail.
  const viewer: CommentViewer = { userId: request.auth?.isGuest ? null : userId, moderator };
  return { post, creator: post.creators, viewer };
}

/** Auf Wunsch des Creators schreiben nur, die den Beitrag bezahlt haben (V-14). Mitlesen dürfen alle. */
export const mayTalk = async (db: DbLike, post: posts, { userId, moderator }: CommentViewer) =>
  moderator || !rulesOf(post).comments_buyers_only || hasPaid(db, post.id, userId);

/** Bricht mit dem Grund ab, wenn die Person hier nicht schreiben darf. */
export async function requireTalk(db: DbLike, post: posts, viewer: CommentViewer) {
  if (!post.comments_enabled)
    throw new Problem(409, 'comments_closed', 'Zu diesem Beitrag gibt es keine Kommentare');
  if (!(await mayTalk(db, post, viewer)))
    throw new Problem(403, 'comments_buyers_only', 'Hier reden nur Käufer mit');
  await requireNoBan(db, post.creator_id, viewer);
}

/** Wer auf dieser Seite stummgeschaltet oder gesperrt ist, schreibt und reagiert auch unter Beiträgen nicht. */
export async function requireNoBan(db: DbLike, creatorId: string, viewer: CommentViewer) {
  const ban = viewer.moderator ? null : await activeBan(db, creatorId, viewer.userId);
  if (ban) throw new Problem(403, ban.kind === 'ban' ? 'banned' : 'muted', 'Du kannst hier nicht schreiben');
}

/** Bild oder Video an einem Kommentar, für alle, die den Kommentar sehen. */
export async function commentMediaAccess(db: DbLike, auth: Auth | null, mediaId: string) {
  const uses = await db.comment_media.findMany({
    where: { media_id: mediaId, comments: { posts: { deleted_at: null } } },
    include: { comments: { include: { comments: true, posts: true } } },
  });
  for (const { comments: comment } of uses) {
    const { posts: post, comments: parent } = comment;
    const moderator = isStaff(auth) || actsFor(auth, post.creator_id, ['moderation']);
    const sees = (row: { deleted_at: Date | null; status: string; user_id: string } | null) =>
      !row ||
      (row.deleted_at === null &&
        (row.status === 'visible' ||
          (row.status === 'hidden' && (moderator || row.user_id === auth?.userId)) ||
          isStaff(auth)));
    if (!sees(comment) || !sees(parent)) continue;
    if (moderator) return true;
    const [access] = await db.$queryRaw<{ ok: boolean }[]>`
      select can_access(${auth?.userId ?? null}::uuid, 'post', ${post.id}::uuid) as ok`;
    if (access?.ok && post.comments_enabled) return true;
  }
  return false;
}

const writer = { select: { id: true, display_name: true, status: true } } as const;
const author = { select: { ...writer.select, ...userImage } } as const;
export const commentInclude = {
  users: author,
  comments_comments_reply_to_idTocomments: { include: { users: writer } },
  comment_media: {
    orderBy: { position: 'asc' },
    include: { media_assets: { include: { media_captions: true } } },
  },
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
  const byCreator = (row: { by_team: boolean; user_id: string }) =>
    row.by_team || row.user_id === creator.owner_user_id;
  const [reactions, badges, images, avatarOf] = await Promise.all([
    reactionCounts(
      db,
      'comment_id',
      rows.map((r) => r.id),
      userId,
    ),
    loyaltyBadges(db, [creator.id], [...new Set(rows.map((r) => r.user_id))]),
    rows.some(byCreator) ? creatorImages(db, env, creator) : null,
    packAvatars(db, env, creator),
  ]);
  /** Nennt, wem eine Antwort innerhalb des Gesprächs gilt, solange die andere noch zu sehen ist. */
  const replyTo = ({ comments_comments_reply_to_idTocomments: target }: CommentRow) =>
    target && target.status === 'visible' && !target.deleted_at
      ? { comment_id: target.id, name: byCreator(target) ? creator.name : (target.users.display_name ?? '') }
      : null;
  return rows.map((row) => ({
    id: row.id,
    post_id: row.post_id,
    parent_id: row.parent_id,
    reply_to: replyTo(row),
    author: {
      // Wer im Team geschrieben hat, erfährt draussen niemand.
      user_id: row.by_team ? creator.owner_user_id : row.user_id,
      name: byCreator(row) ? creator.name : (row.users.display_name ?? ''),
      avatar: byCreator(row) ? (images?.avatar ?? null) : memberImage(env, avatarOf, row.users),
      is_creator: byCreator(row),
      loyalty: byCreator(row) ? [] : badges(creator.id, row.user_id),
    },
    body: row.body,
    media: row.comment_media
      .filter(({ media_assets: m }) => m.status === 'ready' && !m.deleted_at)
      .map(({ media_assets: m }) => mediaView(m)),
    /** Ein Video wird noch umgewandelt. */
    media_pending: row.comment_media.some(({ media_assets: m }) => m.status === 'processing'),
    pinned: row.pinned_at !== null,
    hidden: row.status === 'hidden',
    mine: row.user_id === userId,
    reactions: reactions.get(row.id) ?? [],
    created_at: row.created_at,
    edited: row.edited_at !== null,
  }));
}
