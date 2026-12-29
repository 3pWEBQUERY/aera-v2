import { AI_DEFAULT_MODEL } from '@aera/core/ai';
import {
  CAPTION_LINE_MAX,
  CLIP_MAX_MS,
  CLIP_MIN_MS,
  CLIP_TEXT_MAX,
  CLIP_TITLE_MAX,
  editLines,
  FRAMINGS,
  moveBounds,
  wordsSchema,
  wordsBetween,
  HIGHLIGHT_CLIPS_MAX,
} from '@aera/core/highlights';
import { downloadName } from '@aera/core/uploads';
import { aiAvailable, aiSettings } from '@aera/db/ai';
import { z } from 'zod';
import type { FastifyRequest } from 'fastify';
import { editing, studioPlan } from '../lib/creators';
import {
  clipView,
  highlightsReady,
  highlightUsage,
  runInclude,
  runView,
  sourceInclude,
  sourceView,
  sourceWhere,
} from '../lib/highlights';
import { requireFlag } from '../lib/platform';
import { invalidField, notFound, Problem } from '../lib/problem';
import { requireCreator } from '../plugins/sessions';
import type { App } from '../plugins/validation';

/** So viele Videos darf ein Creator auf einmal einreihen. Es läuft immer nur eines. */
const OPEN_MAX = 3;
const RUNS_MAX = 50;
const LINK_SECONDS = 600;

const text = (max: number, min = 0) =>
  z
    .string()
    .transform((v) => v.replaceAll('\0', '').trim())
    .pipe(z.string().min(min).max(max));
const runParams = z.object({ highlightRunId: z.uuid() });
const clipParams = z.object({ highlightClipId: z.uuid() });
const clipInput = z
  .strictObject({
    title: text(CLIP_TITLE_MAX, 1),
    post_text: text(CLIP_TEXT_MAX),
    starts_at_ms: z.number().int().min(0),
    ends_at_ms: z.number().int().min(1),
    framing: z.enum(FRAMINGS),
    focus: z.number().int().min(0).max(100),
    show_captions: z.boolean(),
    show_link: z.boolean(),
    /** Alle Zeilen in ihrer Reihenfolge. */
    captions: z.array(text(CAPTION_LINE_MAX)).max(500),
  })
  .partial();
function checkBounds(starts_at_ms: number, ends_at_ms: number, duration: number) {
  const length = ends_at_ms - starts_at_ms;
  if (length < CLIP_MIN_MS || length > CLIP_MAX_MS)
    throw invalidField('ends_at_ms', 'invalid_length', 'Ein Clip dauert 5 bis 90 Sekunden');
  if (ends_at_ms > duration) throw invalidField('ends_at_ms', 'too_late', 'Das Video ist vorher zu Ende');
}
const config = { access: 'user', team: ['editorial'] } as const;

