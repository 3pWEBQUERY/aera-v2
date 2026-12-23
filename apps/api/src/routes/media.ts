import { randomUUID } from 'node:crypto';
import { ALERT_SOUND_MAX_BYTES } from '@aera/core/alerts';
import { downloadName, uploadProblem } from '@aera/core/uploads';
import { z } from 'zod';
import { isOwner } from '../lib/creators';
import { mediaView } from '../lib/media';
import { invalidField, notFound, Problem } from '../lib/problem';
import { rateLimit } from '../lib/rate-limit';
import { previewSettings } from '../lib/sales';
import { needsSecondFactor, requireCreator, type Auth } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const UPLOAD_SECONDS = 10 * 60;
/** Grosse Dateien brauchen auf langsamen Leitungen länger. */
const LARGE_UPLOAD_SECONDS = 60 * 60;
/** So lange gilt ein Link zum Abruf (I-10). */
const LINK_SECONDS = 5 * 60;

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

/** Bilder der Seite sowie Bilder, Audio und Dateien in Beiträgen und Nachrichten. Video folgt mit dem Video-Dienst. */
export async function mediaRoutes(app: App) {
  const { db, redis, storage, processMedia } = app.ctx;

  const findOwn = async (id: string, creator_id: string) => {
    const media = await db.media_assets.findFirst({ where: { id, creator_id, deleted_at: null } });
    if (!media) throw notFound();
    return media;
  };

  /** Zugang zu einem Anhang im eigenen Gespräch (D-3). Wer es nicht führt, erhält undefined. */
  const attachment = async (auth: Auth | null, mediaId: string) => {
    if (!auth || needsSecondFactor(auth)) return undefined;
    const [row] = await db.$queryRaw<{ readable: boolean; blur: string }[]>`
      select bool_or(u.id is null or can_access(${auth.userId}::uuid, 'message_unlock', u.id)) as readable,
        coalesce(min(cr.preview_defaults ->> 'blur'), 'medium') as blur
      from message_attachments a
      join messages m on m.id = a.message_id
      join conversations c on c.id = m.conversation_id
      join creators cr on cr.id = c.creator_id
      left join message_unlocks u on u.message_id = m.id
      where a.media_id = ${mediaId}::uuid and c.user_id = ${auth.userId}::uuid
        and m.status = 'sent' and m.deleted_at is null
      having count(*) > 0`;
    return row;
  };

  app.post('/media', { config: { access: 'user' }, schema: { body: uploadBody } }, async (request, reply) => {
    const auth = requireCreator(request);
    const { kind, purpose, file_name, mime_type, size_bytes, duration_ms, checksum_sha256 } = request.body;
    const allowed =
      purpose === 'content' ||
      purpose === 'message' ||
      (purpose === 'public_image' && kind === 'image') ||
      (purpose === 'alert_sound' && kind === 'audio');
    if (!allowed) throw invalidField('purpose', 'unsupported', 'Noch nicht verfügbar');
    if (kind === 'video') throw invalidField('kind', 'unsupported', 'Noch nicht verfügbar');
    const problem =
      uploadProblem(kind, { name: file_name, type: mime_type, size: size_bytes }) ??
      (purpose === 'alert_sound' && size_bytes > ALERT_SOUND_MAX_BYTES ? 'too_large' : null);
    if (problem === 'unsupported') throw invalidField('mime_type', problem, 'Diese Art von Datei geht nicht');
    if (problem) throw invalidField('size_bytes', problem, 'Die Datei ist zu gross');
    const expiresIn = kind === 'image' ? UPLOAD_SECONDS : LARGE_UPLOAD_SECONDS;
    await rateLimit(redis, `upload:${auth.userId}`, 60, 3600);

    const storage_key = `uploads/${auth.creatorId}/${randomUUID()}`;
    const upload_url = await storage.uploadUrl({
      key: storage_key,
      type: mime_type,
      size: size_bytes,
      expiresIn,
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
        duration_ms: kind === 'audio' ? duration_ms : undefined,
        checksum_sha256,
      },
    });
    return reply.code(201).send({
      media_id: media.id,
      upload_url,
      method: 'PUT',
      headers: { 'content-type': mime_type },
      expires_at: new Date(Date.now() + expiresIn * 1000),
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
        media = await db.media_assets.update({
          where: { id: media.id },
          // Nur Bilder bereitet der Worker auf.
          data: { status: media.kind === 'image' ? 'processing' : 'ready' },
        });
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

  /** Audio und Dateien kommen direkt aus dem Bucket, nach derselben Prüfung wie der Text (F-4). */
  app.post(
    '/media/:mediaId/link',
    { config: { fromPages: true }, schema: { params: mediaParams } },
    async (request) => {
      const { mediaId } = request.params;
      const media = await db.media_assets.findFirst({
        where: {
          id: mediaId,
          purpose: { in: ['content', 'message'] },
          kind: { in: ['audio', 'file'] },
          status: 'ready',
          deleted_at: null,
        },
      });
      if (!media?.storage_key) throw notFound();
      const own = media.creator_id !== null && isOwner(request.auth, media.creator_id);
      if (!own && media.purpose === 'message') {
        if (!(await attachment(request.auth, mediaId))?.readable) throw notFound();
      } else if (!own) {
        const [use] = await db.$queryRaw<{ readable: boolean }[]>`
          select coalesce(bool_or((not m.is_locked and p.locked_visibility = 'blurred')
            or can_access(${request.auth?.userId ?? null}::uuid, 'post', p.id)), false) as readable
          from post_media m join posts p on p.id = m.post_id join creators c on c.id = p.creator_id
          where m.media_id = ${mediaId}::uuid and p.deleted_at is null and c.status = 'published'
            and p.status in ('published', 'archived')
            and (p.status = 'published' or can_access(${request.auth?.userId ?? null}::uuid, 'post', p.id))`;
        if (!use?.readable) throw notFound();
      }
      const file = media.kind === 'file';
      const named =
        file && (await db.post_media.findFirst({ where: { media_id: mediaId, title: { not: null } } }));
      return {
        url: await storage.downloadUrl({
          key: media.storage_key,
          type: file ? 'application/octet-stream' : media.mime_type,
          download: file ? downloadName(named ? named.title : null, media.file_name) : undefined,
          expiresIn: LINK_SECONDS,
        }),
        playback_token: null,
        expires_at: new Date(Date.now() + LINK_SECONDS * 1000),
      };
    },
  );

  /**
   * Bilder der Seite sieht jeder. Bei Bildern in Beiträgen entscheidet dieselbe Zugriffsprüfung wie beim Text; wer
   * keinen Zugang hat, erhält nur die unkenntliche Fassung (M-3). `blur` zeigt dem Creator im Editor eine andere Stärke.
   */
  app.get(
    '/images/:mediaId/:variant',
    {
      schema: {
        params: mediaParams.extend({ variant: z.enum(['thumbnail', 'display', 'blur']) }),
        querystring: z.object({ blur: previewSettings.shape.blur.optional() }),
      },
    },
    async (request, reply) => {
      const { mediaId, variant } = request.params;
      const media = await db.media_assets.findFirst({
        where: {
          id: mediaId,
          purpose: { in: ['public_image', 'content', 'message'] },
          status: 'ready',
          deleted_at: null,
        },
        include: { media_variants: true },
      });
      if (!media) throw notFound();
      const open = media.purpose === 'public_image';
      let kind: string = variant;
      if (!open) {
        const [post] =
          media.purpose === 'message'
            ? [await attachment(request.auth, mediaId)]
            : await db.$queryRaw<{ readable: boolean; blur: string }[]>`
          select * from (
            select coalesce(p.preview_settings ->> 'blur', c.preview_defaults ->> 'blur', 'medium') as blur,
              (not m.is_locked and p.locked_visibility = 'blurred') or can_access(${request.auth?.userId ?? null}::uuid, 'post', p.id) as readable,
              p.locked_visibility
            from post_media m join posts p on p.id = m.post_id join creators c on c.id = p.creator_id
            where ${mediaId}::uuid in (m.media_id, m.cover_media_id) and p.status = 'published' and p.deleted_at is null and c.status = 'published'
          ) used
          where readable or locked_visibility = 'blurred'
          order by readable desc limit 1`;
        const own = media.creator_id !== null && isOwner(request.auth, media.creator_id);
        if (!own && !(variant === 'blur' ? post : post?.readable)) throw notFound();
        if (variant === 'blur') kind = `blur_${(own && request.query.blur) || (post?.blur ?? 'medium')}`;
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
