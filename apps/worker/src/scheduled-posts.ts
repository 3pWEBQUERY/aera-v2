import type { Db } from '@aera/db';

/**
 * Veröffentlicht geplante Beiträge, deren Zeitpunkt da ist (I-4). Als Erscheinen zählt der geplante Zeitpunkt, auch
 * wenn der Worker später dran ist. Ein Beitrag wartet, bis seine Videos umgewandelt sind. Eine einzige Anweisung: Wer gleichzeitig umplant oder löscht, verliert nichts.
 */
export const publishDuePosts = (db: Db) =>
  db.$executeRaw`
    update posts set status = 'published', published_at = publish_at, publish_at = null
    where status = 'scheduled' and publish_at <= now() and deleted_at is null
      and not exists (
        select from post_media m join media_assets a on a.id = m.media_id
        where m.post_id = posts.id and a.kind = 'video' and a.status <> 'ready')`;
