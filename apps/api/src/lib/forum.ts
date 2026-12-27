import { loyaltyBadges } from '@aera/db/loyalty';
import type { ForumAction, ForumKind } from '@aera/core/forum';
import { placeholderLines } from '@aera/core/page';
import type { PageLocale as Locale } from '@aera/core/translation';
import { textBlocks, textLines } from '@aera/core/rich-text';
import { Prisma, type creators, type DbLike } from '@aera/db';
import type { FastifyRequest } from 'fastify';
import type { Env } from '../env';
import { isStaff, needsSecondFactor } from '../plugins/sessions';
import { creatorImages, isOwner } from './creators';
import { imageView, memberImage, packAvatars, userImage } from './images';
import { mediaView } from './media';
import { postInclude, postViews } from './posts';
import { priceView } from './prices';
import { notFound, Problem } from './problem';
import { questionViews, roundViews } from './rounds';
import { byPrice, monthlyPrice, tierInclude } from './tiers';

export interface ForumViewer {
  /** Wer liest, auch als Gast. */
  readerId: string | null;
  /** Wer schreiben kann: ein Konto mit bestätigter E-Mail. */
  userId: string | null;
  role: 'creator' | 'moderator' | 'fan' | 'visitor';
}
export const moderates = ({ role }: ForumViewer) => role === 'creator' || role === 'moderator';

export async function forumViewer(
  db: DbLike,
  { auth }: FastifyRequest,
  creatorId: string,
): Promise<ForumViewer> {
  const readerId = auth?.userId ?? null;
  const userId = auth && !auth.isGuest ? auth.userId : null;
  if (isOwner(auth, creatorId)) return { readerId, userId, role: 'creator' };
  const moderator =
    auth &&
    userId &&
    !needsSecondFactor(auth) &&
    (await moderatorsAmong(db, creatorId, [userId])).length > 0 &&
    // Ernannte brauchen den zweiten Faktor nur, wenn sie einen haben. Im Team ist er Pflicht (ST-9).
    (auth.mfaVerified ||
      (await db.forum_moderators.count({ where: { creator_id: creatorId, user_id: userId } })) > 0);
  return { readerId, userId, role: moderator ? 'moderator' : userId ? 'fan' : 'visitor' };
}

/** Wer von diesen Personen hier moderiert: der Creator, Ernannte und die Moderation aus seinem Team. */
export async function moderatorsAmong(db: DbLike, creatorId: string, ids: string[]) {
  const rows = await db.$queryRaw<{ id: string }[]>`
    select id from unnest(${ids}::uuid[]) as id where is_moderator(id, ${creatorId}::uuid)`;
  return rows.map((row) => row.id);
}

export async function requireModerator(db: DbLike, request: FastifyRequest, creatorId: string) {
  const viewer = await forumViewer(db, request, creatorId);
  if (!moderates(viewer)) throw new Problem(403, 'forbidden', 'Das kann nur die Moderation');
  return { ...viewer, userId: viewer.userId! };
}

/** Was die Person in diesen Foren darf. Es entscheidet allein `forum_allows` in der Datenbank. */
export async function forumRights(db: DbLike, viewer: ForumViewer, ids: string[]) {
  const rows = await db.$queryRaw<({ id: string } & Record<ForumAction, boolean>)[]>`
    select f.id, forum_allows(${viewer.readerId}::uuid, f.id, 'read') as read,
      forum_allows(${viewer.userId}::uuid, f.id, 'thread') as thread,
      forum_allows(${viewer.userId}::uuid, f.id, 'comment') as comment
    from forums f where f.id = any(${ids}::uuid[])`;
  return new Map(rows.map((row) => [row.id, row]));
}

export const canOpenThread = async (db: DbLike, userId: string | null, id: string) => {
  const [row] = await db.$queryRaw<{ ok: boolean }[]>`
    select can_access(${userId}::uuid, 'forum_thread', ${id}::uuid) as ok`;
  return row?.ok === true;
};

/** Laufende Einschränkung; eine Sperre wiegt schwerer als Stummschalten. */
export async function activeBan(db: DbLike, creator_id: string, user_id: string | null) {
  if (!user_id) return null;
  const rows = await db.community_bans.findMany({
    where: { creator_id, user_id, lifted_at: null, OR: [{ ends_at: null }, { ends_at: { gt: new Date() } }] },
    orderBy: { created_at: 'desc' },
  });
  return rows.find((row) => row.kind === 'ban') ?? rows[0] ?? null;
}