/** Highlights: kurze Clips im Hochformat aus einem langen Video. */
export async function highlightRoutes(app: App) {
  const { ctx } = app;
  const { db, env, storage } = ctx;
  const ready = async () =>
    (await highlightsReady(ctx)) && aiAvailable(db, await aiSettings(db, 'highlights', AI_DEFAULT_MODEL));
  const access = {
    config,
    preHandler: async (request: FastifyRequest) => {
      const { creatorId } = requireCreator(request);
      if (!(await studioPlan(db, creatorId)).plan_access.highlights)
        throw new Problem(403, 'plan_required', 'Highlights gibt es ab dem Pro-Tarif');
    },
  };

  app.get('/creators/me/highlights', access, async (request) => {
    const { creatorId: creator_id } = requireCreator(request);
    const [available, usage, runs] = await Promise.all([
      ready(),
      highlightUsage(db, creator_id),
      db.highlight_runs.findMany({
        where: { creator_id, deleted_at: null },
        include: runInclude,
        orderBy: { id: 'desc' },
        take: RUNS_MAX,
      }),
    ]);
    return { available, usage, items: await Promise.all(runs.map((run) => runView(ctx, run))) };
  });

  app.get('/creators/me/highlight-sources', access, async (request) => {
    const rows = await db.media_assets.findMany({
      where: sourceWhere(requireCreator(request).creatorId),
      include: sourceInclude,
      orderBy: { created_at: 'desc' },
      take: 100,
    });
    return { items: rows.map((media) => sourceView(env, media)) };
  });

  app.post(
    '/creators/me/highlights',
    { ...access, schema: { body: z.strictObject({ media_id: z.uuid() }) } },
    async (request, reply) => {
      if (!(await ready()))
        throw new Problem(409, 'highlights_unavailable', 'Highlights sind derzeit nicht verfügbar');
      const run = await editing(request, async (tx, { id: creator_id }, { userId }) => {
        await requireFlag(tx, 'uploads');
        const media = await tx.media_assets.findFirst({
          where: { ...sourceWhere(creator_id), id: request.body.media_id },
        });
        if (!media) throw invalidField('media_id', 'not_found', 'Dieses Video gibt es nicht');
        const open = await tx.highlight_runs.findMany({
          where: { creator_id, deleted_at: null, status: { notIn: ['ready', 'failed'] } },
        });
        if (open.length >= OPEN_MAX || open.some((other) => other.media_id === media.id))
          throw new Problem(409, 'highlights_running', 'Dafür läuft schon eine Suche');
        const { limit_minutes, used_minutes } = await highlightUsage(tx, creator_id);
        if (used_minutes + Number(media.duration_ms) / 60_000 > limit_minutes)
          throw new Problem(403, 'highlight_limit_reached', 'So viele Minuten sind im Tarif nicht mehr frei');
        return tx.highlight_runs.create({
          data: { creator_id, media_id: media.id, created_by: userId, source_ms: media.duration_ms! },
          include: runInclude,
        });
      });
      // Sonst beginnt der Worker damit, sobald das Video umgewandelt ist. Das kann gerade eben geschehen sein.
      const media = await db.media_assets.findUniqueOrThrow({ where: { id: run.media_id } });
      if (media.status !== 'processing') await ctx.findHighlights({ id: run.id });
      return reply.code(201).send(await runView(ctx, run));
    },
  );

  app.get(
    '/creators/me/highlights/:highlightRunId',
    { ...access, schema: { params: runParams } },
    async (request) => {
      const run = await db.highlight_runs.findFirst({
        where: {
          id: request.params.highlightRunId,
          creator_id: requireCreator(request).creatorId,
          deleted_at: null,
        },
        include: { ...runInclude, highlight_clips: { orderBy: { position: 'asc' } } },
      });
      if (!run) throw notFound();
      const clips = await Promise.all(run.highlight_clips.map((clip) => clipView(ctx, clip)));
      return { ...(await runView(ctx, run)), clips };
    },
  );

  /** Löscht Clips und Text. Die Zeile bleibt ohne Inhalt, weil ihre Minuten verbraucht sind. */
  app.delete(
    '/creators/me/highlights/:highlightRunId',
    { ...access, schema: { params: runParams } },
    async (request, reply) => {
      const { highlightRunId: id } = request.params;
      const { creatorId: creator_id } = requireCreator(request);
      const files = await db.$transaction(async (tx) => {
        const { count } = await tx.highlight_runs.updateMany({
          where: { id, creator_id, deleted_at: null },
          data: { deleted_at: new Date(), words: [] },
        });
        if (!count) throw notFound();
        // Noch nicht begonnen: Dann kostet die Suche auch keine Minuten.
        await tx.highlight_runs.updateMany({ where: { id, status: 'queued' }, data: { status: 'failed' } });
        const clips = await tx.highlight_clips.findMany({ where: { run_id: id } });
        await tx.highlight_clips.deleteMany({ where: { run_id: id } });
        return clips.flatMap((clip) => clip.storage_key ?? []);
      });
      await storage.remove(files);
      return reply.code(204).send();
    },
  );

  // Weitere Ausschnitte verwenden das bereits vorhandene Transkript dieser Suche.
  app.post(
    '/creators/me/highlights/:highlightRunId/clips',
    {
      ...access,
      schema: {
        params: runParams,
        body: clipInput
          .omit({ captions: true })
          .required({ title: true, starts_at_ms: true, ends_at_ms: true }),
      },
    },
    async (request, reply) => {
      const { highlightRunId: run_id } = request.params;
      const { starts_at_ms, ends_at_ms } = request.body;
      const clip = await editing(request, async (tx, { id: creator_id }) => {
        await requireFlag(tx, 'uploads');
        // Auch beim gleichzeitigen Löschen der Suche darf kein verwaister Clip entstehen.
        await tx.$queryRaw`select id from highlight_runs where id = ${run_id}::uuid and creator_id = ${creator_id}::uuid for update`;
        const run = await tx.highlight_runs.findFirst({
          where: { id: run_id, creator_id, deleted_at: null, status: 'ready' },
        });
        if (!run) throw notFound();
        checkBounds(starts_at_ms, ends_at_ms, Number(run.source_ms));
        const { _count, _max } = await tx.highlight_clips.aggregate({
          where: { run_id },
          _count: true,
          _max: { position: true },
        });
        if (_count >= 2 * HIGHLIGHT_CLIPS_MAX)
          throw new Problem(409, 'highlight_clips_full', 'Lösche zuerst einen Clip aus diesem Video');
        return tx.highlight_clips.create({
          data: {
            ...request.body,
            run_id,
            creator_id,
            position: (_max.position ?? 0) + 1,
            words: wordsBetween(wordsSchema.parse(run.words ?? []), starts_at_ms, ends_at_ms),
          },
        });
      });
      await ctx.cutClip({ id: clip.id }, clip.revision);
      return reply.code(201).send(await clipView(ctx, clip));
    },
  );

  const findClip = async (id: string, creator_id: string, tx: Pick<typeof db, 'highlight_clips'> = db) => {
    const clip = await tx.highlight_clips.findFirst({
      where: { id, creator_id },
      include: { highlight_runs: true },
    });
    if (!clip) throw notFound();
    return clip;
  };

  /** Titel und Beitragstext ändern nur den Eintrag. Alles andere schneidet den Clip neu, ebenso ein gescheiterter Clip. */
  app.patch(
    '/creators/me/highlight-clips/:highlightClipId',
    { ...access, schema: { params: clipParams, body: clipInput } },
    async (request) => {
      const { title, post_text, captions, ...look } = request.body;
      const clip = await editing(request, async (tx, { id: creator_id }) => {
        const before = await findClip(request.params.highlightClipId, creator_id, tx);
        const { starts_at_ms = before.starts_at_ms, ends_at_ms = before.ends_at_ms } = look;
        checkBounds(starts_at_ms, ends_at_ms, Number(before.highlight_runs.source_ms));
        const old = wordsSchema.parse(before.words);
        const edited = captions ? editLines(old, captions) : old;
        if (!edited) throw invalidField('captions', 'line_count', 'Die Zahl der Zeilen hat sich geändert');
        const words = moveBounds(
          wordsSchema.parse(before.highlight_runs.words ?? []),
          { ...before, words: edited },
          starts_at_ms,
          ends_at_ms,
        );
        const redo =
          before.status === 'failed' ||
          Object.entries(look).some(([key, value]) => before[key as keyof typeof look] !== value) ||
          JSON.stringify(words) !== JSON.stringify(old);
        return tx.highlight_clips.update({
          where: { id: before.id },
          data: {
            title,
            post_text,
            updated_at: new Date(),
            ...(redo && { ...look, words, status: 'queued', revision: { increment: 1 } }),
          },
        });
      });
      if (clip.status === 'queued') await ctx.cutClip({ id: clip.id }, clip.revision);
      return clipView(ctx, clip);
    },
  );

  app.delete(
    '/creators/me/highlight-clips/:highlightClipId',
    { ...access, schema: { params: clipParams } },
    async (request, reply) => {
      const clip = await findClip(request.params.highlightClipId, requireCreator(request).creatorId);
      // Gleichzeitig kann der Worker eine neue Fassung ablegen, darum zählt die Datei der gelöschten Zeile.
      const { storage_key } = await db.highlight_clips.delete({ where: { id: clip.id } });
      if (storage_key) await storage.remove([storage_key]);
      return reply.code(204).send();
    },
  );

  /** Kurzlebiger Link, der die Datei speichert statt abspielt. */
  app.post(
    '/creators/me/highlight-clips/:highlightClipId/download',
    { ...access, schema: { params: clipParams } },
    async (request) => {
      const clip = await findClip(request.params.highlightClipId, requireCreator(request).creatorId);
      if (clip.status !== 'ready' || !clip.storage_key)
        throw new Problem(409, 'clip_not_ready', 'Der Clip ist noch nicht fertig');
      return {
        url: await storage.downloadUrl({
          key: clip.storage_key,
          type: 'video/mp4',
          download: downloadName(clip.title, 'clip.mp4'),
          expiresIn: LINK_SECONDS,
        }),
        expires_at: new Date(Date.now() + LINK_SECONDS * 1000),
      };
    },
  );
}
