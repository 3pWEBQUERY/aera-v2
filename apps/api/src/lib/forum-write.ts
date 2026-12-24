import { CHAT_TEXT_MAX, FORUM_TEXT_MAX, hasLink, matchFilter, THREAD_BLOCKS_MAX } from '@aera/core/forum';
import { forumContent } from '@aera/core/rich-text';
import { notifyChat, notifyUsers } from '@aera/core/realtime';
import { Prisma, type creators, type DbLike } from '@aera/db';
import type { FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { Context } from '../context';
import { activeBan, forumRights, moderates, plainText, type ForumRow, type ForumViewer } from './forum';
import { invalidField, Problem } from './problem';
import { rateLimit } from './rate-limit';

const block = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('paragraph'), content: forumContent.paragraph }),
  z.strictObject({ kind: z.literal('heading'), content: forumContent.heading }),
  z.strictObject({ kind: z.literal('list'), content: forumContent.list }),
  z.strictObject({ kind: z.literal('quote'), content: forumContent.quote }),
  z.strictObject({ kind: z.literal('code'), content: forumContent.code }),
]);
export const forumBlocks = z
  .array(block)
  .max(THREAD_BLOCKS_MAX)
  .refine((blocks) => plainText(blocks).length <= FORUM_TEXT_MAX, { message: 'Der Text ist zu lang' });
export type ForumBlocks = z.infer<typeof forumBlocks>;

/** Behält nur Erwähnungen, deren Text wirklich «@Name» der genannten Person ist. */
export async function checkMentions(db: DbLike, creator: creators, forumId: string, blocks: ForumBlocks) {
  const named = mentioned(blocks);
  if (!named.length) return blocks;
  const members = await db.forum_members.findMany({
    where: { forum_id: forumId, user_id: { in: named } },
    include: { users: { select: { display_name: true } } },
  });
  const names = new Map(members.map((m) => [m.user_id, m.users.display_name]));
  names.set(creator.owner_user_id, creator.name);
  return blocks.map((item) => {
    if (item.kind === 'code' || !item.content.styles) return item;
    const { text, styles } = item.content;
    const kept = styles.filter(
      (s) => s.type !== 'mention' || text.slice(s.from, s.to) === `@${names.get(s.user_id)}`,
    );
    return { ...item, content: { ...item.content, styles: kept } } as typeof item;
  });
}
const mentioned = (blocks: ForumBlocks) => [
  ...new Set(
    blocks.flatMap((item) =>
      item.kind === 'code'
        ? []
        : (item.content.styles ?? []).flatMap((s) => (s.type === 'mention' ? [s.user_id] : [])),
    ),
  ),
];

interface Draft {
  kind: 'thread' | 'comment';
  title?: string;
  blocks: ForumBlocks;
  link_url?: string | null;
  labels?: string[];
}

/**
 * Wortfilter und automatische Regeln (FO-14, FO-15). Ergibt, ob der Eintrag gleich erscheint oder auf Freigabe wartet;
 * was gar nicht geht, bricht ab. Für die Moderation gelten sie nicht.
 */
export async function judge(
  db: DbLike,
  forum: ForumRow,
  viewer: ForumViewer,
  draft: Draft,
  { editing = false } = {},
): Promise<'visible' | 'pending'> {
  if (moderates(viewer)) return 'visible';
  const auto = forum.forum_auto_rules!;
  const [user, member, filters] = await Promise.all([
    db.users.findUniqueOrThrow({ where: { id: viewer.userId! }, select: { created_at: true } }),
    db.forum_members.findUnique({
      where: { forum_id_user_id: { forum_id: forum.id, user_id: viewer.userId! } },
    }),
    db.word_filters.findMany({ where: { creator_id: forum.creator_id } }),
  ]);
  if (!editing) {
    if (Date.now() - user.created_at.getTime() < auto.min_account_days * 86_400_000)
      throw new Problem(403, 'account_too_new', 'Dieses Konto ist noch zu neu, um hier zu schreiben');
    if (draft.kind === 'thread' && (member?.reputation ?? 0) < auto.min_reputation)
      throw new Problem(403, 'reputation_too_low', 'Für eigene Themen fehlt noch Ansehen in diesem Forum');
  }
  const text = [draft.title, plainText(draft.blocks), draft.link_url, ...(draft.labels ?? [])].join('\n');
  const word = matchFilter(text, filters);
  if (word === 'block') throw invalidField('blocks', 'word_blocked', 'Der Text enthält ein gesperrtes Wort');
  const approved = member?.approved_count ?? 0;
  const link =
    approved === 0 && (Boolean(draft.link_url) || hasLink([{ content: { text } }, ...draft.blocks]));
  if (link && auto.links === 'blocked')
    throw invalidField('blocks', 'links_blocked', 'Links gehen hier erst nach dem ersten Beitrag');
  return word === 'hold' || (link && auto.links === 'held') || (!editing && approved < auto.approve_first)
    ? 'pending'
    : 'visible';
}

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