/** Schema `CommunityViewer`. */
export async function viewerView(db: DbLike, creator: creators, viewer: ForumViewer) {
  const { userId, role } = viewer;
  const [user, ban, unread] = await Promise.all([
    userId && role !== 'creator' ? db.users.findUnique({ where: { id: userId } }) : null,
    activeBan(db, creator.id, userId),
    userId
      ? db.community_notices.count({
          where: { user_id: userId, creator_id: creator.id, thread_id: { not: null }, read_at: null },
        })
      : 0,
  ]);
  return {
    user_id: userId,
    role,
    needs_name: user !== null && user.display_name === null,
    ban: ban && { kind: ban.kind, reason: ban.reason, ends_at: ban.ends_at },
    unread_notices: unread,
  };
}

// ───────────────────────────── Foren ─────────────────────────────

export const forumInclude = {
  forum_access_rules: { orderBy: { id: 'asc' } },
  forum_auto_rules: true,
  forum_flairs: { orderBy: [{ kind: 'desc' }, { position: 'asc' }] },
  media_assets: true,
} satisfies Prisma.forumsInclude;
export type ForumRow = Prisma.forumsGetPayload<{ include: typeof forumInclude }>;

const flairView = ({ id, kind, label, color }: ForumRow['forum_flairs'][number]) => ({
  id,
  kind,
  label,
  color,
});

/** Schema `ForumSettings`: alles, was der Creator einstellt. */
export const forumSettings = (env: Env, forum: ForumRow) => ({
  id: forum.id,
  kind: forum.kind,
  name: forum.name,
  slug: forum.slug,
  description: forum.description,
  icon: forum.icon,
  cover: imageView(env, forum.media_assets),
  rules: forum.rules,
  titles_public: forum.titles_public,
  show_ranking: forum.show_ranking,
  access: forum.forum_access_rules.map(({ action, kind, tier_id }) => ({ action, kind, tier_id })),
  auto: {
    approve_first: forum.forum_auto_rules!.approve_first,
    min_account_days: forum.forum_auto_rules!.min_account_days,
    min_reputation: forum.forum_auto_rules!.min_reputation,
    links: forum.forum_auto_rules!.links,
    seconds_between: forum.forum_auto_rules!.seconds_between,
  },
  flairs: forum.forum_flairs.map(flairView),
});

/** Schema `Forum`: was Besucher sehen. Ist etwas gesperrt, nennt `offers` den günstigsten Weg dazu. */
export async function forumViews(
  db: DbLike,
  env: Env,
  creator: creators,
  rows: ForumRow[],
  viewer: ForumViewer,
) {
  const ids = rows.map((r) => r.id);
  const [rights, tiers, unread, counts, wikis, watches] = await Promise.all([
    forumRights(db, viewer, ids),
    db.tiers.findMany({ where: { creator_id: creator.id, status: 'published' }, include: tierInclude }),
    unreadChats(db, viewer, rows),
    db.forum_threads.groupBy({
      by: ['forum_id'],
      where: { type: { not: 'chat' }, forum_id: { in: ids }, status: 'visible', deleted_at: null },
      _count: true,
      _max: { created_at: true },
    }),
    db.forum_wiki_pages.findMany({
      where: { forum_id: { in: ids }, blocks: { not: [] } },
      select: { forum_id: true },
    }),
    viewer.userId
      ? db.forum_members.findMany({
          where: { user_id: viewer.userId, forum_id: { in: ids } },
          select: { forum_id: true, notifications: true },
        })
      : [],
  ]);
  tiers.sort(byPrice(creator.default_currency));
  const offer = (forum: ForumRow, action: ForumAction) => {
    const rules = forum.forum_access_rules.filter((rule) => rule.action === action);
    if (rules.some((rule) => rule.kind !== 'tier')) return { kind: 'follow', tier: null };
    const tier = tiers.find((t) => rules.some((rule) => rule.tier_id === t.id));
    if (!tier) return null;
    const price = monthlyPrice(tier, creator.default_currency);
    return { kind: 'tier', tier: { id: tier.id, name: tier.name, price: price ? priceView(price) : null } };
  };
  return rows.map((forum) => {
    const allowed = rights.get(forum.id);
    const count = counts.find((c) => c.forum_id === forum.id);
    const can = (action: ForumAction) => allowed?.[action] === true;
    return {
      id: forum.id,
      kind: forum.kind,
      name: forum.name,
      slug: forum.slug,
      description: forum.description,
      icon: forum.icon,
      cover: imageView(env, forum.media_assets),
      rules: forum.rules,
      titles_public: forum.titles_public,
      show_ranking: forum.show_ranking,
      flairs: forum.forum_flairs.map(flairView),
      links: forum.forum_auto_rules?.links ?? 'allowed',
      read_public: forum.forum_access_rules.some((r) => r.action === 'read' && r.kind === 'public'),
      can_read: can('read'),
      notifications: watches.find((w) => w.forum_id === forum.id)?.notifications ?? 'personal',
      can_thread: can('thread'),
      can_comment: can('comment'),
      offers: {
        read: can('read') ? null : offer(forum, 'read'),
        thread: can('thread') ? null : offer(forum, 'thread'),
        comment: can('comment') ? null : offer(forum, 'comment'),
      },
      unread: can('read') ? (unread.get(forum.id) ?? 0) : 0,
      has_wiki: can('read') && wikis.some((wiki) => wiki.forum_id === forum.id),
      thread_count: count?._count ?? 0,
      last_thread_at: count?._max.created_at ?? null,
    };
  });
}

