import { REQUEST_DAYS } from '@aera/core/link-page';
import type { Storage } from '@aera/core/storage';
import { COPY_HOURS } from '@aera/core/watermark';
import { allVideoKeys } from '@aera/core/video';
import { Prisma, type Db } from '@aera/db';
import { ACTIVITY_DAYS } from '@aera/db/members';

const DAY = 24 * 3600 * 1000;

/** Entfernt abgelaufene Anmelde-Links nach einem Tag und beendete Sitzungen nach 30 Tagen. */
export async function cleanUpLogins(db: Db, now = new Date()) {
  const ago = (days: number) => new Date(now.getTime() - days * DAY);
  const [links, sessions] = await Promise.all([
    db.login_tokens.deleteMany({ where: { expires_at: { lt: ago(1) } } }),
    db.sessions.deleteMany({
      where: { OR: [{ expires_at: { lt: ago(30) } }, { revoked_at: { lt: ago(30) } }] },
    }),
  ]);
  return { links: links.count, sessions: sessions.count };
}

/** Löscht Anfragen aus Kontaktformularen und vergangene Termine nach einem Jahr. */
export async function cleanUpRequests(db: Db, now = new Date()) {
  const old = { lt: new Date(now.getTime() - REQUEST_DAYS * DAY) };
  const [requests, bookings] = await Promise.all([
    db.link_requests.deleteMany({ where: { created_at: old } }),
    db.link_bookings.deleteMany({ where: { ends_at: old } }),
  ]);
  return { requests: requests.count, bookings: bookings.count };
}

/** Vergisst, an welchen Tagen Mitglieder da waren, sobald der Vergleich sie nicht mehr braucht (B-7). */
export async function cleanUpActivity(db: Db, now = new Date()) {
  const { count } = await db.member_activity.deleteMany({
    where: { day: { lt: new Date(now.getTime() - ACTIVITY_DAYS * DAY) } },
  });
  return { days: count };
}

/** Meldungen von Twitch und Kick nach 14 Tagen, die Alerts dazu nach 30 Tagen. Beide nennen Leute aus fremden Chats. */
export async function cleanUpNotices(db: Db, now = new Date()) {
  const ago = (days: number) => ({ lt: new Date(now.getTime() - days * DAY) });
  const [notices, alerts] = await Promise.all([
    db.integration_events.deleteMany({ where: { created_at: ago(14) } }),
    db.alert_events.deleteMany({ where: { platform: { not: null }, created_at: ago(30) } }),
  ]);
  return { notices: notices.count, alerts: alerts.count };
}

/**
 * Leert Wartelisten: eine Woche nach der E-Mail zum Start, eine Woche ohne Bestätigung der Adresse, und drei Monate
 * nach dem Start, falls das Angebot nie zu kaufen war.
 */
export async function cleanUpWaitlists(db: Db, now = new Date()) {
  const ago = (days: number) => ({ lt: new Date(now.getTime() - days * DAY) });
  const { count } = await db.waitlist_entries.deleteMany({
    where: {
      OR: [
        { notified_at: ago(7) },
        { confirmed_at: null, created_at: ago(7) },
        { campaign_pages: { starts_at: ago(90) } },
      ],
    },
  });
  return { waitlist: count };
}

/** Entfernt angemeldete, aber nie abgeschlossene Uploads und unlesbare Dateien nach einem Tag, je Lauf höchstens 1000. */
export async function cleanUpUploads(db: Db, storage: Storage, now = new Date()) {
  const rows = await db.media_assets.findMany({
    where: {
      status: { in: ['awaiting_upload', 'failed'] },
      storage_key: { not: null },
      lessons: { none: {} },
      // Ein gescheitertes Video kann schon in einem Entwurf oder einer wartenden Nachricht stehen.
      post_media: { none: {} },
      message_attachments: { none: {} },
      forum_thread_media: { none: {} },
      forum_comment_media: { none: {} },
      comment_media: { none: {} },
      broadcast_attachments: { none: {} },
      highlight_runs: { none: {} },
      created_at: { lt: new Date(now.getTime() - DAY) },
    },
    select: { id: true, storage_key: true },
    take: 1000,
  });
  await storage.remove(rows.map((r) => r.storage_key!));
  await db.media_assets.deleteMany({ where: { id: { in: rows.map((r) => r.id) } } });
  return { uploads: rows.length };
}

/**
 * Entfernt Beiträge, die sich nach 30 Tagen nicht mehr zurückholen lassen. Verkaufte bleiben, weil Bestellungen auf sie
 * zeigen, gemeldete bis zum Entscheid. Ihre Dateien räumen cleanUpFiles und cleanUpVideos danach auf. Je Lauf höchstens
 * 200.
 */
