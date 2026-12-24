import { memberFilter, type MemberFilter } from '@aera/core/members';
import { Prisma, type Db, type DbLike } from './index';
import { matching, people } from './members';

/** So viele Empfänger erhalten die Rundnachricht in einer Transaktion. */
const BATCH = 500;

/**
 * Wer eine Rundnachricht erhält (D-5): folgt, ist Mitglied oder hat noch Zugang zu etwas. Wer nur früher Mitglied war,
 * bekommt keine mehr, ebenso wenig Gesperrte.
 */
const audience = (creatorId: string, filter: MemberFilter) => Prisma.sql`
  from (${people(creatorId)}) people
  join users u on u.id = people.user_id
  join creators c on c.id = ${creatorId}::uuid
  where ${matching(creatorId, filter)} and u.status = 'active' and u.id <> c.owner_user_id
    and (
      people.status in ('active', 'past_due', 'paused')
      or exists (select from follows f where f.creator_id = c.id and f.user_id = u.id and f.unfollowed_at is null)
      or exists (select from entitlements e where e.creator_id = c.id and e.user_id = u.id
        and e.revoked_at is null and (e.ends_at is null or e.ends_at > now())))
    and not exists (select from conversations t where t.creator_id = c.id and t.user_id = u.id
      and t.blocked_at is not null)`;

/** Per E-Mail nur an laufende Mitglieder und an Follower, die E-Mails zugestimmt haben. */
const emailable = Prisma.sql`(
  u.email is not null
  and (
    people.status in ('active', 'past_due', 'paused')
    or exists (select from follows f where f.creator_id = c.id and f.user_id = u.id and f.unfollowed_at is null
      and f.email_opt_in_at is not null))
  and not exists (select from email_suppressions s where s.email = u.email)
  and coalesce((
    select n.email_enabled from notification_prefs n
    where n.user_id = u.id and n.kind = 'message' and (n.creator_id = c.id or n.creator_id is null)
    order by n.creator_id nulls last limit 1
  ), true))`;

/** Wie viele Personen eine Auswahl erreicht, insgesamt und per E-Mail. */
export async function countAudience(db: DbLike, creatorId: string, filter: MemberFilter) {
  const [row] = await db.$queryRaw<{ count: number; email_count: number }[]>`
    select count(*)::int as count, (count(*) filter (where ${emailable}))::int as email_count
    ${audience(creatorId, filter)}`;
  return row!;
}

interface Tools {
  notify: (users: string[], conversation_id: string) => Promise<unknown>;
  /** Mitteilung auf die Geräte. */
  push: (messageIds: string[]) => Promise<unknown>;
  /** Reiht die Hinweise per E-Mail ein. Dieselbe Nachricht darf mehrmals kommen. */
  email: (messageIds: string[]) => Promise<unknown>;
  report: (err: unknown, id: string) => void;
}

/**
 * Verschickt fällige Rundnachrichten. Sie warten auf ihre Videos. Lässt sich eine Datei nicht umwandeln oder ist die
 * Seite nicht mehr online, scheitert der Versand, und der Creator kann ihn wiederholen.
 */
export async function sendBroadcasts(db: Db, tools: Tools) {
  await db.$executeRaw`
    update broadcasts b set status = 'failed'
    where b.status = 'scheduled' and b.send_at <= now() and (
      not exists (select from creators c where c.id = b.creator_id and c.status = 'published')
      or exists (select from broadcast_attachments a join media_assets m on m.id = a.media_id
        where a.broadcast_id = b.id and (m.status in ('failed', 'blocked') or m.deleted_at is not null)))`;
  await db.$executeRaw`
    update broadcasts b set status = 'sending'
    where b.status = 'scheduled' and b.send_at <= now() and not exists (
      select from broadcast_attachments a join media_assets m on m.id = a.media_id
      where a.broadcast_id = b.id and m.status <> 'ready')`;
  const due = await db.broadcasts.findMany({ where: { status: 'sending' }, orderBy: { send_at: 'asc' } });
  for (const { id } of due) await sendBroadcast(db, id, tools).catch((err) => tools.report(err, id));
  return due.length;
}

