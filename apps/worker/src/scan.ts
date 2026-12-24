import { rowJob, type RowJob } from '@aera/core/queues';
import type { Storage } from '@aera/core/storage';
import { Prisma, type Db, type media_assets } from '@aera/db';
import { Readable } from 'node:stream';
import sharp from 'sharp';
import { copyMedia } from './media-copy';
import { ScannerUnavailable, type Finding, type Scanners } from './scanners';

export interface ScanDeps {
  db: Db;
  storage: Storage;
  scanners: Scanners;
  /** Benachrichtigt nach einem Treffer: bei Viren den Creator, sonst die Admins. */
  sendModeration(job: RowJob): Promise<unknown>;
  sendAlarm(job: RowJob): Promise<unknown>;
  report(err: unknown, mediaId: string): void;
}
type Kind = keyof Scanners;
type Outcome = 'free' | 'blocked';

/** Was Shield vergleichen kann. Bei Dateien zählt die Endung, denn die Art gibt nur der Browser an. */
const VISUAL_TYPES: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  webp: 'image/webp',
  mp4: 'video/mp4',
  mov: 'video/quicktime',
  webm: 'video/webm',
};
const VISUAL = `\\.(${Object.keys(VISUAL_TYPES).join('|')})$`;
const visualType = (name: string) => VISUAL_TYPES[/\.([^.]+)$/.exec(name.toLowerCase())?.[1] ?? ''];

/** Steht in der Massnahme und beim Virus auch in der E-Mail an den Creator. */
const REASONS: Record<Kind, string> = {
  virus: 'Die automatische Prüfung hat in dieser Datei ein Schadprogramm gefunden.',
  prohibited_content: 'Die automatische Prüfung hat einen verbotenen Inhalt erkannt.',
};

/** Das Bild für Shield. WebP geht als JPEG hinaus, so vergleicht es der Dienst sicher. */
async function readImage(storage: Storage, key: string) {
  const original = await storage.get(key);
  const format = await sharp(original)
    .metadata()
    .then((m) => m.format)
    .catch(() => null);
  if (!format) return null;
  if (format === 'jpeg' || format === 'png') return { body: original, type: `image/${format}` };
  return { body: await sharp(original).jpeg({ quality: 92 }).toBuffer(), type: 'image/jpeg' };
}

/** Private Nachrichten gehen nicht an einen fremden Dienst. */
const forShield = (media: media_assets) =>
  media.purpose !== 'message' &&
  (['image', 'video'].includes(media.kind) || Boolean(visualType(media.file_name)));

async function ask({ storage, scanners }: ScanDeps, media: media_assets, kind: Kind, key: string) {
  if (kind === 'virus') return scanners.virus!(await storage.getStream(key));
  if (media.kind === 'image') {
    const image = await readImage(storage, key);
    // Was kein Bild ist, lehnt die Aufbereitung ohnehin ab.
    return image && scanners.prohibited_content!(Readable.from([image.body]), image.type, image.body.length);
  }
  // Ein umgewandeltes Video ist nicht mehr so gross wie das hochgeladene.
  const size = await storage.size(key);
  if (size === null) return null;
  const type = media.kind === 'video' ? media.mime_type : visualType(media.file_name)!;
  return scanners.prohibited_content!(await storage.getStream(key), type, size);
}

/** Legt das Ergebnis ab. Ein Treffer sperrt die Datei in derselben Transaktion. */
async function save(deps: ScanDeps, media: media_assets, kind: Kind, { result, labels }: Finding) {
  const { db } = deps;
  const hit = await db.$transaction(async (tx) => {
    const { count } = await tx.content_scans.createMany({
      data: { media_id: media.id, kind, result, labels },
      skipDuplicates: true,
    });
    if (!count || result !== 'flagged') return null;
    const [now] = await tx.$queryRaw<{ status: string }[]>`
      select status from media_assets where id = ${media.id}::uuid for update`;
    // Von Hand schon gesperrt: Es bleibt bei jener Massnahme.
    if (!now || now.status === 'blocked') return { action: null };
    await tx.media_assets.update({ where: { id: media.id }, data: { status: 'blocked' } });
    const action = await tx.moderation_actions.create({
      data: {
        creator_id: media.creator_id,
        target_type: 'media',
        target_id: media.id,
        action: 'block_content',
        reason: REASONS[kind],
        previous_status: now.status,
      },
    });
    await tx.audit_log.create({
      data: {
        actor_kind: 'system',
        creator_id: media.creator_id,
        action: 'scan.hit',
        target_type: 'media',
        target_id: media.id,
        details: { moderation_action_id: action.id, scan: kind, labels, title: media.file_name },
      },
    });
    return { action: action.id };
  });
  if (!hit) return;
  // Die Sperre gilt schon. Fällt die Warteschlange aus, steht der Treffer trotzdem im Admin-Bereich.
  try {
    // Wer verbotenes Material hochlädt, erhält keinen Hinweis, dass es gemeldet wird.
    if (kind === 'prohibited_content') await deps.sendAlarm({ id: media.id });
    else if (hit.action) await deps.sendModeration({ id: hit.action });
  } catch (err) {
    deps.report(err, media.id);
  }
}

