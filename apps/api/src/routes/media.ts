import { randomUUID } from 'node:crypto';
import { IMAGE_MAX_BYTES, IMAGE_TYPES } from '@aera/core/onboarding';
import type { media_assets } from '@aera/db';
import { z } from 'zod';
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

/** Schema `Media` aus openapi.yaml. */
const mediaView = (media: media_assets) => ({
  id: media.id,
  kind: media.kind,
  status: media.status,
  file_name: media.file_name,
  mime_type: media.mime_type,
  size_bytes: Number(media.size_bytes),
  width: media.width,
  height: media.height,
  duration_ms: media.duration_ms === null ? null : Number(media.duration_ms),
  alt_text: media.alt_text,
  chapters: media.chapters,
  captions: [],
  preview_seconds: media.preview_seconds,
  created_at: media.created_at,
});

/** Vorerst nur öffentliche Bilder der eigenen Seite. Inhalte, Produkte und Video folgen mit ihren Bereichen. */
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
    if (purpose !== 'public_image') throw invalidField('purpose', 'unsupported', 'Noch nicht verfügbar');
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

  app.get(
    '/images/:mediaId/:variant',
    { schema: { params: mediaParams.extend({ variant: z.enum(['thumbnail', 'display']) }) } },
    async (request, reply) => {
      const { mediaId, variant } = request.params;
      const file = await db.media_variants.findFirst({
        where: {
          media_id: mediaId,
          kind: variant,
          media_assets: { purpose: 'public_image', status: 'ready', deleted_at: null },
        },
      });
      if (!file) throw notFound();
      // Kurz genug, dass ein gesperrtes Bild bald auch aus den Zwischenspeichern verschwindet.
      return reply
        .header('cache-control', 'public, max-age=3600')
        .type(file.mime_type)
        .send(await storage.get(file.storage_key));
    },
  );
}
