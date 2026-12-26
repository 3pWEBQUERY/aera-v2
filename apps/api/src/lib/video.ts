import { createHmac, randomUUID } from 'node:crypto';
import type { Storage } from '@aera/core/storage';
import { RENDITIONS, videoKeys, type Rendition } from '@aera/core/video';
import type { DbLike, media_assets } from '@aera/db';
import { z } from 'zod';
import type { Context } from '../context';
import type { Env } from '../env';
import { isStaff, type Auth } from '../plugins/sessions';
import { isCreatorFile } from './access';
import { notFound, Problem } from './problem';
import { safeEqual, secretKey } from './secrets';

/**
 * Wiedergabe vom eigenen Server. Ein Video-Dienst liesse sich hier und in apps/worker/src/video.ts einsetzen: Nach aussen
 * gibt es nur die Adresse einer HLS-Liste und ein Abspiel-Token, wie sie auch Mux oder Cloudflare liefern.
 */

/** Wer das Abspielen bezahlt: Nur `free` zählt gegen die Grenze des Tarifs. Der Creator selbst zählt gar nicht. */
const watch = z.enum(['free', 'paid', 'own']);
const tokenBody = z.object({ id: z.uuid(), media: z.uuid(), watch, from: z.number(), until: z.number() });
export type PlaybackToken = z.infer<typeof tokenBody>;

const sign = (env: Env, body: string) =>
  createHmac('sha256', secretKey(env, 'playback')).update(body).digest('base64url');

function createToken(env: Env, body: PlaybackToken) {
  const text = Buffer.from(JSON.stringify(body)).toString('base64url');
  return `${text}.${sign(env, text)}`;
}

/** Ein fremdes, verändertes oder abgelaufenes Token öffnet nichts. */
export function readToken(env: Env, token: string, mediaId: string) {
  const [text = '', signature = ''] = token.split('.');
  if (!safeEqual(signature, sign(env, text))) throw notFound();
  const body = tokenBody.parse(JSON.parse(Buffer.from(text, 'base64url').toString()));
  if (body.media !== mediaId || body.until < Date.now()) throw notFound();
  return body;
}

/** Frei schauen Besucher und Follower. Was zahlende Fans dieses Creators schauen, scheitert nie an der Grenze. */
async function watchKind(db: DbLike, auth: Auth | null, media: media_assets): Promise<z.infer<typeof watch>> {
  // Videos von Fans gehören keinem Creator und zählen darum gegen keine Grenze.
  if (!media.creator_id || isCreatorFile(auth, media) || isStaff(auth)) return 'own';
  if (!auth) return 'free';
  const now = new Date();
  const paid = await db.entitlements.count({
    where: {
      user_id: auth.userId,
      creator_id: media.creator_id,
      revoked_at: null,
      starts_at: { lte: now },
      OR: [{ ends_at: null }, { ends_at: { gt: now } }],
    },
  });
  return paid ? 'paid' : 'free';
}

/** Erster Tag des laufenden Monats und des nächsten (UTC). */
export function usageMonth(now = new Date()) {
  const first = (shift: number) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + shift, 1));
  return { month: first(0), next: first(1) };
}

/** Schema `VideoUsage` aus openapi.yaml. */
export async function videoUsage(db: DbLike, creator_id: string) {
  const { month, next } = usageMonth();
  const active = await db.creator_plans.findFirst({ where: { creator_id, ended_at: null } });
  const plan = active?.plan_code ?? 'standard';
  const [limits, used, [stored]] = await Promise.all([
    db.plans.findUniqueOrThrow({ where: { code: plan } }),
    db.video_usage_monthly.findUnique({ where: { creator_id_month: { creator_id, month } } }),
    // Was nur noch in gelöschten Beiträgen steckt, nimmt dem Creator keinen Platz mehr weg.
    db.$queryRaw<{ ms: bigint }[]>`
      select coalesce(sum(a.duration_ms), 0)::bigint as ms from media_assets a
      where a.creator_id = ${creator_id}::uuid and a.kind = 'video' and a.status in ('processing', 'ready')
        and a.deleted_at is null
        and (
          exists (select from message_attachments m where m.media_id = a.id)
          or exists (select from inbox_files f where f.media_id = a.id)
          or exists (select from broadcast_attachments b where b.media_id = a.id)
          or exists (select from highlight_runs h where h.media_id = a.id and h.deleted_at is null)
          or exists (select from post_media m join posts p on p.id = m.post_id where m.media_id = a.id and p.deleted_at is null)
          or exists (select from lessons l where l.media_id = a.id)
          or (a.created_at > now() - interval '1 day' and not exists (select from post_media m where m.media_id = a.id)))`,
  ]);
  const minutes = (seconds: bigint | undefined) => Math.floor(Number(seconds ?? 0) / 60);
  return {
    plan,
    stored_minutes: Math.ceil(Number(stored!.ms) / 60_000),
    storage_limit_minutes: limits.video_storage_minutes,
    free_minutes_this_month: minutes(used?.free_seconds),
    free_limit_minutes: limits.free_video_minutes_per_month,
    paid_minutes_this_month: minutes(used?.paid_seconds),
    resets_at: next,
  };
}