export async function purgePosts(db: Db, now = new Date()) {
  const posts = await db.$queryRaw<{ id: string }[]>`
    select p.id from posts p where p.deleted_at < ${new Date(now.getTime() - 31 * DAY)}
      and not exists (select from order_items i where i.post_id = p.id)
      and not exists (select from reports r where r.target_type = 'post' and r.target_id = p.id
        and r.status in ('open', 'in_review'))
    order by p.deleted_at limit 200`;
  const ids = posts.map((post) => post.id);
  if (!ids.length) return { posts: 0 };
  await db.$transaction([
    db.entitlements.deleteMany({ where: { resource_type: 'post', resource_id: { in: ids } } }),
    db.email_messages.updateMany({ where: { post_id: { in: ids } }, data: { post_id: null } }),
    db.prices.deleteMany({ where: { post_id: { in: ids } } }),
    db.waitlist_entries.deleteMany({ where: { campaign_pages: { post_id: { in: ids } } } }),
    db.campaign_pages.deleteMany({ where: { post_id: { in: ids } } }),
    // Nie verkauft, also gab die Vereinbarung auch niemandem etwas.
    db.splits.deleteMany({ where: { post_id: { in: ids } } }),
    db.posts.deleteMany({ where: { id: { in: ids } } }),
  ]);
  return { posts: ids.length };
}

/**
 * Entfernt Themen und Antworten aus Foren, 30 Tage nachdem sie gelöscht wurden, und ganze Foren ebenso. Eine Antwort
 * bleibt als Platzhalter, solange andere auf sie antworten, dann ohne ihren Text. Gemeldetes wartet auf den Entscheid.
 */
export async function purgeForums(db: Db, now = new Date()) {
  const old = new Date(now.getTime() - 30 * DAY);
  const reported = Prisma.sql`select r.target_id from reports r
    where r.target_type in ('forum_thread', 'forum_comment') and r.status in ('open', 'in_review')`;
  const threadReported = Prisma.sql`(t.id in (${reported})
    or exists (select from forum_comments c where c.thread_id = t.id and c.id in (${reported})))`;
  const [, , forums, threads, comments] = await db.$transaction([
    db.$executeRaw`update forum_comments c set blocks = '[]', search_text = ''
      where c.deleted_at < ${old} and c.blocks <> '[]' and c.id not in (${reported})`,
    db.$executeRaw`delete from forum_comment_media m using forum_comments c
      where c.id = m.comment_id and c.deleted_at < ${old} and c.id not in (${reported})`,
    db.$executeRaw`delete from forums f where f.deleted_at < ${old}
      and not exists (select from forum_threads t where t.forum_id = f.id and ${threadReported})`,
    db.$executeRaw`delete from forum_threads t where t.deleted_at < ${old} and not ${threadReported}`,
    db.$executeRaw`delete from forum_comments c where c.deleted_at < ${old} and c.id not in (${reported})
      and not exists (select from forum_comments d where d.parent_id = c.id)`,
  ]);
  return { forums, threads, comments };
}

/**
 * Leert Kommentare unter Beiträgen 30 Tage nachdem sie gelöscht wurden. Die Zeile bleibt, weil Antworten auf sie zeigen;
 * Bilder und Videos räumen cleanUpFiles und cleanUpVideos danach auf. Gemeldetes wartet auf den Entscheid.
 */
export async function purgeComments(db: Db, now = new Date()) {
  const old = new Date(now.getTime() - 30 * DAY);
  const gone = Prisma.sql`c.deleted_at < ${old} and not exists (select from reports r
    where r.target_type = 'comment' and r.target_id = c.id and r.status in ('open', 'in_review'))`;
  const [, count] = await db.$transaction([
    db.$executeRaw`delete from comment_media m using comments c where c.id = m.comment_id and ${gone}`,
    db.$executeRaw`update comments c set body = '' where c.body <> '' and ${gone}`,
  ]);
  return { comments: count };
}

/** Beendet abgelaufene Sperren in Communitys. Danach zählen die Stimmen dieser Personen wieder. */
export async function endBans(db: Db, now = new Date()) {
  const rows = await db.$queryRaw<{ user_id: string }[]>`
    update community_bans set lifted_at = ends_at where lifted_at is null and ends_at <= ${now} returning user_id`;
  for (const id of new Set(rows.map((row) => row.user_id)))
    await db.$executeRaw`select forum_recount_votes(${id}::uuid)`;
  return { bans: rows.length };
}

/**
 * Löscht Bilder, Audio und Dateien, die seit einer Woche oder länger in keinem Beitrag und keinem Thema stehen, je Lauf höchstens 500.
 * Gesperrte bleiben als Beleg.
 */
