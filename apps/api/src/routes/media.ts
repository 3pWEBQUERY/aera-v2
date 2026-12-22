import { randomUUID } from 'node:crypto';
import { IMAGE_MAX_BYTES, IMAGE_TYPES } from '@aera/core/onboarding';
import { z } from 'zod';
import { isOwner } from '../lib/creators';
import { mediaView } from '../lib/media';
import { invalidField, notFound, Problem } from '../lib/problem';
import { rateLimit } from '../lib/rate-limit';
import { requireCreator } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const UPLOAD_SECONDS = 10 * 60;

const uploadBody = z.strictObject({
  kind: z.enum(['image', 'video', 'audio', 'file']),
  purpose: z.enum(['content', 'public_image', 'product', 'message', 'alert_sound']),
  file_name: z.string().trim().min(1).max(200),
  mime_type: z.string().max(100),
  size_bytes: z.number().int().min(1),
  duration_ms: z.number().int().min(1).optional(),
  checksum_sha256: z.string().max(100).optional(),
});
const mediaParams = z.object({ mediaId: z.uuid() });

/** Vorerst nur Bilder: öffentliche der Seite und solche in Beiträgen. Dateien, Audio und Video folgen mit dem Studio. */
export async function mediaRoutes(app: App) {
  const { db, redis, storage, processMedia } = app.ctx;

  const findOwn = async (id: string, creator_id: string) => {
    const media = await db.media_assets.findFirst({ where: { id, creator_id, deleted_at: null } });
    if (!media) throw notFound();
    return media;
  };

  app.post('/media', { config: { access: 'user' }, schema: { body: uploadBody } }, async (request, reply) => {
    const auth = requireCreator(request);
    const { kind, purpose, file_name, mime_type, size_bytes, checksum_sha256 } = request.body;
    if (purpose !== 'public_image' && purpose !== 'content')
      throw invalidField('purpose', 'unsupported', 'Noch nicht verfügbar');
    if (kind !== 'image' || !IMAGE_TYPES.includes(mime_type)) {
      throw invalidField('mime_type', 'unsupported', 'Erlaubt sind JPG, PNG und WebP');
    }
    if (size_bytes > IMAGE_MAX_BYTES) throw invalidField('size_bytes', 'too_large', 'Das Bild ist zu gross');
    await rateLimit(redis, `upload:${auth.userId}`, 60, 3600);

    const storage_key = `uploads/${auth.creatorId}/${randomUUID()}`;
    const upload_url = await storage.uploadUrl({
      key: storage_key,
      type: mime_type,
      size: size_bytes,
      expiresIn: UPLOAD_SECONDS,
    });
    const media = await db.media_assets.create({
      data: {
        creator_id: auth.creatorId,
        uploaded_by: auth.userId,
        kind,
        purpose,
        storage_key,
        file_name,
        mime_type,
        size_bytes,
        checksum_sha256,
      },
    });
    return reply.code(201).send({
      media_id: media.id,
      upload_url,
      method: 'PUT',
      headers: { 'content-type': mime_type },
      expires_at: new Date(Date.now() + UPLOAD_SECONDS * 1000),
    });
  });

  app.post(
    '/media/:mediaId/complete',
    { config: { access: 'user' }, schema: { params: mediaParams } },
    async (request, reply) => {
      let media = await findOwn(request.params.mediaId, requireCreator(request).creatorId);
      if (media.status === 'awaiting_upload') {
        const size = media.storage_key && (await storage.size(media.storage_key));
        if (size !== Number(media.size_bytes)) {
          throw new Problem(409, 'upload_incomplete', 'Die Datei ist nicht vollständig angekommen');
        }
        media = await db.media_assets.update({ where: { id: media.id }, data: { status: 'processing' } });
      }
      // Auch bei einer Wiederholung: Der erste Versuch kann vor der Warteschlange gescheitert sein.
      if (media.status === 'processing') await processMedia({ id: media.id });
      return reply.code(202).send(mediaView(media));
    },
  );

  app.get(
    '/media/:mediaId',
    { config: { access: 'user' }, schema: { params: mediaParams } },
    async (request) => mediaView(await findOwn(request.params.mediaId, requireCreator(request).creatorId)),
  );

  /**
   * Bilder der Seite sieht jeder. Bei Bildern in Beiträgen entscheidet dieselbe Zugriffsprüfung wie beim Text; wer
   * keinen Zugang hat, erhält nur die unkenntliche Fassung (M-3).
   */
  app.get(
    '/images/:mediaId/:variant',
    { schema: { params: mediaParams.extend({ variant: z.enum(['thumbnail', 'display', 'blur']) }) } },
    async (request, reply) => {
      const { mediaId, variant } = request.params;
      const media = await db.media_assets.findFirst({
        where: {
          id: mediaId,
          purpose: { in: ['public_image', 'content'] },
          status: 'ready',
          deleted_at: null,
        },
        include: { media_variants: true },
      });
      if (!media) throw notFound();
      const open = media.purpose === 'public_image';
      let kind: string = variant;
      if (!open) {
        const [post] = await db.$queryRaw<{ readable: boolean; blur: string }[]>`
          select * from (
            select coalesce(p.preview_settings ->> 'blur', c.preview_defaults ->> 'blur', 'medium') as blur,
              (not m.is_locked and p.locked_visibility = 'blurred') or can_access(${request.auth?.userId ?? null}::uuid, 'post', p.id) as readable,
              p.locked_visibility
            from post_media m join posts p on p.id = m.post_id join creators c on c.id = p.creator_id
            where m.media_id = ${mediaId}::uuid and p.status = 'published' and p.deleted_at is null and c.status = 'published'
          ) used
          where readable or locked_visibility = 'blurred'
          order by readable desc limit 1`;
        const own = media.creator_id !== null && isOwner(request.auth, media.creator_id);
        if (!own && !(variant === 'blur' ? post : post?.readable)) throw notFound();
        if (variant === 'blur') kind = `blur_${post?.blur ?? 'medium'}`;
      }
      const file = media.media_variants.find((v) => v.kind === kind);
      if (!file) throw notFound();
      // Kurz genug, dass ein gesperrtes Bild bald auch aus den Zwischenspeichern verschwindet.
      return reply
        .header('cache-control', open ? 'public, max-age=3600' : 'private, max-age=300')
        .type(file.mime_type)
        .send(await storage.get(file.storage_key));
    },
  );
}