/** Neue Nachrichten je Kanal seit dem letzten Besuch, höchstens 100. Wer noch nie da war, hat nichts verpasst. */
async function unreadChats(db: DbLike, { userId }: ForumViewer, rows: ForumRow[]) {
  const ids = rows.filter((row) => row.kind === 'chat').map((row) => row.id);
  if (!userId || !ids.length) return new Map<string, number>();
  const found = await db.$queryRaw<{ forum_id: string; count: number }[]>`
    select r.forum_id, (select count(*)::int from (
      select from forum_threads t join forum_comments c on c.thread_id = t.id
      where t.forum_id = r.forum_id and t.type = 'chat' and c.parent_id is null and c.created_at > r.read_at
        and c.user_id <> r.user_id and c.status = 'visible' and c.deleted_at is null limit 100) x) as count
    from chat_reads r where r.user_id = ${userId}::uuid and r.forum_id = any(${ids}::uuid[])`;
  return new Map(found.map((row) => [row.forum_id, row.count]));
}

/** Ohne eingeschalteten Bereich sieht nur der Creator seine Foren. */
export async function openForum(
  db: DbLike,
  request: FastifyRequest,
  where: { id: string } | { slug: string; kind: ForumKind; creators: { handle: string } },
) {
  const forum = await db.forums.findFirst({
    where: { ...where, deleted_at: null },
    include: { ...forumInclude, creators: true },
  });
  if (!forum) throw notFound();
  const { creators: creator } = forum;
  const viewer = await forumViewer(db, request, creator.id);
  if (viewer.role !== 'creator' && !(await forumsOpen(db, creator))) throw notFound();
  return { forum, creator, viewer };
}
export const forumsOpen = async (db: DbLike, creator: creators) =>
  creator.status === 'published' &&
  (await db.creator_features.count({ where: { creator_id: creator.id, feature: 'forum', enabled: true } })) >
    0;

// ───────────────────────────── Personen ─────────────────────────────

interface Entry {
  forum_id: string;
  user_id: string;
}
const months = (since: Date) => {
  const now = new Date();
  const full = (now.getFullYear() - since.getFullYear()) * 12 + now.getMonth() - since.getMonth();
  return Math.max(0, now.getDate() < since.getDate() ? full - 1 : full);
};