export async function cleanUpFiles(db: Db, storage: Storage, now = new Date()) {
  const rows = await db.media_assets.findMany({
    where: {
      kind: { not: 'video' },
      purpose: { in: ['content', 'community'] },
      status: { in: ['ready', 'failed'] },
      storage_key: { not: null },
      created_at: { lt: new Date(now.getTime() - 7 * DAY) },
      post_media: { none: {} },
      post_media_post_media_creator_id_cover_media_idTomedia_assets: { none: {} },
      collections: { none: {} },
      products: { none: {} },
      product_files: { none: {} },
      lessons: { none: {} },
      message_attachments: { none: {} },
      forum_thread_media: { none: {} },
      forum_comment_media: { none: {} },
      comment_media: { none: {} },
      // Zuerst räumt expireCopies die gezeichneten Kopien weg.
      download_marks: { none: { storage_key: { not: null } } },
      broadcast_attachments: { none: {} },
    },
    include: { media_variants: true, media_captions: true },
    take: 500,
  });
  const keys = rows.flatMap((file) => [
    file.storage_key!,
    ...[...file.media_variants, ...file.media_captions].map((part) => part.storage_key),
  ]);
  for (let i = 0; i < keys.length; i += 1000) await storage.remove(keys.slice(i, i + 1000));
  await db.media_assets.deleteMany({ where: { id: { in: rows.map((file) => file.id) } } });
  return { files: rows.length };
}

/** Löscht Profilbilder einen Tag nach dem Hochladen, wenn sie niemand mehr trägt und sie in keinem Paket stecken. Gesperrte bleiben als Beleg. */
export async function cleanUpAvatars(db: Db, storage: Storage, now = new Date()) {
  const rows = await db.media_assets.findMany({
    where: {
      purpose: { in: ['avatar', 'avatar_pack'] },
      status: 'ready',
      created_at: { lt: new Date(now.getTime() - DAY) },
      users_users_avatar_media_idTomedia_assets: { none: {} },
      avatar_pack_images: { none: {} },
    },
    include: { media_variants: true },
    take: 300,
  });
  await storage.remove(rows.flatMap((row) => row.media_variants.map((file) => file.storage_key)));
  await db.media_assets.deleteMany({ where: { id: { in: rows.map((row) => row.id) } } });
  return { avatars: rows.length };
}

/**
 * Videos brauchen am meisten Platz. Darum gehen jene, die in keinem Beitrag mehr stehen, nach einer Woche weg, und jene
 * gelöschter Beiträge, sobald sich diese nicht mehr zurückholen lassen. Je Lauf höchstens 100.
 */
export async function cleanUpVideos(db: Db, storage: Storage, now = new Date()) {
  const ago = (days: number) => new Date(now.getTime() - days * DAY);
  const rows = await db.$queryRaw<{ id: string; storage_key: string }[]>`
    select a.id, a.storage_key from media_assets a
    where a.kind = 'video' and a.storage_key is not null and a.status in ('ready', 'failed') and a.created_at < ${ago(7)}
      and not exists (select from message_attachments m where m.media_id = a.id)
      and not exists (select from lessons l where l.media_id = a.id)
      and not exists (select from forum_thread_media m where m.media_id = a.id)
      and not exists (select from comment_media m where m.media_id = a.id)
      and not exists (select from broadcast_attachments b where b.media_id = a.id)
      and not exists (select from highlight_runs h where h.media_id = a.id and h.deleted_at is null)
      and not exists (
        select from post_media m join posts p on p.id = m.post_id
        where m.media_id = a.id and (p.deleted_at is null or p.deleted_at > ${ago(31)}))
    limit 100`;
  for (const { id, storage_key } of rows) {
    const images = await db.media_variants.findMany({ where: { media_id: id } });
    const captions = await db.media_captions.findMany({ where: { media_id: id } });
    const more = [...images, ...captions].map((file) => file.storage_key);
    await storage.remove([storage_key, ...allVideoKeys(id), ...more]);
    await db.$transaction([
      db.media_variants.deleteMany({ where: { media_id: id } }),
      db.media_captions.deleteMany({ where: { media_id: id } }),
      db.media_assets.update({ where: { id }, data: { storage_key: null, deleted_at: now } }),
    ]);
  }
  return { videos: rows.length };
}

/** Entfernt Kopien mit Wasserzeichen nach einem Tag, je Lauf höchstens 1000. Der Code bleibt, damit er sich zuordnen lässt. */
export async function expireCopies(db: Db, storage: Storage, now = new Date()) {
  const rows = await db.download_marks.findMany({
    where: {
      storage_key: { not: null },
      prepared_at: { lt: new Date(now.getTime() - COPY_HOURS * 3_600_000) },
    },
    select: { id: true, storage_key: true },
    take: 1000,
  });
  await storage.remove(rows.map((r) => r.storage_key!));
  await db.download_marks.updateMany({
    where: { id: { in: rows.map((r) => r.id) } },
    data: { storage_key: null },
  });
  return { copies: rows.length };
}

/** Entfernt abgelaufene Exporte aus dem Bucket, je Lauf höchstens 1000. */
export async function expireExports(db: Db, storage: Storage, now = new Date()) {
  const rows = await db.export_jobs.findMany({
    where: { status: 'ready', expires_at: { lte: now } },
    select: { id: true, storage_key: true },
    take: 1000,
  });
  await storage.remove(rows.flatMap((r) => r.storage_key ?? []));
  await db.export_jobs.updateMany({
    where: { id: { in: rows.map((r) => r.id) } },
    data: { status: 'expired', storage_key: null },
  });
  return { exports: rows.length };
}