async function sendBroadcast(db: Db, id: string, { notify, push, email }: Tools) {
  const broadcast = await db.broadcasts.findUniqueOrThrow({ where: { id } });
  const { creator_id } = broadcast;
  // Nach einem Abbruch geht es bei denen weiter, die noch nichts haben.
  const open = await db.$queryRaw<{ user_id: string }[]>`
    select u.id as user_id ${audience(creator_id, memberFilter.parse(broadcast.filter))}
      and not exists (select from messages m join conversations t on t.id = m.conversation_id
        where m.broadcast_id = ${id}::uuid and t.user_id = u.id)`;
  for (let i = 0; i < open.length; i += BATCH) {
    const users = open.slice(i, i + BATCH).map((row) => row.user_id);
    const sent = await db.$transaction((tx) => deliverTo(tx, id, creator_id, users));
    await Promise.all(sent.map((row) => notify([row.user_id], row.conversation_id)));
    await push(sent.map((row) => row.id));
  }
  if (broadcast.send_as_email) {
    const mails = await db.$queryRaw<{ id: string }[]>`
      select m.id from (${people(creator_id)}) people
      join users u on u.id = people.user_id
      join creators c on c.id = ${creator_id}::uuid
      join conversations t on t.creator_id = c.id and t.user_id = u.id
      join messages m on m.conversation_id = t.id and m.broadcast_id = ${id}::uuid
      where ${emailable}`;
    for (let i = 0; i < mails.length; i += BATCH) {
      await email(mails.slice(i, i + BATCH).map((row) => row.id));
    }
  }
  await db.broadcasts.update({ where: { id }, data: { status: 'sent', sent_at: new Date() } });
}

/** Legt die Nachricht in die Gespräche. Der eindeutige Index verhindert, dass jemand sie doppelt erhält. */
async function deliverTo(tx: DbLike, id: string, creatorId: string, users: string[]) {
  await tx.$executeRaw`
    insert into conversations (creator_id, user_id)
    select ${creatorId}::uuid, unnest(${users}::uuid[]) on conflict do nothing`;
  const sent = await tx.$queryRaw<{ id: string; conversation_id: string; user_id: string }[]>`
    with added as (
      insert into messages (creator_id, conversation_id, sender_user_id, from_creator, body, broadcast_id)
      select b.creator_id, t.id, b.created_by, true, b.body, b.id
      from broadcasts b join conversations t on t.creator_id = b.creator_id
      where b.id = ${id}::uuid and t.user_id = any(${users}::uuid[]) and t.blocked_at is null
      on conflict (broadcast_id, conversation_id) where broadcast_id is not null do nothing
      returning id, conversation_id
    )
    select a.id, a.conversation_id, t.user_id from added a join conversations t on t.id = a.conversation_id`;
  const ids = sent.map((row) => row.id);
  await tx.$executeRaw`
    insert into message_attachments (creator_id, message_id, media_id, position)
    select a.creator_id, m.id, a.media_id, a.position
    from broadcast_attachments a join messages m on m.broadcast_id = a.broadcast_id
    where m.id = any(${ids}::uuid[])`;
  await tx.$executeRaw`
    insert into message_unlocks (creator_id, message_id, currency, amount_minor)
    select b.creator_id, m.id, b.currency, b.amount_minor
    from messages m join broadcasts b on b.id = m.broadcast_id
    where m.id = any(${ids}::uuid[]) and b.amount_minor is not null`;
  await tx.$executeRaw`
    update conversations t set last_message_at = greatest(t.last_message_at, m.created_at)
    from messages m where m.conversation_id = t.id and m.id = any(${ids}::uuid[])`;
  return sent;
}