/** Schema `CommunityAuthor` je Eintrag: Name, Rolle, Kennzeichen und Abzeichen für Stufe und Dauer (FO-9, C-4). */
export async function authorViews(db: DbLike, env: Env, creator: creators, entries: Entry[]) {
  const ids = [...new Set(entries.map((e) => e.user_id))];
  const forumIds = [...new Set(entries.map((e) => e.forum_id))];
  const [users, moderators, members, tiers, badges, images, avatarOf] = await Promise.all([
    db.users.findMany({
      where: { id: { in: ids } },
      select: { id: true, display_name: true, status: true, ...userImage },
    }),
    moderatorsAmong(db, creator.id, ids),
    db.forum_members.findMany({
      where: { forum_id: { in: forumIds }, user_id: { in: ids } },
      include: { forum_flairs: true },
    }),
    // Die höchste laufende Stufe; die Dauer zählt ab der ersten der Mitgliedschaften, die noch laufen.
    db.$queryRaw<{ user_id: string; name: string; since: Date }[]>`
      select distinct on (e.user_id) e.user_id, t.name,
        least(min(e.starts_at) over (partition by e.user_id),
          min(s.created_at) over (partition by e.user_id)) as since
      from entitlements e join tiers t on t.id = e.resource_id
      left join subscriptions s on s.creator_id = e.creator_id and s.user_id = e.user_id and s.ended_at is null and s.status <> 'incomplete'
      where e.creator_id = ${creator.id}::uuid and e.user_id = any(${ids}::uuid[]) and e.resource_type = 'tier'
        and e.revoked_at is null and e.starts_at <= now() and (e.ends_at is null or e.ends_at > now())
      order by e.user_id, t.rank desc`,
    loyaltyBadges(db, [creator.id], ids),
    ids.includes(creator.owner_user_id) ? creatorImages(db, env, creator) : null,
    packAvatars(db, env, creator),
  ]);
  return ({ forum_id, user_id }: Entry) => {
    const byCreator = user_id === creator.owner_user_id;
    const user = users.find((u) => u.id === user_id);
    const member = members.find((m) => m.user_id === user_id && m.forum_id === forum_id);
    const tier = byCreator ? undefined : tiers.find((t) => t.user_id === user_id);
    const flair = member?.forum_flairs;
    return {
      user_id,
      name: byCreator ? creator.name : (user?.display_name ?? ''),
      avatar: byCreator ? (images?.avatar ?? null) : user ? memberImage(env, avatarOf, user) : null,
      role: byCreator ? 'creator' : moderators.includes(user_id) ? 'moderator' : 'member',
      flair: flair ? { id: flair.id, label: flair.label, color: flair.color } : null,
      reputation: member?.reputation ?? 0,
      badge: tier ? { tier: tier.name, months: months(tier.since) } : null,
      /** Für die Treue (B-5), das jüngste zuerst. */
      loyalty: badges(creator.id, user_id),
    };
  };
}
export type AuthorOf = Awaited<ReturnType<typeof authorViews>>;

// ───────────────────────────── Themen ─────────────────────────────

const EXCERPT_LENGTH = 280;
/** Anfang des Textes für Listen. Spoiler und Code bleiben draussen. */
export function excerptOf(blocks: unknown) {
  const text = textBlocks(blocks as { kind: string; content: unknown }[])
    .filter((block) => block.kind !== 'code')
    .flatMap((block) =>
      textLines(block.content).map((line) => line.map((run) => (run.spoiler ? '…' : run.text)).join('')),
    )
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
  return text.length > EXCERPT_LENGTH ? `${text.slice(0, EXCERPT_LENGTH).trimEnd()}…` : text;
}

/** Text für die Suche und die Wortfilter. */
export const plainText = (blocks: { content: { text: string } }[]) =>
  blocks.map((block) => block.content.text).join('\n');

export const threadInclude = {
  forums: { select: { id: true, name: true, slug: true } },
  forum_flairs: true,
  forum_thread_media: { orderBy: { position: 'asc' }, include: { media_assets: true } },
  forum_poll_options: {
    orderBy: { position: 'asc' },
    include: { _count: { select: { forum_poll_votes: true } } },
  },
} satisfies Prisma.forum_threadsInclude;
export type ThreadRow = Prisma.forum_threadsGetPayload<{ include: typeof threadInclude }>;

/**
 * Themen, die in einer Liste stehen dürfen: Sichtbares für alle, Wartendes und Entferntes nur für die Moderation und
 * wer es geschrieben hat. Ein Thema aus einem Beitrag erscheint, solange der Beitrag zu sehen ist.
 */
export const listedThreads = (viewer: ForumViewer) => Prisma.sql`t.deleted_at is null
  and (t.status = 'visible' or t.status in ('pending', 'removed')
    and (${moderates(viewer)} or t.user_id = ${viewer.readerId}::uuid))
  and (t.post_id is null or exists (select 1 from posts p where p.id = t.post_id and p.deleted_at is null
    and (p.status = 'published' and p.locked_visibility <> 'hidden'
      or p.status in ('published', 'archived') and can_access(${viewer.readerId}::uuid, 'post', p.id))))`;