interface Written {
  thread_id: string;
  comment_id?: string;
  user_id: string;
  blocks: ForumBlocks;
}

/**
 * Mitteilungen zu einem Eintrag, der eben sichtbar wurde (FO-12): an Erwähnte, an die Person darüber und an alle, die
 * dem Thema folgen, im Kanal an alle aus derselben Unterhaltung. Jede erhält höchstens eine, und nur, wenn sie das Thema lesen darf.
 */
export async function announce(db: DbLike, entry: Written) {
  const { thread_id, comment_id = null, user_id: actor } = entry;
  return db.$queryRaw<{ id: string; user_id: string }[]>`
    insert into community_notices (creator_id, user_id, kind, actor_user_id, thread_id, comment_id)
    select t.creator_id, x.user_id, min(x.kind), ${actor}::uuid, t.id, ${comment_id}::uuid
    from forum_threads t, lateral (
      select unnest(${mentioned(entry.blocks)}::uuid[]) as user_id, 'mention' as kind
      union all select p.user_id, 'reply' from forum_comments c join forum_comments p on p.id = c.parent_id
        where c.id = ${comment_id}::uuid and p.deleted_at is null
      union all select f.user_id, 'reply' from forum_thread_follows f
        where f.thread_id = t.id and f.followed_at is not null and ${comment_id}::uuid is not null
      union all select o.user_id, 'reply' from forum_comments c join forum_comments o on o.parent_id = c.parent_id
        where c.id = ${comment_id}::uuid and t.type = 'chat' and o.status = 'visible' and o.deleted_at is null
    ) x join users u on u.id = x.user_id and u.status = 'active'
    where t.id = ${thread_id}::uuid and x.user_id <> ${actor}::uuid and can_access(x.user_id, 'forum_thread', t.id)
    group by t.creator_id, t.id, x.user_id
    returning id, user_id`;
}

/** Zeigt neue Mitteilungen sofort an und meldet sie per E-Mail. Fällt das aus, steht der Eintrag trotzdem. */
export async function deliverNotices(
  { redis, sendCommunityEmail, sendPush }: Pick<Context, 'redis' | 'sendCommunityEmail' | 'sendPush'>,
  request: FastifyRequest,
  notices: { id: string; user_id: string }[],
) {
  if (!notices.length) return;
  try {
    await notifyUsers(
      redis,
      notices.map((n) => n.user_id),
      { type: 'community' },
    );
    for (const { id } of notices)
      await Promise.all([sendCommunityEmail({ id }), sendPush({ kind: 'community', id })]);
  } catch (err) {
    request.log.error({ err }, 'Mitteilungen aus der Community liessen sich nicht melden');
  }
}

/** Stimme setzen oder zurücknehmen und den Punktestand neu zählen. Die Sperre reiht gleichzeitige Stimmen auf. */
export async function vote(
  db: DbLike,
  target: { creator_id: string; thread_id: string; comment_id?: string; author: string },
  user_id: string,
  value: number,
) {
  const { creator_id, thread_id, comment_id, author } = target;
  const table = Prisma.raw(comment_id ? 'forum_comments' : 'forum_threads');
  const id = comment_id ?? thread_id;
  await db.$queryRaw`select id from ${table} where id = ${id}::uuid for update`;
  const where = comment_id ? { comment_id, user_id } : { thread_id, user_id };
  await db.forum_votes.deleteMany({ where });
  if (value) await db.forum_votes.create({ data: { ...where, creator_id, value } });
  if (comment_id) await db.$executeRaw`select forum_recount_comment(${id}::uuid)`;
  else await db.$executeRaw`select forum_recount_thread(${id}::uuid)`;
  await db.$executeRaw`select forum_recount_member(forum_id, ${author}::uuid) from forum_threads where id = ${thread_id}::uuid`;
  const [row] = await db.$queryRaw<{ score: number }[]>`select score from ${table} where id = ${id}::uuid`;
  return row!.score;
}

