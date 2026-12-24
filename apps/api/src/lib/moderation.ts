import {
  ACTION_TARGETS,
  type ActionTarget,
  type ModerationKind,
  type ReportTarget,
} from '@aera/core/moderation';
import { creatorUrl } from '@aera/core/page';
import { Prisma, type creators, type DbLike } from '@aera/db';
import type { Env } from '../env';
import { recount } from './forum-write';
import { invalidField, Problem } from './problem';

export type TargetType = ActionTarget | ReportTarget;

export interface Target {
  type: TargetType;
  id: string;
  title: string;
  status: string;
  /** Adresse, unter der Besucher den Inhalt sehen. */
  url: string | null;
  creator: creators | null;
  /** Wen eine Massnahme trifft. */
  user_id: string;
  post_id: string | null;
  /** Thema im Forum, zu dem der Inhalt gehört. */
  thread_id: string | null;
}

/** Sucht, worauf sich eine Meldung oder Massnahme bezieht. Gelöschtes gibt es nicht mehr. */
export async function findTarget(db: DbLike, env: Env, type: string, id: string): Promise<Target | null> {
  const found = (
    data: Pick<Target, 'type' | 'title' | 'status'> & Partial<Target>,
    creator: creators | null,
  ): Target => ({
    id,
    creator,
    url: creator && creatorUrl(env.WEB_ORIGIN, creator.handle),
    user_id: creator?.owner_user_id ?? id,
    post_id: null,
    thread_id: null,
    ...data,
  });
  const postUrl = (creator: creators, slug: string) =>
    `${creatorUrl(env.WEB_ORIGIN, creator.handle)}/beitrag/${slug}`;
  switch (type) {
    case 'creator': {
      const creator = await db.creators.findFirst({ where: { id, status: { not: 'deleted' } } });
      return creator && found({ type, title: creator.name, status: creator.status }, creator);
    }
    case 'user': {
      const user = await db.users.findFirst({
        where: { id, status: { not: 'deleted' } },
        include: { creators_creators_owner_user_idTousers: true },
      });
      if (!user) return null;
      const title = user.display_name ?? user.email ?? user.id;
      const creator = user.creators_creators_owner_user_idTousers;
      return found({ type, title, status: user.status, user_id: id }, creator);
    }
    case 'post': {
      const post = await db.posts.findFirst({ where: { id, deleted_at: null }, include: { creators: true } });
      return (
        post &&
        found(
          {
            type,
            title: post.title,
            status: post.status,
            url: postUrl(post.creators, post.slug),
            post_id: post.id,
          },
          post.creators,
        )
      );
    }
    case 'comment': {
      const comment = await db.comments.findFirst({
        where: { id, deleted_at: null },
        include: { posts: { include: { creators: true } } },
      });
      if (!comment) return null;
      const { posts: post, status, user_id } = comment;
      const url = postUrl(post.creators, post.slug);
      return found({ type, title: post.title, status, url, user_id, post_id: post.id }, post.creators);
    }
    case 'forum_thread':
    case 'forum_comment': {
      const include = { forums: true } as const;
      const comment =
        type === 'forum_comment'
          ? await db.forum_comments.findFirst({ where: { id, deleted_at: null } })
          : null;
      const threadId = type === 'forum_thread' ? id : comment?.thread_id;
      const thread =
        threadId &&
        (await db.forum_threads.findFirst({ where: { id: threadId, deleted_at: null }, include }));
      if (!thread) return null;
      const creator = await db.creators.findUniqueOrThrow({ where: { id: thread.creator_id } });
      const { status, user_id } = comment ?? thread;
      const url = `${creatorUrl(env.WEB_ORIGIN, creator.handle)}/forum/${thread.forums.slug}/${thread.slug}`;
      const at = comment ? `${url}?ast=${comment.id}` : url;
      return found({ type, title: thread.title, status, user_id, url: at, thread_id: thread.id }, creator);
    }
    case 'product': {
      const product = await db.products.findFirst({
        where: { id, deleted_at: null },
        include: { creators: true },
      });
      return product && found({ type, title: product.name, status: product.status }, product.creators);
    }
    case 'message': {
      const message = await db.messages.findFirst({
        where: { id, deleted_at: null },
        include: { users: true, conversations: { include: { creators: true } } },
      });
      if (!message) return null;
      const { status, sender_user_id: user_id, from_creator, users: sender } = message;
      const { creators: creator } = message.conversations;
      const title = from_creator ? creator.name : (sender.display_name ?? sender.email ?? user_id);
      // Eine Nachricht hat keine öffentliche Adresse.
      return found({ type, title, status, user_id, url: null }, creator);
    }
    case 'media': {
      const media = await db.media_assets.findFirst({ where: { id, deleted_at: null } });
      if (!media) return null;
      const creator = media.creator_id && (await db.creators.findUnique({ where: { id: media.creator_id } }));
      const { file_name: title, status, uploaded_by: user_id } = media;
      return found({ type, title, status, user_id }, creator || null);
    }
    default:
      return null;
  }
}

