import { verifySeal, type Directory, type PublicPart } from '@aera/core/group-seal';
import { Prisma, type DbLike } from '@aera/db';
import { creatorUsers } from '@aera/db/team';
import type { openGroup } from './inbox-groups';
import { invalidField, Problem } from './problem';

type Open = Awaited<ReturnType<typeof openGroup>>;
export const changed = () =>
  new Problem(409, 'group_keys_changed', 'Schlüssel oder Mitglieder haben sich geändert');
export const invalid = () => invalidField('seal', 'invalid', 'Ungültige verschlüsselte Nachricht');
export const publicFields = { kid: true, enc: true, sign: true } as const;
export const blobPath = (id: string) => 'groups/sealed/' + id;

/** Nur die aktiv Beigetretenen und das für dieses Postfach zugelassene Team. Vor dem Beitritt keine Schlüssel. */
export async function directory(db: DbLike, open: Open, actor: string, lock = false): Promise<Directory> {
  return recipientKeys(db, open.group, actor, lock);
}
export async function recipientKeys(
  db: DbLike,
  group: { creator: Open['group']['creator']; participants: { user_id: string; start_seq: number | null }[] },
  actor: string,
  lock: boolean,
  fan?: string,
): Promise<Directory> {
  const admins = (await creatorUsers(db, group.creator, 'inbox')).filter((id) => id !== fan);
  const joined = group.participants.filter((p) => p.start_seq !== null && !admins.includes(p.user_id));
  const ids = [...admins, ...joined.map((p) => p.user_id)];
  // Eine Schlüsselablösung sperrt dieselbe Kontozeile exklusiv, auch bei der ersten Registrierung.
  if (lock)
    await db.$queryRaw`select id from users where id in (${Prisma.join(ids.map((id) => Prisma.sql`${id}::uuid`))}) order by id for share`;
  const rows = await db.inbox_keys.findMany({
    where: { user_id: { in: ids }, retired_at: null, users: { status: 'active' } },
    select: { ...publicFields, user_id: true, users: { select: { display_name: true } } },
    orderBy: { kid: 'asc' },
  });
  const required = [group.creator.owner_user_id, ...joined.map((p) => p.user_id)];
  return {
    waiting: required.filter((id) => !rows.some((r) => r.user_id === id)).length,
    peers: rows.map(({ user_id, users, ...key }) => {
      const admin = admins.includes(user_id);
      return {
        ...key,
        admin,
        me: user_id === actor,
        name: admin ? group.creator.name : users.display_name,
        start: joined.find((p) => p.user_id === user_id)?.start_seq ?? 1,
      };
    }),
  };
}

/** Der Server kennt nur die signierte Hülle. Die Empfängerliste wird beim Schreiben erneut geprüft. */
export async function incoming(
  db: DbLike,
  open: Open,
  actor: string,
  value: string,
  action: 'post' | 'reaction',
  seq?: number,
) {
  const { peers, waiting } = await directory(db, open, actor, true);
  const author = peers.find((p) => p.me);
  if (!author || author.admin !== open.admin || waiting) throw changed();
  const { h, recipients } = await verifySeal(value, author).catch(() => {
    throw invalid();
  });
  if (
    h.direct ||
    h.group !== open.group.id ||
    h.creator !== (action === 'post' && open.admin) ||
    h.action !== action
  )
    throw invalid();
  const expected = peers.filter((p) => !seq || p.start <= seq);
  if (recipients.length !== expected.length || expected.some((p) => !recipients.includes(p.kid)))
    throw changed();
  return h;
}

export async function sameFilesAndReaders(previous: string, signer: PublicPart, value: string) {
  const old = await verifySeal(previous, signer);
  const next = await verifySeal(value, signer);
  // Eine Bearbeitung darf alte Dateischlüssel niemals an einen neuen Empfängerkreis weitergeben.
  if (
    JSON.stringify(old.h.files) !== JSON.stringify(next.h.files) ||
    old.recipients.length !== next.recipients.length ||
    old.recipients.some((id) => !next.recipients.includes(id))
  )
    throw changed();
}
