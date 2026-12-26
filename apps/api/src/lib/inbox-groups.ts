import { GROUP_SIZE } from '@aera/core/inbox';
import { Prisma, type DbLike, type creators } from '@aera/db';
import { creatorUsers } from '@aera/db/team';
import { actsFor, type Auth } from '../plugins/sessions';
import { features } from './creators';
import { notFound, Problem } from './problem';
import { writingNotAllowed, type Side } from './inbox';

/** Nur bestehende Kontakte der Seite. Auch die Suche liefert keine E-Mail-Adressen. */
export async function contacts(db: DbLike, creator: creators, query: string, ids?: string[], group?: string) {
  const cid = creator.id;
  const team = await creatorUsers(db, creator, 'inbox');
  return db.$queryRaw<{ id: string; name: string | null }[]>`
    with contacts as (
      select user_id from follows where creator_id=${cid}::uuid and unfollowed_at is null
      union select user_id from subscriptions where creator_id=${cid}::uuid and status in ('active','past_due')
      union select user_id from entitlements where creator_id=${cid}::uuid and revoked_at is null and (ends_at is null or ends_at>now())
      union select user_id from conversations where creator_id=${cid}::uuid and last_message_at is not null
    )
    select u.id,u.display_name as name from contacts join users u on u.id=contacts.user_id
    where u.status='active' and not (u.id=any(${team}::uuid[]))
      and not exists(select from conversations c where c.creator_id=${cid}::uuid and c.user_id=u.id and c.blocked_at is not null)
      ${ids ? Prisma.sql`and u.id=any(${ids}::uuid[])` : Prisma.empty}
      ${group ? Prisma.sql`and not exists(select from inbox_participants p where p.group_id=${group}::uuid and p.user_id=u.id)` : Prisma.empty}
      and strpos(lower(coalesce(u.display_name,'')),lower(${query}))>0
    order by u.display_name,u.id limit ${GROUP_SIZE}`;
}

export async function invite(db: DbLike, creator: creators, group_id: string, ids: string[]) {
  if (
    (await db.inbox_participants.count({ where: { group_id } })) + ids.length > GROUP_SIZE ||
    (await contacts(db, creator, '', ids, group_id)).length !== ids.length
  )
    throw new Problem(409, 'recipient_unavailable', 'Die Auswahl hat sich geändert');
  await db.inbox_participants.createMany({ data: ids.map((user_id) => ({ group_id, user_id })) });
}

export async function writable(db: DbLike, creator: creators) {
  return creator.status === 'published' && (await features(db, creator.id)).has('inbox');
}

/** Dieselbe Sperre schützt Eintritt, Austritt und die laufende Nummer jeder Nachricht. */
export async function openGroup(db: DbLike, auth: Auth, id: string, lock = false) {
  if (lock) await db.$queryRaw`select id from inbox_groups where id=${id}::uuid for update`;
  const group = await db.inbox_groups.findUnique({
    where: { id },
    include: { creator: true, participants: true },
  });
  if (!group || ['deleted', 'suspended'].includes(group.creator.status)) throw notFound();
  const admin =
    actsFor(auth, group.creator_id, ['inbox']) &&
    (auth.team?.creatorId ?? auth.creatorId) === group.creator_id;
  const member = admin ? undefined : group.participants.find((m) => m.user_id === auth.userId);
  if (
    !admin &&
    (!member ||
      (await db.conversations.count({
        where: { creator_id: group.creator_id, user_id: auth.userId, blocked_at: { not: null } },
      })))
  )
    throw notFound();
  const start = admin ? 1 : member!.start_seq;
  return { group, admin, member, start };
}
export async function requireGroupWriter(db: DbLike, open: Awaited<ReturnType<typeof openGroup>>) {
  const { start, admin, group } = open;
  if (start === null) throw notFound();
  if ((!admin && group.only_admins) || !(await writable(db, group.creator))) throw writingNotAllowed();
}

/** Nur Gruppen der gewählten Seite, Vorschau und Zähler erst ab dem persönlichen Eintritt. */
export async function groupList(db: DbLike, auth: Auth, side: Side, unread: boolean, limit?: number) {
  const admin = side === 'creator';
  return db.$queryRaw`
    select g.id,g.name,g.icon,c.name as creator,g.updated_at,
      ${!admin} and p.start_seq is null as invited,
      coalesce(p.muted,false) as muted,
      case when ${!admin} and p.start_seq is null then 1
           else g.last_seq - ${admin ? Prisma.sql`g.creator_read` : Prisma.sql`p.read_seq`} end as unread,
      m.body, m.seq, m.deleted, (m.seal is not null) as encrypted
    from inbox_groups g join creators c on c.id=g.creator_id
    left join inbox_participants p on p.group_id=g.id and p.user_id=${auth.userId}::uuid
    left join inbox_posts m on m.group_id=g.id and m.seq=g.last_seq and (${admin} or m.seq>=p.start_seq)
    where c.status not in ('suspended','deleted') and
      ${
        admin
          ? Prisma.sql`g.creator_id=${auth.creatorId}::uuid`
          : Prisma.sql`p.user_id is not null and not exists(select from conversations v where v.creator_id=g.creator_id and v.user_id=p.user_id and v.blocked_at is not null)`
      }
      ${
        !unread
          ? Prisma.empty
          : admin
            ? Prisma.sql`and g.last_seq>g.creator_read`
            : Prisma.sql`and not p.muted and (p.start_seq is null or g.last_seq>p.read_seq)`
      }
    order by g.updated_at desc,g.id desc ${limit ? Prisma.sql`limit ${limit}` : Prisma.empty}`;
}
