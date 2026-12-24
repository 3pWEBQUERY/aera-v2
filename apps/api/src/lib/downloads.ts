import { randomBytes } from 'node:crypto';
import { COPY_HOURS, markableType, markCode } from '@aera/core/watermark';
import type { media_assets } from '@aera/db';
import type { Context } from '../context';
import { isStaff, type Auth } from '../plugins/sessions';
import { isCreatorFile } from './access';

const HOUR = 3_600_000;

/**
 * Persönliche Kopie einer Datei (I-10). Null heisst: Es gilt das Original. Ohne `storage_key` entsteht die Kopie
 * gerade im Worker, und der Browser fragt gleich nochmals.
 */
export async function personalCopy(ctx: Context, auth: Auth | null, media: media_assets) {
  const { creator_id, id: media_id } = media;
  // Wer die Datei als Creator oder in seinem Team bearbeitet, braucht das Original. Ohne Konto gibt es niemanden, dessen Namen die Datei tragen könnte.
  if (!auth || !creator_id || isCreatorFile(auth, media) || isStaff(auth)) return null;
  if (!markableType({ file_name: media.file_name, size_bytes: Number(media.size_bytes) })) return null;
  const { watermark_downloads } = await ctx.db.creators.findUniqueOrThrow({ where: { id: creator_id } });
  if (!watermark_downloads) return null;

  const user_id = auth.userId;
  const mark = await ctx.db.download_marks.upsert({
    where: { media_id_user_id: { media_id, user_id } },
    create: { media_id, user_id, creator_id, code: markCode(randomBytes(8)) },
    update: {},
  });
  const age = (date: Date) => Date.now() - date.getTime();
  // Wer bezahlt hat, bekommt die Datei auch dann, wenn sie sich nicht zeichnen lässt.
  if (mark.failed_at && age(mark.failed_at) < 24 * HOUR) return null;
  // Eine Stunde Reserve, damit das Aufräumen nie einen Link trifft, der noch gilt.
  if (mark.storage_key && mark.prepared_at && age(mark.prepared_at) < (COPY_HOURS - 1) * HOUR) return mark;
  await ctx.markDownload({ id: mark.id });
  return { ...mark, storage_key: null };
}
