import { randomUUID } from 'node:crypto';
import { PACK_IMAGE_MAX_BYTES } from '@aera/core/avatar-packs';
import { ALERT_SOUND_MAX_BYTES } from '@aera/core/alerts';
import { FAN_FILE_MAX_BYTES, FAN_VIDEO_MAX_MS } from '@aera/core/inbox';
import { downloadName, uploadProblem } from '@aera/core/uploads';
import {
  CAPTION_LANGUAGES,
  CAPTION_MAX_BYTES,
  CAPTION_TYPE,
  CHAPTER_TITLE_MAX,
  CHAPTERS_MAX,
  conversionKey,
  RENDITIONS,
  type Conversion,
} from '@aera/core/video';
import type { FastifyRequest } from 'fastify';
import { z } from 'zod';
import {
  attachmentAccess,
  communityAccess,
  isCreatorFile,
  isFanUpload,
  requirePlayable,
} from '../lib/access';
import { openGroup, requireGroupWriter } from '../lib/inbox-groups';
import { attachmentsNotAllowed, fanMayAttach, openConversation } from '../lib/inbox';
import { openPost, requireTalk } from '../lib/comments';
import { forumRights, openForum } from '../lib/forum';
import { personalCopy } from '../lib/downloads';
import { mediaView, prepareUpload } from '../lib/media';
import { requireFlag } from '../lib/platform';
import { invalidField, notFound, Problem } from '../lib/problem';
import { ipKey, rateLimit } from '../lib/rate-limit';
import { previewSettings } from '../lib/sales';
import { countPlayback, playbackLink, playlist, PLAYLIST_TYPE, readToken, videoUsage } from '../lib/video';
import { isStaff, requireAuth, requireCreator, teamRoleRequired, type Auth } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const UPLOAD_SECONDS = 10 * 60;
/** Grosse Dateien brauchen auf langsamen Leitungen länger. */
const LARGE_UPLOAD_SECONDS = 60 * 60;
/** So lange gilt ein Link zum Abruf (I-10). */
const LINK_SECONDS = 5 * 60;

const uploadBody = z.strictObject({
  kind: z.enum(['image', 'video', 'audio', 'file']),
  purpose: z.enum([
    'content',
    'public_image',
    'product',
    'message',
    'alert_sound',
    'community',
    'avatar',
    'avatar_pack',
  ]),
  /** Forum, in dem die Datei erscheinen soll. */
  forum_id: z.uuid().optional(),
  /** Beitrag, unter dem die Datei in einem Kommentar erscheinen soll. */
  post_id: z.uuid().optional(),
  /** Gespräch, in das ein Fan die Datei schickt. */
  conversation_id: z.uuid().optional(),
  file_name: z.string().trim().min(1).max(200),
  mime_type: z.string().max(100),
  size_bytes: z.number().int().min(1),
  duration_ms: z.number().int().min(1).optional(),
  checksum_sha256: z.string().max(100).optional(),
});
/** Aus Foren und Kommentaren laden Fans auch auf der Adresse des Creators hoch. */
const uploads = { access: 'user', fromPages: true } as const;
const mediaParams = z.object({ mediaId: z.uuid() });
const captionParams = mediaParams.extend({ captionId: z.uuid() });
const tokenQuery = z.object({ token: z.string().max(1000) });
const updateBody = z
  .strictObject({
    alt_text: z.string().trim().max(500).nullable(),
    chapters: z
      .array(
        z.strictObject({
          starts_at_ms: z.number().int().min(0),
          title: z.string().trim().min(1).max(CHAPTER_TITLE_MAX),
        }),
      )
      .max(CHAPTERS_MAX)
      .refine((list) => list.every((item, i) => !i || item.starts_at_ms > list[i - 1]!.starts_at_ms), {
        message: 'Kapitel stehen in der Reihenfolge des Videos',
      }),
    preview_seconds: z.number().int().min(1).max(120).nullable(),
  })
  .partial();
const captionBody = z.strictObject({
  language: z.enum(CAPTION_LANGUAGES),
  label: z.string().trim().min(1).max(50),
  size_bytes: z.number().int().min(1).max(CAPTION_MAX_BYTES),
});