/** Schema `ForumThread`. `readable` nennt die Foren, die diese Person lesen darf; sonst bleiben nur Titel und Milchglas. */
export async function threadViews(
  db: DbLike,
  env: Env,
  creator: creators,
  rows: ThreadRow[],
  viewer: ForumViewer,
  { readable, locale, full = false }: { readable: Set<string>; locale: Locale; full?: boolean },
) {
  const { readerId, userId } = viewer;
  const open = rows.filter((row) => readable.has(row.forum_id));
  const ids = open.map((row) => row.id);
  const postIds = open.flatMap((row) => row.post_id ?? []);
  const [authorOf, votes, follows, ballots, posts, rounds] = await Promise.all([
    authorViews(db, env, creator, open),
    userId ? db.forum_votes.findMany({ where: { user_id: userId, thread_id: { in: ids } } }) : [],
    userId ? db.forum_thread_follows.findMany({ where: { user_id: userId, thread_id: { in: ids } } }) : [],
    userId ? db.forum_poll_votes.findMany({ where: { user_id: userId, thread_id: { in: ids } } }) : [],
    postIds.length
      ? db.posts
          .findMany({ where: { id: { in: postIds } }, include: postInclude })
          .then((found) => postViews(db, env, creator, found, { kind: 'user', userId: readerId }, locale))
      : [],
    roundViews(db, creator, open, viewer),
  ]);
  return rows.map((row) => {
    const locked = !readable.has(row.forum_id);
    const post = posts.find((p) => p.id === row.post_id) ?? null;
    const follow = follows.find((f) => f.thread_id === row.id);
    const mine = ballots.filter((b) => b.thread_id === row.id).map((b) => b.option_id);
    const closed = row.poll_closes_at !== null && row.poll_closes_at <= new Date();
    const media = row.forum_thread_media.filter(({ media_assets: m }) => m.deleted_at === null);
    const ready = media.filter(({ media_assets: m }) => m.status === 'ready');
    return {
      id: row.id,
      forum: row.forums,
      type: row.type,
      title: row.title,
      slug: row.slug,
      status: row.status,
      status_reason: row.status === 'removed' && !locked ? row.status_reason : null,
      flair: row.forum_flairs && (({ id, label, color }) => ({ id, label, color }))(row.forum_flairs),
      announcement: row.is_announcement,
      pinned: row.pinned_at !== null,
      closed: row.locked_at !== null,
      answered: row.answer_comment_id !== null,
      comment_count: row.comment_count,
      created_at: row.created_at,
      edited: row.edited_at !== null,
      locked,
      placeholder_line_lengths: locked ? placeholderLines([row.search_text.length]) : [],
      blurred_images: locked
        ? ready
            .filter(({ media_assets: m }) => m.kind === 'image')
            .slice(0, 1)
            .map(({ media_id, media_assets: m }) => ({
              media_id,
              url: `${env.WEB_ORIGIN}/v1/images/${media_id}/blur`,
              width: m.width,
              height: m.height,
              alt: null,
            }))
        : [],
      ...(locked
        ? {
            author: null,
            mine: false,
            score: null,
            vote: 0,
            saved: false,
            following: false,
            excerpt: '',
            blocks: null,
            media: [],
            media_pending: false,
            link: null,
            poll: null,
            post: null,
            round: null,
            answer_comment_id: null,
          }
        : {
            author: authorOf(row),
            mine: row.user_id === userId,
            score: row.score,
            vote: votes.find((v) => v.thread_id === row.id)?.value ?? 0,
            saved: Boolean(follow?.saved_at),
            following: Boolean(follow?.followed_at),
            excerpt: post ? (post.excerpt ?? '') : excerptOf(row.blocks),
            blocks: full && !post ? row.blocks : null,
            media: ready.map(({ media_assets: m }) => mediaView(m)),
            media_pending: media.some(({ media_assets: m }) => m.status === 'processing'),
            link: row.link_url
              ? { url: row.link_url, title: row.link_title, description: row.link_description }
              : null,
            poll: row.forum_poll_options.length
              ? {
                  multiple_choice: row.poll_multiple,
                  closes_at: row.poll_closes_at,
                  options: row.forum_poll_options.map((o) => ({
                    id: o.id,
                    label: o.label,
                    votes: mine.length || closed ? o._count.forum_poll_votes : null,
                  })),
                  my_option_ids: mine,
                }
              : null,
            post,
            round: rounds.get(row.id) ?? null,
            answer_comment_id: row.answer_comment_id,
          }),
    };
  });
}