/** Schema `ModerationTarget`: genug, um den Inhalt zu erkennen und zu öffnen. */
export const targetView = (target: Target | null) =>
  target && {
    title: target.title,
    status: target.status,
    url: target.url,
    creator_id: target.creator?.id ?? null,
    creator_name: target.creator?.name ?? null,
  };

const actionInclude = { other_moderation_actions: true } satisfies Prisma.moderation_actionsInclude;
type ActionRow = Prisma.moderation_actionsGetPayload<{ include: typeof actionInclude }>;

/** Schema `ModerationAction`. */
export async function actionView(db: DbLike, env: Env, row: ActionRow) {
  const lift = row.other_moderation_actions;
  return {
    id: row.id,
    target_type: row.target_type,
    target_id: row.target_id,
    target: targetView(await findTarget(db, env, row.target_type, row.target_id)),
    action: row.action,
    reason: row.reason,
    created_by: row.created_by,
    created_at: row.created_at,
    lifted: lift !== null,
    lifted_at: lift?.created_at ?? null,
    lift_reason: lift?.reason ?? null,
  };
}

/** Massnahmen ohne die Einträge, die eine andere aufheben; diese stehen bei der aufgehobenen. */
export const findActions = (db: DbLike, args: Omit<Prisma.moderation_actionsFindManyArgs, 'include'>) =>
  db.moderation_actions.findMany({
    ...args,
    where: { ...args.where, action: { not: 'lift' } },
    include: actionInclude,
  });

const TABLES = {
  post: 'posts',
  comment: 'comments',
  product: 'products',
  message: 'messages',
  forum_thread: 'forum_threads',
  forum_comment: 'forum_comments',
  media: 'media_assets',
  creator: 'creators',
  user: 'users',
} as const satisfies Record<ActionTarget, string>;

async function setStatus(tx: DbLike, target: Target, status: string) {
  await tx.$executeRaw`update ${Prisma.raw(TABLES[target.type])} set status = ${status} where id = ${target.id}::uuid`;
  if (target.thread_id) await recount(tx, { threadId: target.thread_id, authors: [target.user_id] });
}

const active = (tx: DbLike, type: string, id: string, action: ModerationKind) =>
  tx.moderation_actions.count({
    where: { target_type: type, target_id: id, action, other_moderation_actions: null },
  });

/**
 * Liest das Ziel und sperrt es bis zum Ende der Transaktion. Der Creator kommt zuerst dran: Auf dieser Sperre warten
 * auch seine eigenen Änderungen (`editing`).
 */
async function lockTarget(tx: DbLike, env: Env, type: string, id: string) {
  const seen = await findTarget(tx, env, type, id);
  if (!seen) return null;
  if (seen.creator) {
    await tx.$queryRaw`select id from creators where id = ${seen.creator.id}::uuid for update`;
  }
  await tx.$queryRaw`select id from ${Prisma.raw(TABLES[seen.type])} where id = ${id}::uuid for update`;
  return findTarget(tx, env, type, id);
}

const stopped = (action: ModerationKind) => (action === 'block_content' ? 'blocked' : 'suspended');

