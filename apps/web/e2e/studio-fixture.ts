import { Client } from 'pg';
import { DATABASE_URL } from '../playwright.config';

/** Die zuerst über die API angelegten Einträge rutschen genau auf Platz 101. */
export async function fillCatalog(handle: string) {
  const db = new Client({ connectionString: DATABASE_URL });
  await db.connect();
  try {
    await db.query(
      `insert into products (creator_id, kind, name, slug, status)
       select id, 'file', 'Datei ' || n, 'datei-' || n, 'published'
       from creators cross join generate_series(1, 100) n where handle = $1`,
      [handle],
    );
    await db.query(
      `with added as (
         insert into posts (creator_id, type, title, slug, status, published_at)
         select id, 'text', 'Artikel ' || n, 'artikel-' || n, 'published', now()
         from creators cross join generate_series(1, 100) n where handle = $1
         returning creator_id, id
       )
       insert into post_access_rules (creator_id, post_id, kind)
       select creator_id, id, 'public' from added`,
      [handle],
    );
  } finally {
    await db.end();
  }
}