/** Themen in der Reihenfolge der IDs. */
export async function threadRows(db: DbLike, ids: string[]) {
  const rows = await db.forum_threads.findMany({ where: { id: { in: ids } }, include: threadInclude });
  return ids.flatMap((id) => rows.find((row) => row.id === id) ?? []);
}

// ───────────────────────────── Antworten ─────────────────────────────

export type CommentRow = Prisma.forum_commentsGetPayload<object>;

/** Was jemand von den Antworten sieht. Von anderem bleibt ein Platzhalter, solange darunter etwas steht. */
export const seesComment = (
  viewer: ForumViewer,
  row: Pick<CommentRow, 'deleted_at' | 'status' | 'user_id'>,
) =>
  row.deleted_at === null &&
  (row.status === 'visible' ||
    (['pending', 'removed'].includes(row.status) && (moderates(viewer) || row.user_id === viewer.userId)));

/** Schema `ForumComment`. `reply_count` zählt die direkten Antworten, auch solche, die noch nicht geladen sind. */
export async function commentTreeViews(
  db: DbLike,
  env: Env,
  creator: creators,
  rows: (CommentRow & { reply_count: number })[],
  viewer: ForumViewer,
) {
  const shown = rows.filter((row) => seesComment(viewer, row));
  const [authorOf, questionOf, votes] = await Promise.all([
    authorViews(db, env, creator, shown),
    questionViews(db, creator, shown, viewer),
    viewer.userId
      ? db.forum_votes.findMany({
          where: { user_id: viewer.userId, comment_id: { in: shown.map((row) => row.id) } },
        })
      : [],
  ]);
  return rows.map((row) => {
    const base = {
      id: row.id,
      thread_id: row.thread_id,
      parent_id: row.parent_id,
      depth: row.path.length,
      reply_count: row.reply_count,
      created_at: row.created_at,
    };
    if (!shown.includes(row))
      return {
        ...base,
        status: row.deleted_at ? 'deleted' : 'removed',
        status_reason: null,
        author: null,
        blocks: [],
        score: null,
        vote: 0,
        mine: false,
        edited: false,
        question: null,
      };
    return {
      ...base,
      status: row.status,
      status_reason: row.status === 'removed' ? row.status_reason : null,
      author: authorOf(row),
      blocks: row.blocks,
      score: row.score,
      vote: votes.find((v) => v.comment_id === row.id)?.value ?? 0,
      mine: row.user_id === viewer.userId,
      edited: row.edited_at !== null,
      question: questionOf(row),
    };
  });
}

/** Bild oder Video aus einem Thema. `readable`: ganz; sonst höchstens hinter Milchglas (M-13). */
export async function communityMediaAccess(
  db: DbLike,
  auth: FastifyRequest['auth'],
  mediaId: string,
): Promise<{ readable: boolean; blur: string } | undefined> {
  if (isStaff(auth)) return { readable: true, blur: 'medium' };
  const [row] = await db.$queryRaw<{ readable: boolean; glass: boolean; blur: string }[]>`
    select bool_or(can_access(${auth?.userId ?? null}::uuid, 'forum_thread', t.id)) as readable,
      bool_or(f.kind = 'forum' and t.status = 'visible' and f.titles_public and c.status = 'published') as glass,
      coalesce(min(c.preview_defaults ->> 'blur'), 'medium') as blur
    from (
      select thread_id from forum_thread_media where media_id = ${mediaId}::uuid
      union all select c.thread_id from forum_comment_media m join forum_comments c on c.id = m.comment_id
        where m.media_id = ${mediaId}::uuid and c.deleted_at is null
          and (c.status = 'visible' or c.status <> 'blocked'
            and (c.user_id = ${auth?.userId ?? null}::uuid or is_moderator(${auth?.userId ?? null}::uuid, c.creator_id)))
    ) m join forum_threads t on t.id = m.thread_id join forums f on f.id = t.forum_id
    join creators c on c.id = t.creator_id
    where t.deleted_at is null and f.deleted_at is null
    having count(*) > 0`;
  return row && (row.readable || row.glass) ? row : undefined;
}
