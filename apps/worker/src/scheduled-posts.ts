import type { Db } from '@aera/db';

/**
 * Veröffentlicht geplante Beiträge, deren Zeitpunkt da ist (I-4). Als Erscheinen zählt der geplante Zeitpunkt, auch
 * wenn der Worker später dran ist. Eine einzige Anweisung: Wer gleichzeitig umplant oder löscht, verliert nichts.
 */
export const publishDuePosts = (db: Db) =>
  db.$executeRaw`
    update posts set status = 'published', published_at = publish_at, publish_at = null
    where status = 'scheduled' and publish_at <= now() and deleted_at is null`;