export interface ActionInput {
  report_id?: string;
  target_type: ActionTarget;
  target_id: string;
  action: ModerationKind;
  reason: string;
}

/** Führt eine Massnahme aus und legt sie ab. Sie wirkt mit dem Ende der Transaktion, also sofort. */
export async function takeAction(tx: DbLike, env: Env, userId: string, input: ActionInput) {
  const { target_type, target_id, action, report_id, reason } = input;
  if (!(ACTION_TARGETS[action] as readonly string[]).includes(target_type)) {
    throw invalidField('action', 'unsupported', 'Diese Massnahme passt nicht dazu');
  }
  const target = await lockTarget(tx, env, target_type, target_id);
  if (!target) throw invalidField('target_id', 'not_found', 'Diesen Inhalt gibt es nicht mehr');
  if (await active(tx, target_type, target_id, action)) {
    throw new Problem(409, 'already_active', 'Diese Massnahme gilt schon');
  }
  if (action !== 'block_content') {
    const staff = await tx.platform_roles.count({ where: { user_id: target.user_id } });
    if (staff) throw new Problem(409, 'target_is_staff', 'Dieses Konto gehört zum Team der Plattform');
  }
  // Sonst bliebe die Seite online und verkaufte weiter, während sich niemand mehr anmelden kann.
  if (target_type === 'user' && target.creator?.status === 'published') {
    throw new Problem(409, 'page_still_online', 'Zuerst die Seite dieses Kontos sperren');
  }

  if (action === 'hold_payouts') {
    await tx.creators.update({ where: { id: target_id }, data: { payouts_held_at: new Date() } });
  } else {
    await setStatus(tx, target, stopped(action));
  }
  const row = await tx.moderation_actions.create({
    data: {
      report_id,
      creator_id: target.creator?.id,
      target_type,
      target_id,
      action,
      reason,
      previous_status: action === 'hold_payouts' ? null : target.status,
      created_by: userId,
    },
    include: actionInclude,
  });
  return { row, target };
}

/** Hebt eine Massnahme auf. Danach gilt der Stand von vorher. */
export async function liftAction(tx: DbLike, env: Env, userId: string, id: string, reason: string) {
  const known = await tx.moderation_actions.findUniqueOrThrow({ where: { id } });
  const action = known.action as ModerationKind;
  const target = await lockTarget(tx, env, known.target_type, known.target_id);
  if (await tx.moderation_actions.count({ where: { lifts_action_id: id } })) {
    throw new Problem(409, 'already_lifted', 'Diese Massnahme ist schon aufgehoben');
  }
  if (known.target_type === 'creator' && target && action === 'suspend_account') {
    if (await active(tx, 'user', target.user_id, 'suspend_account')) {
      throw new Problem(409, 'account_still_suspended', 'Zuerst das Konto dieser Person freigeben');
    }
  }
  if (action === 'hold_payouts') {
    await tx.creators.updateMany({ where: { id: known.target_id }, data: { payouts_held_at: null } });
  } else if (target?.status === stopped(action) && known.previous_status) {
    await setStatus(tx, target, known.previous_status);
  }
  const lift = await tx.moderation_actions.create({
    data: {
      report_id: known.report_id,
      creator_id: known.creator_id,
      target_type: known.target_type,
      target_id: known.target_id,
      action: 'lift',
      reason,
      lifts_action_id: id,
      created_by: userId,
    },
  });
  const row = await tx.moderation_actions.findUniqueOrThrow({ where: { id }, include: actionInclude });
  return { row, lift, target };
}

/** Die Massnahme gilt schon. Fällt die Warteschlange aus, darf das den Entscheid nicht als gescheitert zeigen. */
export async function notifyModeration(
  request: { log: { error(data: object, text: string): void } },
  send: (job: { id: string }) => Promise<unknown>,
  id: string,
) {
  try {
    await send({ id });
  } catch (err) {
    request.log.error({ err, action: id }, 'Benachrichtigung über eine Massnahme nicht eingereiht');
  }
}
