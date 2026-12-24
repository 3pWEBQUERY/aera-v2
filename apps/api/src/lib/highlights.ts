import { titleFrom } from '@aera/core/uploads';
import {
  captionLines,
  HIGHLIGHT_SOURCE_MIN_MS,
  HIGHLIGHTS_READY_KEY,
  lineView,
  wordsSchema,
} from '@aera/core/highlights';
import { conversionKey, type Conversion } from '@aera/core/video';
import type { DbLike, highlight_clips, highlight_runs, media_assets, Prisma } from '@aera/db';
import type { Context } from '../context';
import type { Env } from '../env';
import { imageView } from './images';
import { usageMonth } from './video';

const LINK_SECONDS = 3600;

/** Wie viele Minuten Video der Tarif im Monat erlaubt und wie viele weg sind. Gescheiterte Suchen zählen nicht. */
export async function highlightUsage(db: DbLike, creator_id: string) {
  const { month, next } = usageMonth();
  const active = await db.creator_plans.findFirst({ where: { creator_id, ended_at: null } });
  const [plan, used] = await Promise.all([
    db.plans.findUniqueOrThrow({ where: { code: active?.plan_code ?? 'standard' } }),
    db.highlight_runs.aggregate({
      where: { creator_id, status: { not: 'failed' }, created_at: { gte: month, lt: next } },
      _sum: { source_ms: true },
    }),
  ]);
  return {
    limit_minutes: plan.highlight_minutes_per_month,
    used_minutes: Math.ceil(Number(used._sum.source_ms ?? 0) / 60_000),
    resets_at: next,
  };
}

/** Der Worker meldet beim Start, ob Sprachmodell und Schlüssel da sind. */
export const highlightsReady = async ({ redis }: Pick<Context, 'redis'>) =>
  (await redis.get(HIGHLIGHTS_READY_KEY)) !== null;

/** Eigene Videos, in denen sich suchen lässt. Eines, das noch umgewandelt wird, kommt danach an die Reihe. */
export const sourceWhere = (creator_id: string) =>
  ({
    creator_id,
    kind: 'video',
    purpose: 'content',
    status: { in: ['ready', 'processing'] },
    deleted_at: null,
    storage_key: { not: null },
    // Das Video aus einem Gast-Beitrag gehört dem Gast.
    copied_from: null,
    duration_ms: { gte: HIGHLIGHT_SOURCE_MIN_MS },
  }) satisfies Prisma.media_assetsWhereInput;
export const sourceInclude = {
  post_media: { include: { posts: { select: { title: true, deleted_at: true } } }, take: 1 },
} satisfies Prisma.media_assetsInclude;
type Source = Prisma.media_assetsGetPayload<{ include: typeof sourceInclude }>;

const sourceTitle = ({ post_media: [post], file_name }: Source) =>
  post?.title || post?.posts.title || titleFrom(file_name);
export const sourceView = (env: Env, media: Source) => ({
  id: media.id,
  title: sourceTitle(media),
  duration_ms: Number(media.duration_ms),
  poster: imageView(env, media as media_assets),
  created_at: media.created_at,
});

type Run = highlight_runs & { media_assets: Source; _count: { highlight_clips: number } };
export const runInclude = {
  media_assets: { include: sourceInclude },
  _count: { select: { highlight_clips: true } },
} satisfies Prisma.highlight_runsInclude;

export async function runView({ env, redis }: Pick<Context, 'env' | 'redis'>, run: Run) {
  const media = run.media_assets;
  const converting = run.status === 'queued' && media.status === 'processing';
  const working = converting ? media.id : run.status === 'transcribing' ? run.id : null;
  const progress = working && (await redis.get(conversionKey(working)));
  return {
    id: run.id,
    source: sourceView(env, media),
    status: run.status,
    converting,
    error: run.error,
    progress: progress ? (JSON.parse(progress) as Conversion) : null,
    clip_count: run._count.highlight_clips,
    created_at: run.created_at,
  };
}

export async function clipView({ storage }: Pick<Context, 'storage'>, clip: highlight_clips) {
  return {
    id: clip.id,
    position: clip.position,
    title: clip.title,
    reason: clip.reason,
    post_text: clip.post_text,
    starts_at_ms: clip.starts_at_ms,
    ends_at_ms: clip.ends_at_ms,
    framing: clip.framing,
    focus: clip.focus,
    show_captions: clip.show_captions,
    show_link: clip.show_link,
    captions: captionLines(wordsSchema.parse(clip.words)).map(lineView),
    status: clip.status,
    revision: clip.revision,
    size_bytes: clip.size_bytes === null ? null : Number(clip.size_bytes),
    url:
      clip.status === 'ready' && clip.storage_key
        ? await storage.downloadUrl({ key: clip.storage_key, type: 'video/mp4', expiresIn: LINK_SECONDS })
        : null,
  };
}