/** Bricht mit dem Grund ab, wenn jemand hier nicht schreiben darf. */
export async function requireRight(
  db: DbLike,
  forum: ForumRow,
  viewer: ForumViewer,
  action: 'thread' | 'comment',
) {
  const rights = (await forumRights(db, viewer, [forum.id])).get(forum.id);
  if (rights?.[action]) return;
  const ban = await activeBan(db, forum.creator_id, viewer.userId);
  if (ban) throw new Problem(403, ban.kind === 'ban' ? 'banned' : 'muted', 'Du kannst hier nicht schreiben');
  throw new Problem(403, 'forum_locked', 'Dafür fehlt der Zugang zu diesem Forum');
}

/** Ein Name steht bei jedem Eintrag. Die eigene Seite des Creators hat schon einen. */
export async function requireName(db: DbLike, viewer: ForumViewer, name: string | undefined) {
  if (viewer.role === 'creator') return;
  const id = viewer.userId!;
  if (name) await db.users.updateMany({ where: { id, display_name: null }, data: { display_name: name } });
  if (!(await db.users.count({ where: { id, display_name: { not: null } } })))
    throw invalidField('author_name', 'missing', 'Zum Schreiben braucht es einen Namen');
}

/** Bremse je Forum (FO-15) und eine Grenze über alle Foren. Im Chat schreibt man kürzer und öfter. */
export async function pace({ redis }: Pick<Context, 'redis'>, forum: ForumRow, viewer: ForumViewer) {
  if (forum.kind === 'chat') await rateLimit(redis, `chat:${viewer.userId}`, 40, 60);
  else await rateLimit(redis, `forum:${viewer.userId}`, 10, 60);
  const seconds = forum.forum_auto_rules!.seconds_between;
  if (seconds && !moderates(viewer))
    await rateLimit(redis, `forum-pace:${forum.id}:${viewer.userId}`, 1, seconds, 'too_fast');
}

/** Eigene Uploads dieser Arten, die noch nirgends stehen. Ein Video darf noch in Arbeit sein. */
export async function requireUploads(db: DbLike, uploaded_by: string, ids: string[], ...kinds: string[]) {
  const found = await db.media_assets.count({
    where: {
      id: { in: ids },
      uploaded_by,
      purpose: 'community',
      deleted_at: null,
      OR: kinds.map((kind) => ({
        kind,
        status: { in: kind === 'video' ? ['ready', 'processing'] : ['ready'] },
      })),
      forum_thread_media: { none: {} },
      forum_comment_media: { none: {} },
      comment_media: { none: {} },
    },
  });
  if (found !== ids.length) throw invalidField('media_ids', 'not_found', 'Diese Datei gibt es nicht');
}

/** Sagt offenen Fenstern, dass sich im Kanal etwas geändert hat. In Foren geschieht nichts. */
export async function chatChanged(
  { redis }: Pick<Context, 'redis'>,
  request: FastifyRequest,
  forum: { id: string; kind: string; creator_id: string },
  { id, parent_id }: { id: string; parent_id: string | null },
) {
  if (forum.kind !== 'chat') return;
  await notifyChat(redis, forum.creator_id, { type: 'chat', forum_id: forum.id, id, parent_id }).catch(
    (err) => request.log.error({ err }, 'Änderung im Kanal liess sich nicht melden'),
  );
}

/** Nachrichten im Kanal sind kürzer als Einträge im Forum. */
export function requireChatText(blocks: ForumBlocks) {
  if (plainText(blocks).length > CHAT_TEXT_MAX)
    throw invalidField('blocks', 'too_long', 'Der Text ist zu lang');
}
