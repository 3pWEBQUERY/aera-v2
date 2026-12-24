import type { ChatEvent } from '@aera/core/realtime';
import { chatChannel } from '@aera/core/realtime';
import type { creators, DbLike } from '@aera/db';
import type { FastifyRequest } from 'fastify';
import type { Env } from '../env';
import { findPublicCreator } from './creators';
import {
  commentTreeViews,
  forumRights,
  forumViewer,
  seesComment,
  type CommentRow,
  type ForumViewer,
} from './forum';
import { mediaView } from './media';

/**
 * Meldungen aus den Kanälen eines Creators für eine offene Verbindung. Weiter geht nur, was die Person beim Verbinden
 * lesen darf. Sie nennen bloss Kennungen; den Inhalt prüft die API beim Laden jedes Mal neu.
 */
export async function chatRelay(db: DbLike, request: FastifyRequest, handle: string) {
  const creator = await findPublicCreator(db, handle).catch(() => null);
  if (!creator) return null;
  const viewer = await forumViewer(db, request, creator.id);
  const chats = await db.forums.findMany({
    where: { creator_id: creator.id, kind: 'chat', deleted_at: null },
    select: { id: true },
  });
  const rights = await forumRights(
    db,
    viewer,
    chats.map(({ id }) => id),
  );
  return {
    channel: chatChannel(creator.id),
    shows(message: string) {
      const event = JSON.parse(message) as { type: string } | ChatEvent;
      return !('forum_id' in event) || rights.get(event.forum_id)?.read === true;
    },
  };
}

/** Schema `ChatMessage`: eine Antwort des verborgenen Themas, dazu Bilder, Reaktionen und die Unterhaltung darunter. */
export async function chatMessageViews(
  db: DbLike,
  env: Env,
  creator: creators,
  rows: CommentRow[],
  viewer: ForumViewer,
) {
  const ids = rows.map((row) => row.id);
  const [replies, media, reactions] = await Promise.all([
    db.forum_comments.groupBy({
      by: ['parent_id'],
      where: { parent_id: { in: ids }, status: 'visible', deleted_at: null },
      _count: true,
      _max: { created_at: true },
    }),
    db.forum_comment_media.findMany({
      where: { comment_id: { in: ids }, media_assets: { status: 'ready', deleted_at: null } },
      include: { media_assets: true },
      orderBy: { position: 'asc' },
    }),
    db.$queryRaw<{ comment_id: string; emoji: string; count: number; mine: boolean }[]>`
      select comment_id, emoji, count(*)::int as count, coalesce(bool_or(user_id = ${viewer.userId}::uuid), false) as mine
      from forum_reactions where comment_id = any(${ids}::uuid[])
      group by comment_id, emoji order by min(created_at)`,
  ]);
  const under = (id: string) => replies.find((row) => row.parent_id === id);
  const views = await commentTreeViews(
    db,
    env,
    creator,
    rows.map((row) => ({ ...row, reply_count: under(row.id)?._count ?? 0 })),
    viewer,
  );
  return views.map(
    ({ question: _question, score: _score, vote: _vote, depth: _depth, thread_id: _thread, ...view }, i) => {
      const seen = seesComment(viewer, rows[i]!);
      return {
        ...view,
        forum_id: rows[i]!.forum_id,
        last_reply_at: under(view.id)?._max.created_at ?? null,
        media: seen
          ? media.filter((m) => m.comment_id === view.id).map((m) => mediaView(m.media_assets))
          : [],
        reactions: seen
          ? reactions
              .filter((r) => r.comment_id === view.id)
              .map(({ emoji, count, mine }) => ({ emoji, count, mine }))
          : [],
      };
    },
  );
}