/**
 * Bilder der Seite, Dateien von Produkten sowie Bilder, Videos, Audio und Dateien in Beiträgen und Nachrichten.
 */
export async function mediaRoutes(app: App) {
  const { db, env, redis, storage, makeVideoClip } = app.ctx;

  const withCaptions = { media_captions: { orderBy: { created_at: 'asc' } } } as const;

  const findOwn = async (id: string, auth: Auth) => {
    const media = await db.media_assets.findFirst({
      where: { id, deleted_at: null },
      include: withCaptions,
    });
    if (!media || !(isCreatorFile(auth, media) || isFanUpload(auth, media))) throw notFound();
    return media;
  };

  /** Ob ein Fan die Datei in sein Gespräch schickt. Sonst lädt der Creator sie für sich hoch. */
  async function fanUpload(auth: Auth, { conversation_id, purpose }: z.infer<typeof uploadBody>) {
    if (!conversation_id) return false;
    if (purpose !== 'message') throw invalidField('conversation_id', 'unsupported', 'Gehört zu Nachrichten');
    if (await db.inbox_groups.count({ where: { id: conversation_id } })) {
      const open = await openGroup(db, auth, conversation_id);
      await requireGroupWriter(db, open);
      return !open.admin;
    }
    const { conversation, creator, side } = await openConversation(db, auth, conversation_id);
    if (side === 'creator') return false;
    if (!(await fanMayAttach(db, creator, conversation.id, auth.userId))) throw attachmentsNotAllowed();
    return true;
  }

  /** Uploads für ein Forum oder einen Kommentar gehören keinem Creator, auch wenn er selbst schreibt. */
  async function communityUpload(
    request: FastifyRequest,
    { forum_id, post_id, purpose, kind }: z.infer<typeof uploadBody>,
  ) {
    if (purpose !== 'community') return false;
    if (kind !== 'image' && kind !== 'video')
      throw invalidField('kind', 'unsupported', 'Hier gehen Bilder und Videos');
    if (post_id) {
      const { post, viewer } = await openPost(db, request, post_id);
      await requireTalk(db, post, viewer);
      return true;
    }
    if (!forum_id) throw invalidField('forum_id', 'missing', 'Es fehlt das Forum');
    const { forum, viewer } = await openForum(db, request, { id: forum_id });
    const chat = forum.kind === 'chat';
    if (chat && kind !== 'image') throw invalidField('kind', 'unsupported', 'In Kanälen gehen nur Bilder');
    const rights = (await forumRights(db, viewer, [forum_id])).get(forum_id);
    if (!rights?.[chat ? 'comment' : 'thread']) throw notFound();
    return true;
  }

  app.post(
    '/media',
    { config: { ...uploads, team: ['editorial', 'inbox'] }, schema: { body: uploadBody } },
    async (request, reply) => {
      await requireFlag(db, 'uploads');
      const auth = requireAuth(request);
      // Ein Profilbild gehört der Person, auch wenn sie selbst Creator ist.
      const fan =
        request.body.purpose === 'avatar' ||
        (await communityUpload(request, request.body)) ||
        (await fanUpload(auth, request.body));
      const creatorId = fan ? null : requireCreator(request).creatorId;
      const { kind, purpose, file_name, mime_type, size_bytes, duration_ms, checksum_sha256 } = request.body;
      const only = {
        public_image: 'image',
        product: 'file',
        alert_sound: 'audio',
        avatar: 'image',
        avatar_pack: 'image',
      }[purpose as string];
      if (creatorId && !isCreatorFile(auth, { creator_id: creatorId, purpose })) throw teamRoleRequired();
      if (!['content', 'message', 'community'].includes(purpose) && only !== kind)
        throw invalidField('purpose', 'unsupported', 'Noch nicht verfügbar');
      const problem =
        uploadProblem(kind, { name: file_name, type: mime_type, size: size_bytes }) ??
        (purpose === 'alert_sound' && size_bytes > ALERT_SOUND_MAX_BYTES ? 'too_large' : null) ??
        (purpose === 'avatar_pack' && size_bytes > PACK_IMAGE_MAX_BYTES ? 'too_large' : null) ??
        (fan && size_bytes > FAN_FILE_MAX_BYTES ? 'too_large' : null);
      if (problem === 'unsupported')
        throw invalidField('mime_type', problem, 'Diese Art von Datei geht nicht');
      if (problem) throw invalidField('size_bytes', problem, 'Die Datei ist zu gross');
      if (fan && kind === 'video') {
        if ((duration_ms ?? 0) > FAN_VIDEO_MAX_MS)
          throw new Problem(422, 'video_too_long', 'Das Video ist zu lang');
        await rateLimit(redis, `fan-video:${auth.userId}`, 10, 3600);
      }
      if (kind === 'video' && creatorId) {
        const usage = await videoUsage(db, creatorId);
        if (usage.stored_minutes + (duration_ms ?? 1) / 60_000 > usage.storage_limit_minutes)
          throw new Problem(403, 'plan_limit_reached', 'Der Videospeicher ist voll');
      }
      const expiresIn = kind === 'image' ? UPLOAD_SECONDS : LARGE_UPLOAD_SECONDS;
      // Ein Paket besteht aus vielen kleinen Bildern.
      if (purpose === 'avatar_pack') await rateLimit(redis, `avatar-pack:${auth.userId}`, 400, 3600);
      else await rateLimit(redis, `upload:${auth.userId}`, 60, 3600);

      const storage_key = `uploads/${creatorId ?? 'fans'}/${randomUUID()}`;
      const upload_url = await storage.uploadUrl({
        key: storage_key,
        type: mime_type,
        size: size_bytes,
        expiresIn,
      });
      // Was das Team hochlädt, gehört dem Inhaber: Es verschwindet mit seinem Konto, nicht mit dem des Mitglieds.
      const owner =
        creatorId && (await db.creators.findUniqueOrThrow({ where: { id: creatorId } })).owner_user_id;
      const media = await db.media_assets.create({
        data: {
          creator_id: creatorId,
          uploaded_by: owner ?? auth.userId,
          kind,
          purpose,
          storage_key,
          file_name,
          mime_type,
          size_bytes,
          duration_ms: kind === 'audio' || kind === 'video' ? duration_ms : undefined,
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
    },
  );

  app.post(
    '/media/:mediaId/complete',
    { config: uploads, schema: { params: mediaParams } },
    async (request, reply) => {
      let media = await findOwn(request.params.mediaId, requireAuth(request));
      if (media.status === 'awaiting_upload') {
        const size = media.storage_key && (await storage.size(media.storage_key));
        if (size !== Number(media.size_bytes)) {
          throw new Problem(409, 'upload_incomplete', 'Die Datei ist nicht vollständig angekommen');
        }
        media = await db.$transaction(async (tx) => {
          const { id, purpose } = media;
          const { count } = await tx.media_assets.updateMany({
            where: { id, status: 'awaiting_upload' },
            // Der Worker prüft jede Datei und gibt sie frei; Bilder und Videos bereitet er dabei auf.
            data: { status: 'processing' },
          });
          // Private Nachrichten sieht die Moderation nur, wenn jemand sie meldet.
          if (count && purpose !== 'message') {
            await tx.content_scans.create({ data: { media_id: id, kind: 'manual_sample' } });
          }
          return tx.media_assets.findUniqueOrThrow({ where: { id }, include: { media_captions: true } });
        });
      }
      // Auch bei einer Wiederholung: Der erste Versuch kann vor der Warteschlange gescheitert sein.
      if (media.status === 'processing') await prepareUpload(app.ctx, media);
      return reply.code(202).send(mediaView(media));
    },
  );

  app.get('/media/:mediaId', { config: uploads, schema: { params: mediaParams } }, async (request) => {
    const media = await findOwn(request.params.mediaId, requireAuth(request));
    if (media.kind !== 'video' || media.status !== 'processing') return mediaView(media);
    const conversion = await redis.get(conversionKey(media.id));
    const waiting: Conversion = { state: 'waiting', percent: 0, seconds_left: null };
    return { ...mediaView(media), conversion: conversion ? JSON.parse(conversion) : waiting };
  });

  app.patch(
    '/media/:mediaId',
    { config: { access: 'user', team: ['editorial'] }, schema: { params: mediaParams, body: updateBody } },
    async (request) => {
      const auth = requireAuth(request);
      requireCreator(request);
      const media = await findOwn(request.params.mediaId, auth);
      const { chapters, preview_seconds } = request.body;
      if (media.kind !== 'video' && (chapters || preview_seconds !== undefined))
        throw invalidField('kind', 'unsupported', 'Kapitel und Ausschnitt gibt es nur für Videos');
      const { status } = await db.media_assets.update({ where: { id: media.id }, data: request.body });
      if (preview_seconds !== undefined && preview_seconds !== media.preview_seconds) {
        const old = { media_id: media.id, kind: 'preview_clip' };
        const clip = await db.media_variants.findUnique({ where: { media_id_kind: old } });
        await db.media_variants.deleteMany({ where: old });
        if (clip) await storage.remove([clip.storage_key]);
        // Ist das Video noch in Arbeit, entsteht der Ausschnitt gleich danach.
        if (preview_seconds && status === 'ready') await makeVideoClip({ id: media.id });
      }
      return mediaView(await findOwn(media.id, auth));
    },
  );

  /** Untertitel lädt der Browser wie jede Datei direkt in den Bucket. Je Sprache gilt die neuste. */
  app.post(
    '/media/:mediaId/captions',
    { config: { access: 'user', team: ['editorial'] }, schema: { params: mediaParams, body: captionBody } },
    async (request, reply) => {
      const auth = requireAuth(request);
      requireCreator(request);
      const media = await findOwn(request.params.mediaId, auth);
      if (media.kind !== 'video')
        throw invalidField('kind', 'unsupported', 'Untertitel gibt es nur für Videos');
      await rateLimit(redis, `upload:${auth.userId}`, 60, 3600);
      const { language, label, size_bytes } = request.body;
      const storage_key = `videos/${media.id}/captions-${randomUUID()}.vtt`;
      const where = { media_id_language: { media_id: media.id, language } };
      const old = await db.media_captions.findUnique({ where });
      await db.media_captions.upsert({
        where,
        create: { ...where.media_id_language, label, storage_key },
        update: { label, storage_key },
      });
      if (old) await storage.remove([old.storage_key]);
      return reply.code(201).send({
        media_id: media.id,
        upload_url: await storage.uploadUrl({
          key: storage_key,
          type: CAPTION_TYPE,
          size: size_bytes,
          expiresIn: UPLOAD_SECONDS,
        }),
        method: 'PUT',
        headers: { 'content-type': CAPTION_TYPE },
        expires_at: new Date(Date.now() + UPLOAD_SECONDS * 1000),
      });
    },
  );

  app.delete(
    '/media/:mediaId/captions/:captionId',
    { config: { access: 'user', team: ['editorial'] }, schema: { params: captionParams } },
    async (request, reply) => {
      const { mediaId, captionId } = request.params;
      requireCreator(request);
      const media = await findOwn(mediaId, requireAuth(request));
      const caption = media.media_captions.find((c) => c.id === captionId);
      if (!caption) throw notFound();
      await db.media_captions.delete({ where: { id: captionId } });
      await storage.remove([caption.storage_key]);
      return reply.code(204).send();
    },
  );

  /** Der Player lädt Untertitel mit demselben Token wie das Video. */
  app.get(
    '/media/:mediaId/captions/:captionId',
    { schema: { params: captionParams, querystring: tokenQuery } },
    async (request, reply) => {
      const { mediaId, captionId } = request.params;
      readToken(env, request.query.token, mediaId);
      const caption = await db.media_captions.findFirst({
        where: { id: captionId, media_id: mediaId, media_assets: { status: 'ready', deleted_at: null } },
      });
      const size = caption && (await storage.size(caption.storage_key));
      if (!size || size > CAPTION_MAX_BYTES) throw notFound();
      return reply
        .header('cache-control', 'private, max-age=300')
        .header('x-content-type-options', 'nosniff')
        .type(CAPTION_TYPE)
        .send(await storage.get(caption.storage_key));
    },
  );

  /** Freier Ausschnitt eines gesperrten Videos (M-4), für alle, die den Beitrag hinter Milchglas sehen. */
  app.get('/media/:mediaId/preview', { schema: { params: mediaParams } }, async (request, reply) => {
    const { mediaId } = request.params;
    const clip = await db.media_variants.findFirst({
      where: {
        media_id: mediaId,
        kind: 'preview_clip',
        media_assets: {
          status: 'ready',
          deleted_at: null,
          post_media: {
            some: {
              posts: {
                status: 'published',
                deleted_at: null,
                locked_visibility: 'blurred',
                creators: { status: 'published' },
              },
            },
          },
        },
      },
    });
    if (!clip) throw notFound();
    const url = await storage.downloadUrl({
      key: clip.storage_key,
      type: clip.mime_type,
      expiresIn: LINK_SECONDS,
    });
    return reply.header('cache-control', 'private, no-store').redirect(url);
  });

  /** Audio, Videos und Dateien kommen direkt aus dem Bucket, nach derselben Prüfung wie der Text (F-4). */
  app.post(
    '/media/:mediaId/link',
    { config: { fromPages: true }, schema: { params: mediaParams } },
    async (request, reply) => {
      const { mediaId } = request.params;
      const media = await requirePlayable(db, request.auth, mediaId, ['audio', 'video', 'file']);
      if (!media.storage_key) throw notFound();
      if (media.kind === 'video') {
        await rateLimit(redis, `video:${ipKey(request.ip)}`, 120, 3600);
        return playbackLink(db, env, request.auth, media);
      }
      const file = media.kind === 'file';
      const copy = file ? await personalCopy(app.ctx, request.auth, media) : null;
      if (copy && !copy.storage_key) return reply.code(202).send({ preparing: true });
      const named =
        file &&
        ((await db.post_media.findFirst({ where: { media_id: mediaId, title: { not: null } } })) ??
          (await db.lessons.findFirst({ where: { media_id: mediaId } })));
      return {
        url: await storage.downloadUrl({
          key: copy?.storage_key ?? media.storage_key,
          type: file ? 'application/octet-stream' : media.mime_type,
          download: file ? downloadName(named ? named.title : null, media.file_name) : undefined,
          expiresIn: LINK_SECONDS,
        }),
        playback_token: null,
        expires_at: new Date(Date.now() + LINK_SECONDS * 1000),
      };
    },
  );

  /** Wiedergabelisten eines Videos. Das Token steht in der Adresse, denn der Player von Safari schickt keine Kopfzeilen. */
  app.get(
    '/media/:mediaId/stream/:playlist',
    {
      schema: {
        params: mediaParams.extend({
          playlist: z.enum(['master.m3u8', ...RENDITIONS.map((name) => `${name}.m3u8` as const)]),
        }),
        querystring: tokenQuery,
      },
    },
    async (request, reply) => {
      const { mediaId, playlist: file } = request.params;
      const token = readToken(env, request.query.token, mediaId);
      // Auch mit gültigem Token: Ein gelöschtes oder gesperrtes Video läuft nicht weiter.
      if (!(await db.media_assets.count({ where: { id: mediaId, status: 'ready', deleted_at: null } })))
        throw notFound();
      const name = file.replace('.m3u8', '') as 'master' | (typeof RENDITIONS)[number];
      return reply
        .header('cache-control', 'private, no-store')
        .type(PLAYLIST_TYPE)
        .send(await playlist(storage, name, token, request.query.token));
    },
  );

  /** Der Player meldet beim Abspielen, wie viele Sekunden dazugekommen sind (S-7). */
  app.post(
    '/media/:mediaId/playback',
    {
      config: { fromPages: true },
      schema: {
        params: mediaParams,
        body: z.strictObject({
          playback_token: z.string().max(1000),
          seconds: z.number().int().min(1).max(120),
        }),
      },
    },
    async (request, reply) => {
      const { mediaId } = request.params;
      const token = readToken(env, request.body.playback_token, mediaId);
      const media = await db.media_assets.findUnique({ where: { id: mediaId } });
      if (media?.creator_id) await countPlayback(app.ctx, media.creator_id, token, request.body.seconds);
      return reply.code(204).send();
    },
  );

  app.get(
    '/creators/me/video-usage',
    { config: { access: 'user', team: ['editorial', 'inbox'] } },
    async (request) => videoUsage(db, requireCreator(request).creatorId),
  );

  /**
   * Bilder der Seite sieht jeder. Bei Bildern in Beiträgen entscheidet dieselbe Zugriffsprüfung wie beim Text; wer
   * keinen Zugang hat, erhält nur die unkenntliche Fassung (M-3). `blur` zeigt dem Creator im Editor eine andere Stärke.
   */
  app.get(
    '/images/:mediaId/:variant',
    {
      schema: {
        params: mediaParams.extend({
          variant: z.enum(['thumbnail', 'display', 'avatar', 'blur', 'og_image']),
        }),
        querystring: z.object({ blur: previewSettings.shape.blur.optional() }),
      },
    },
    async (request, reply) => {
      const { mediaId, variant } = request.params;
      const media = await db.media_assets.findFirst({
        where: {
          id: mediaId,
          purpose: { in: ['public_image', 'content', 'message', 'community', 'avatar', 'avatar_pack'] },
          status: 'ready',
          deleted_at: null,
        },
        include: {
          media_variants: true,
          _count: { select: { users_users_avatar_media_idTomedia_assets: true, avatar_pack_images: true } },
        },
      });
      if (!media) throw notFound();
      // Ein Profilbild sehen alle, solange es jemand trägt. Danach sieht es nur noch, wer es hochgeladen hat.
      const open =
        media.purpose === 'public_image' ||
        (media.purpose === 'avatar' && media._count.users_users_avatar_media_idTomedia_assets > 0) ||
        (media.purpose === 'avatar_pack' && media._count.avatar_pack_images > 0);
      let kind: string = variant;
      if (!open) {
        const [post] =
          media.purpose === 'message'
            ? [await attachmentAccess(db, request.auth, mediaId)]
            : media.purpose === 'community'
              ? [await communityAccess(db, request.auth, mediaId)]
              : ['avatar', 'avatar_pack'].includes(media.purpose)
                ? []
                : await db.$queryRaw<{ readable: boolean; blur: string }[]>`
          select * from (
            select coalesce(p.preview_settings ->> 'blur', c.preview_defaults ->> 'blur', 'medium') as blur,
              (p.status = 'published' and not m.is_locked and p.locked_visibility = 'blurred')
                or can_access(${request.auth?.userId ?? null}::uuid, 'post', p.id) as readable,
              p.status,
              p.locked_visibility
            from post_media m join posts p on p.id = m.post_id join creators c on c.id = p.creator_id
            where ${mediaId}::uuid in (m.media_id, m.cover_media_id) and p.status in ('published', 'archived') and p.deleted_at is null and c.status in ('published', 'deleted')
            union all
            select 'medium', can_access(${request.auth?.userId ?? null}::uuid, 'lesson', l.id), 'lesson', 'hidden'
            from lessons l where l.media_id = ${mediaId}::uuid
          ) used
          where readable or (status = 'published' and locked_visibility = 'blurred')
          order by readable desc limit 1`;
        // Die Moderation sieht gemeldete Inhalte ganz (A-3). Anhänge aus Gesprächen nur nach einer Meldung.
        const own =
          isCreatorFile(request.auth, media) ||
          isFanUpload(request.auth, media) ||
          (media.purpose !== 'message' && isStaff(request.auth));
        if (!own && !(variant === 'blur' ? post : post?.readable)) throw notFound();
        if (variant === 'blur') kind = `blur_${(own && request.query.blur) || (post?.blur ?? 'medium')}`;
      }
      const find = (name: string) => media.media_variants.find((v) => v.kind === name);
      // Bilder in Beiträgen und ältere Bilder der Seite haben keinen eigenen Zuschnitt für Vorschauen.
      const file = find(kind) ?? (kind === 'og_image' ? find('display') : undefined);
      if (!file) throw notFound();
      // Kurz genug, dass ein gesperrtes Bild bald auch aus den Zwischenspeichern verschwindet.
      return reply
        .header('cache-control', open ? 'public, max-age=3600' : 'private, max-age=300')
        .type(file.mime_type)
        .send(await storage.get(file.storage_key));
    },
  );
}
