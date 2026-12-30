import { DEMO_CREATORS } from '@aera/core/demo';
import { Prisma, type DbLike } from '@aera/db';
import { followedOrJoined, libraryCreators } from './library';

interface After {
  time: string;
  id: string;
}

/** Seiten, die unter «Entdecken» stehen: online und bei der Sichtung nicht abgelehnt. */
const listed = Prisma.sql`c.status = 'published' and c.review_status <> 'rejected'`;
const unknown = (userId: string) =>
  Prisma.sql`c.owner_user_id <> ${userId}::uuid and c.id not in (${libraryCreators(userId)})`;
const like = (text: string) => `%${text.replace(/[\\%_]/g, '\\$&')}%`;

/** Durchsucht auch die Suchtexte der öffentlichen Hauptseite, nie Entwürfe oder versteckte Abschnitte. */
export function discoverRows(
  db: DbLike,
  {
    query,
    types,
    unknownTo,
    after,
    limit,
  }: { query?: string; types?: string[]; unknownTo?: string; after?: After; limit: number },
) {
  const text = query && like(query);
  return db.$queryRaw<{ id: string; at: Date }[]>`
    select c.id, date_trunc('milliseconds', coalesce(c.published_at, c.created_at)) as at
    from creators c
    where ${listed}
      ${
        text
          ? Prisma.sql`and (
        c.name ilike ${text} or c.handle::text ilike ${text} or c.bio ilike ${text}
        or exists (
          select 1 from pages p where p.creator_id = c.id and p.kind = 'home' and p.slug = ''
            and (p.seo_title ilike ${text} or p.seo_description ilike ${text})
        )
      )`
          : Prisma.empty
      }
      ${types ? Prisma.sql`and c.creator_types && ${types}::text[]` : Prisma.empty}
      ${unknownTo ? Prisma.sql`and ${unknown(unknownTo)}` : Prisma.empty}
      ${
        after
          ? Prisma.sql`and (date_trunc('milliseconds', coalesce(c.published_at, c.created_at)), c.id) < (${after.time}::timestamptz, ${after.id}::uuid)`
          : Prisma.empty
      }
    order by at desc, c.id desc
    limit ${limit}`;
}

/** Für die Übersicht zählen nur neue, weiterhin aktive Follows. Die Zahlen bleiben intern. */
export async function feedCreators(db: DbLike, userId: string) {
  const [recent, trending] = await Promise.all([
    discoverRows(db, { unknownTo: userId, limit: 7 }),
    db.$queryRaw<{ id: string }[]>`
      select c.id from creators c join follows f on f.creator_id = c.id
      where ${listed} and ${unknown(userId)}
        and f.unfollowed_at is null and f.created_at >= now() - interval '30 days'
      group by c.id
      order by count(*) desc, max(f.created_at) desc, c.id desc
      limit 3`,
  ]);
  const popular = trending.map(({ id }) => id);
  const newest = recent
    .map(({ id }) => id)
    .filter((id) => !popular.includes(id))
    .slice(0, 4);
  return { newest, popular };
}

/** Tätigkeiten, zu denen es unter «Entdecken» mindestens eine Seite gibt. */
export const discoverTypes = async (db: DbLike) =>
  (
    await db.$queryRaw<{ type: string }[]>`
      select distinct unnest(c.creator_types) as type from creators c where ${listed} order by type`
  ).map((row) => row.type);

/** Eine öffentliche Empfehlung pro Creator. Die Reihenfolge der aktuellen Auswahl bleibt pro Konto und Tag stabil. */
export async function discoveryPostIds(db: DbLike, userId: string, limit: number) {
  const rows = await db.$queryRaw<{ id: string }[]>`
    select recent.id from (
      select c.id as creator_id, p.id, p.published_at
      from creators c join users u on u.id = c.owner_user_id and u.status = 'active' and u.deleted_at is null
      cross join lateral (
        select p.id, p.published_at from posts p
        where p.creator_id = c.id and p.status = 'published' and p.deleted_at is null and p.published_at <= now()
          and can_access(null::uuid, 'post', p.id)
        order by p.published_at desc, p.id desc limit 1
      ) p
      where ${listed} and c.owner_user_id <> ${userId}::uuid
        and not exists (${libraryCreators(userId)})
        and exists (select 1 from creator_features f where f.creator_id = c.id and f.feature = 'posts' and f.enabled)
        and not exists (select 1 from conversations v where v.creator_id = c.id and v.user_id = ${userId}::uuid
          and v.blocked_at is not null)
        and not exists (select 1 from community_bans b where b.creator_id = c.id and b.user_id = ${userId}::uuid
          and b.kind = 'ban' and b.lifted_at is null and (b.ends_at is null or b.ends_at > now()))
      order by p.published_at desc, p.id desc limit 48
    ) recent
    order by md5(recent.creator_id::text || ${userId}::text || current_date::text), recent.id
    limit ${Math.min(limit, 6)}`;
  return rows.map(({ id }) => id);
}

/**
 * Neue Beiträge der Creator, denen man folgt oder bei denen man Mitglied ist (F-10). Anders als in der Bibliothek steht
 * auch Gesperrtes darin, aber nur, was auf der Seite des Creators ebenfalls zu sehen ist.
 */
export function feedRows(db: DbLike, userId: string, { after, limit }: { after?: After; limit: number }) {
  return db.$queryRaw<{ id: string; at: Date }[]>`
    select post.id, post.at from (
      select p.id, p.creator_id, p.locked_visibility, date_trunc('milliseconds', p.published_at) as at
      from posts p join creators c on c.id = p.creator_id
      where c.status = 'published' and p.status = 'published' and p.deleted_at is null and p.published_at is not null
        and p.creator_id in (${followedOrJoined(userId)})
        and exists (select 1 from creator_features f where f.creator_id = c.id and f.feature = 'posts' and f.enabled)
        ${
          after
            ? Prisma.sql`and (date_trunc('milliseconds', p.published_at), p.id) < (${after.time}::timestamptz, ${after.id}::uuid)`
            : Prisma.empty
        }
      order by at desc, p.id desc
      offset 0
    ) post
    where can_access(${userId}::uuid, 'post', post.id) or (
      post.locked_visibility <> 'hidden' and (
        exists (select 1 from payout_accounts a where a.creator_id = post.creator_id and a.payouts_enabled)
        or post.creator_id = any(${Object.values(DEMO_CREATORS)}::uuid[])
        or exists (select 1 from post_access_rules r where r.post_id = post.id and r.kind in ('public', 'follower')
          and (r.available_from is null or r.available_from <= now()))))
    limit ${limit}`;
}
