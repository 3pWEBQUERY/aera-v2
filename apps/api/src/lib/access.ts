import type { TeamRole } from '@aera/core/team';
import type { DbLike } from '@aera/db';
import { actsFor, isStaff, needsSecondFactor, type Auth } from '../plugins/sessions';
import { commentMediaAccess } from './comments';
import { communityMediaAccess } from './forum';
import { notFound } from './problem';

/** Datei, die dieser Fan für ein Gespräch hochgeladen hat. Sie gehört keinem Creator. */
export const isFanUpload = (auth: Auth | null, media: { creator_id: string | null; uploaded_by: string }) =>
  auth !== null && media.creator_id === null && media.uploaded_by === auth.userId;

/** Welche Rolle im Team mit einer Datei arbeitet, je nach ihrem Zweck. Alles andere gehört dem Inhaber allein. */
const ROLE_FOR: Record<string, TeamRole[]> = { content: ['editorial'], message: ['inbox'] };

/** Darf diese Person die Datei als Creator nutzen, als Inhaber oder im Team? */
export const isCreatorFile = (auth: Auth | null, media: { creator_id: string | null; purpose: string }) =>
  media.creator_id !== null && actsFor(auth, media.creator_id, ROLE_FOR[media.purpose] ?? []);

/** Zugang zu einem Anhang im eigenen Gespräch (D-3). Wer es nicht führt, erhält undefined. */
export async function attachmentAccess(db: DbLike, auth: Auth | null, mediaId: string) {
  if (!auth || needsSecondFactor(auth)) return undefined;
  // Die Moderation öffnet Anhänge nur, wenn jemand aus dem Gespräch genau diese Nachricht gemeldet hat (A-3).
  if (isStaff(auth)) {
    const [reported] = await db.$queryRaw<unknown[]>`
      select 1 from message_attachments a
      join reports r on r.target_type = 'message' and r.target_id = a.message_id
      where a.media_id = ${mediaId}::uuid limit 1`;
    if (reported) return { readable: true, blur: 'medium' };
  }
  const sides = [auth.creatorId, auth.team?.creatorId ?? null].filter(
    (id) => id !== null && actsFor(auth, id, ['inbox']),
  );
  const [row] = await db.$queryRaw<{ readable: boolean; blur: string }[]>`
    select bool_or(c.creator_id = any(${sides}::uuid[]) or u.id is null or can_access(${auth.userId}::uuid, 'message_unlock', u.id)) as readable,
      coalesce(min(cr.preview_defaults ->> 'blur'), 'medium') as blur
    from message_attachments a
    join messages m on m.id = a.message_id
    join conversations c on c.id = m.conversation_id
    join creators cr on cr.id = c.creator_id
    left join message_unlocks u on u.message_id = m.id
    where a.media_id = ${mediaId}::uuid and (c.user_id = ${auth.userId}::uuid or c.creator_id = any(${sides}::uuid[]))
      and m.status = 'sent' and m.deleted_at is null
    having count(*) > 0`;
  if (row?.readable) return row;
  const [group] = await db.$queryRaw<{ readable: boolean; blur: string }[]>`
    select true as readable, 'medium' as blur from inbox_files f
    join inbox_posts m on m.id=f.post_id and not m.deleted
    join inbox_groups g on g.id=m.group_id
    join creators cr on cr.id=g.creator_id and cr.status not in ('deleted','suspended')
    left join inbox_participants p on p.group_id=g.id and p.user_id=${auth.userId}::uuid
    where f.media_id=${mediaId}::uuid and (g.creator_id=any(${sides}::uuid[])
      or (m.seq>=p.start_seq and not exists(select from conversations c where c.creator_id=g.creator_id and c.user_id=p.user_id and c.blocked_at is not null))) limit 1`;
  return group ?? row;
}

/** Bild oder Video aus einem Forum, einem Kanal oder einem Kommentar unter einem Beitrag. */
export const communityAccess = async (db: DbLike, auth: Auth | null, mediaId: string) =>
  (await communityMediaAccess(db, auth, mediaId)) ??
  ((await commentMediaAccess(db, auth, mediaId)) ? { readable: true, blur: 'medium' } : undefined);

/** Audio, Video oder Datei aus einem Beitrag, Produkt, Kurs oder Gespräch, falls die Person sie öffnen darf. Sonst gibt es sie für sie nicht. */
export async function requirePlayable(db: DbLike, auth: Auth | null, mediaId: string, kinds: string[]) {
  const media = await db.media_assets.findFirst({
    where: {
      id: mediaId,
      // Alarmtöne hören nur der Creator und die Moderation.
      purpose: { in: ['content', 'product', 'message', 'alert_sound', 'community'] },
      kind: { in: kinds },
      status: 'ready',
      deleted_at: null,
    },
  });
  if (!media) throw notFound();
  if (isCreatorFile(auth, media)) return media;
  if (isFanUpload(auth, media)) return media;
  // Anhänge aus Gesprächen sind privat. Die Moderation sieht nur gemeldete.
  if (media.purpose === 'message') {
    if (!(await attachmentAccess(db, auth, mediaId))?.readable) throw notFound();
    return media;
  }
  if (media.purpose === 'community') {
    if (!(await communityAccess(db, auth, mediaId))?.readable) throw notFound();
    return media;
  }
  // Die Moderation öffnet gemeldete Dateien ganz (A-3).
  if (isStaff(auth)) return media;
  const userId = auth?.userId ?? null;
  const [use] =
    media.purpose === 'product'
      ? await db.$queryRaw<{ readable: boolean }[]>`
    select coalesce(bool_or(can_access(${userId}::uuid, 'product', product_id)), false) as readable
    from product_files where media_id = ${mediaId}::uuid`
      : await db.$queryRaw<{ readable: boolean }[]>`
    select coalesce(bool_or((not m.is_locked and p.locked_visibility = 'blurred')
      or can_access(${userId}::uuid, 'post', p.id)), false)
      -- Dieselbe Datei kann auch in einer Lektion stecken (K-1).
      or exists (select from lessons l where l.media_id = ${mediaId}::uuid and can_access(${userId}::uuid, 'lesson', l.id)) as readable
    from post_media m join posts p on p.id = m.post_id join creators c on c.id = p.creator_id
    where m.media_id = ${mediaId}::uuid and p.deleted_at is null and c.status in ('published', 'deleted')
      and p.status in ('published', 'archived')
      and (p.status = 'published' or can_access(${userId}::uuid, 'post', p.id))`;
  if (!use?.readable) throw notFound();
  return media;
}