/** Link zur Wiedergabeliste. `requirePlayable` hat den Zugang schon geprüft. */
export async function playbackLink(db: DbLike, env: Env, auth: Auth | null, media: media_assets) {
  const kind = await watchKind(db, auth, media);
  if (kind === 'free') {
    const usage = await videoUsage(db, media.creator_id!);
    if (usage.free_minutes_this_month >= usage.free_limit_minutes)
      throw new Problem(403, 'plan_limit_reached', 'Kostenlose Videos pausieren bis zum Monatsende');
  }
  // Lange genug, um mit Pausen zu Ende zu schauen. Danach holt der Player von selbst einen neuen Link.
  const until = Date.now() + 30 * 60_000 + Number(media.duration_ms ?? 0) * 1.5;
  const token = createToken(env, { id: randomUUID(), media: media.id, watch: kind, from: Date.now(), until });
  return {
    url: `${env.WEB_ORIGIN}/v1/media/${media.id}/stream/master.m3u8?token=${token}`,
    playback_token: token,
    expires_at: new Date(until),
  };
}

export const PLAYLIST_TYPE = 'application/vnd.apple.mpegurl';

/**
 * Wiedergabeliste mit Adressen, die nur für diese Person und diese Dauer gelten. Die Abschnitte selbst holt der Browser
 * direkt aus dem Bucket, die API bewegt also keine Bilder.
 */
export async function playlist(
  storage: Storage,
  name: 'master' | Rendition,
  token: PlaybackToken,
  raw: string,
) {
  const keys = videoKeys(token.media);
  if (name === 'master') {
    const text = (await storage.get(keys.master)).toString();
    return RENDITIONS.reduce(
      (list, file) => list.replace(`\n${file}.m3u8`, `\n${file}.m3u8?token=${raw}`),
      text,
    );
  }
  const text = (await storage.get(keys.playlist(name))).toString();
  const expiresIn = Math.max(60, Math.ceil((token.until - Date.now()) / 1000));
  const url = await storage.downloadUrl({ key: keys.file(name), type: 'video/mp4', expiresIn });
  return text.replaceAll(`"${name}.mp4"`, () => `"${url}"`).replaceAll(`\n${name}.mp4`, () => `\n${url}`);
}

/** Zählt abgespielte Sekunden. Mehr, als seit der letzten Meldung in doppeltem Tempo möglich war, zählt nicht. */
export async function countPlayback(
  { db, redis, sendVideoLimitEmail }: Pick<Context, 'db' | 'redis' | 'sendVideoLimitEmail'>,
  creator_id: string,
  token: PlaybackToken,
  wanted: number,
) {
  if (token.watch === 'own') return;
  const now = Date.now();
  // PXAT erwartet ganze Millisekunden, auch bei bereits ausgestellten Links mit Bruchteilen.
  const before = await redis.set(`watch:${token.id}`, now, 'PXAT', Math.ceil(token.until), 'GET');
  const seconds = Math.min(wanted, Math.floor(((now - Number(before ?? token.from)) / 1000) * 2));
  if (seconds < 1) return;
  const column = token.watch === 'free' ? 'free_seconds' : 'paid_seconds';
  const { month } = usageMonth();
  const used = await db.video_usage_monthly.upsert({
    where: { creator_id_month: { creator_id, month } },
    create: { creator_id, month, [column]: seconds },
    update: { [column]: { increment: seconds }, updated_at: new Date() },
  });
  if (token.watch !== 'free' || used.limit_reached_at) return;
  const { free_limit_minutes } = await videoUsage(db, creator_id);
  const part = Number(used.free_seconds) / 60 / free_limit_minutes;
  const percent = part >= 1 ? 100 : part >= 0.8 ? 80 : null;
  if (!percent) return;
  // Auch wenn zwei Meldungen zugleich eintreffen, geht jeder Hinweis nur einmal hinaus.
  const mark = percent === 100 ? 'limit_reached_at' : 'warned_at';
  const first = await db.video_usage_monthly.updateMany({
    where: { creator_id, month, [mark]: null },
    data: { [mark]: new Date() },
  });
  if (first.count) await sendVideoLimitEmail({ id: creator_id, percent });
}