/**
 * Prüft eine Datei mit allen eingerichteten Diensten, die dazu noch nichts gesagt haben (A-2). Ist ein Dienst nicht
 * erreichbar, hält das niemanden auf: `scanMissing` holt die Prüfung nach.
 */
export async function scanMedia(deps: ScanDeps, media: media_assets, key: string): Promise<Outcome> {
  const known = await deps.db.content_scans.findMany({ where: { media_id: media.id } });
  for (const kind of ['virus', 'prohibited_content'] as const) {
    if (!deps.scanners[kind] || known.some((scan) => scan.kind === kind)) continue;
    if (kind === 'prohibited_content' && !forShield(media)) continue;
    try {
      const finding = await ask(deps, media, kind, key);
      if (finding) await save(deps, media, kind, finding);
    } catch (err) {
      if (!(err instanceof ScannerUnavailable)) throw err;
      deps.report(err, media.id);
    }
  }
  const { status } = await deps.db.media_assets.findUniqueOrThrow({ where: { id: media.id } });
  return status === 'blocked' ? 'blocked' : 'free';
}

/** Audio und Dateien sind erst nach der Prüfung zu haben. */
export async function processFile(deps: ScanDeps, data: unknown) {
  const { id } = rowJob.parse(data);
  const media = await deps.db.media_assets.findUnique({ where: { id } });
  if (media?.status === 'processing' && media.copied_from) return copyMedia(deps, media);
  if (media?.status !== 'processing' || !media.storage_key) return 'obsolete';
  if ((await scanMedia(deps, media, media.storage_key)) === 'blocked') return 'blocked';
  const { count } = await deps.db.media_assets.updateMany({
    where: { id, status: 'processing' },
    data: { status: 'ready' },
  });
  return count ? 'ready' : 'obsolete';
}

const BATCH = 100;

/** Holt nach, was ein Dienst noch nicht gesehen hat: nach einer Störung und bei allem von vor der Einrichtung. */
export async function scanMissing(deps: ScanDeps) {
  const { db, scanners } = deps;
  const missing = (kind: Kind) => Prisma.sql`not exists (
    select 1 from content_scans s where s.media_id = m.id and s.kind = ${kind})`;
  const open = [
    // Ein fertiges Video hat der Worker selbst geschrieben, darin steckt kein Virus mehr.
    ...(scanners.virus ? [Prisma.sql`(m.kind <> 'video' and ${missing('virus')})`] : []),
    ...(scanners.prohibited_content
      ? [
          Prisma.sql`(m.purpose <> 'message' and (m.kind in ('image', 'video') or m.file_name ~* ${VISUAL})
            and ${missing('prohibited_content')})`,
        ]
      : []),
  ];
  if (!open.length) return 0;
  const rows = await db.$queryRaw<{ id: string; key: string }[]>`
    select m.id, coalesce(m.storage_key, v.storage_key) as key
    from media_assets m left join media_variants v on v.media_id = m.id and v.kind = 'display'
    where m.status = 'ready' and m.deleted_at is null and m.purpose <> 'export'
      and coalesce(m.storage_key, v.storage_key) is not null and (${Prisma.join(open, ' or ')})
    order by m.created_at desc limit ${BATCH}`;
  let done = 0;
  // Ist ein Dienst weg, hat es keinen Sinn, ihn für jede Datei neu zu fragen.
  let down = false;
  const once: ScanDeps = {
    ...deps,
    report(err, id) {
      down ||= err instanceof ScannerUnavailable;
      deps.report(err, id);
    },
  };
  for (const { id, key } of rows) {
    if (down) break;
    try {
      await scanMedia(once, await db.media_assets.findUniqueOrThrow({ where: { id } }), key);
      done++;
    } catch (err) {
      // Eine einzelne Datei, die sich nicht lesen lässt, hält die übrigen nicht auf.
      deps.report(err, id);
    }
  }
  return done;
}
