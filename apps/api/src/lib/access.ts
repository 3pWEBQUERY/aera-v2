import type { DbLike } from '@aera/db';
import { isStaff, type Auth } from '../plugins/sessions';
import { isOwner } from './creators';
import { notFound } from './problem';

/** Audio, Video oder Datei aus einem Beitrag oder Produkt, falls die Person sie öffnen darf. Sonst gibt es sie für sie nicht. */
export async function requirePlayable(db: DbLike, auth: Auth | null, mediaId: string, kinds: string[]) {
  const media = await db.media_assets.findFirst({
    where: {
      id: mediaId,
      purpose: { in: ['content', 'product'] },
      kind: { in: kinds },
      status: 'ready',
      deleted_at: null,
    },
  });
  if (!media) throw notFound();
  // Die Moderation öffnet gemeldete Dateien ganz (A-3).
  if (isStaff(auth) || (media.creator_id !== null && isOwner(auth, media.creator_id))) return media;
  const userId = auth?.userId ?? null;
  const [use] =
    media.purpose === 'product'
      ? await db.$queryRaw<{ readable: boolean }[]>`
    select coalesce(bool_or(can_access(${userId}::uuid, 'product', product_id)), false) as readable
    from product_files where media_id = ${mediaId}::uuid`
      : await db.$queryRaw<{ readable: boolean }[]>`
    select coalesce(bool_or((not m.is_locked and p.locked_visibility = 'blurred')
      or can_access(${userId}::uuid, 'post', p.id)), false) as readable
    from post_media m join posts p on p.id = m.post_id join creators c on c.id = p.creator_id
    where m.media_id = ${mediaId}::uuid and p.deleted_at is null and c.status = 'published'
      and p.status in ('published', 'archived')
      and (p.status = 'published' or can_access(${userId}::uuid, 'post', p.id))`;
  if (!use?.readable) throw notFound();
  return media;
}
