import { Prisma, type DbLike } from '@aera/db';

/** Gültige Zugriffsrechte einer Person, für den Baustein `where` auf entitlements e. */
export const validEntitlement = Prisma.sql`
  e.revoked_at is null and e.starts_at <= now() and (e.ends_at is null or e.ends_at > now())`;

/** Im Feed zählen Follows und aktive Mitgliedschaften. Käufe bleiben auch nach dem Entfolgen in der Bibliothek. */
const creatorsFor = (userId: string, scope: 'feed' | 'library') => Prisma.sql`
  select c.id from creators c
  where c.owner_user_id <> ${userId}::uuid and (
    exists (select 1 from follows f where c.status <> 'deleted' and f.creator_id = c.id and f.user_id = ${userId}::uuid and f.unfollowed_at is null)
    or exists (select 1 from entitlements e where e.creator_id = c.id and e.user_id = ${userId}::uuid and ${validEntitlement}
      ${scope === 'feed' ? Prisma.sql`and e.resource_type = 'tier'` : Prisma.empty}))`;

export const libraryCreators = (userId: string) => creatorsFor(userId, 'library');
export const followedOrJoined = (userId: string) => creatorsFor(userId, 'feed');

export interface LibraryRow {
  kind: 'post' | 'product' | 'course';
  id: string;
  /** Erschienen oder, bei Gekauftem, der Tag des Kaufs. */
  added_at: Date;
  source: 'follow' | 'subscription' | 'order' | 'manual';
  ends_at: Date | null;
  progress_ms: number | null;
  duration_ms: number | null;
  last_opened_at: Date | null;
  /** Nur bei Kursen: Lektionen und wie viele davon abgeschlossen sind (K-2). */
  lessons: number | null;
  lessons_done: number | null;
}
export interface LibraryQuery {
  creator_id?: string;
  kind?: 'post' | 'product' | 'course';
  query?: string;
  in_progress?: boolean;
  after?: { time: string; id: string };
  limit: number;
}

/**
 * Alles, was die Person öffnen darf (F-4), Neues zuerst. Ob sie es darf, entscheidet allein can_access. Die Prüfung
 * läuft erst nach dem Ordnen, damit sie nur so viele Zeilen ansieht, wie die Seite braucht. Zeiten zählen auf die
 * Millisekunde genau, weil auch der Cursor nicht mehr kennt.
 */
export function libraryRows(
  db: DbLike,
  userId: string,
  { creator_id, kind, query, in_progress, after, limit }: LibraryQuery,
) {
  const like = query && `%${query.replace(/[\\%_]/g, '\\$&')}%`;
  const direct = (type: 'post' | 'product' | 'course', id: Prisma.Sql) => Prisma.sql`
    left join lateral (
      select e.source_type, e.starts_at, e.ends_at from entitlements e
      where e.user_id = ${userId}::uuid and e.resource_type = ${type} and e.resource_id = ${id} and ${validEntitlement}
      order by e.starts_at desc limit 1
    ) own on true`;
  const posts = Prisma.sql`
    select 'post' as kind, p.id, p.creator_id, p.title, date_trunc('milliseconds', coalesce(own.starts_at, p.published_at)) as added_at,
      coalesce(own.source_type, case when pass.ends_at is not null then 'order' end) as source_type,
      coalesce(own.ends_at, case when own.source_type is null then pass.ends_at end) as ends_at
    from posts p ${direct('post', Prisma.sql`p.id`)}
    left join lateral (
      -- Nur was sonst zu wäre, verschwindet mit dem Zeitpass wieder (E-8).
      select max(e.ends_at) as ends_at from entitlements e
      where e.user_id = ${userId}::uuid and e.creator_id = p.creator_id and e.resource_type = 'pass' and ${validEntitlement}
        and not exists (
          select 1 from post_access_rules r where r.post_id = p.id and (r.available_from is null or r.available_from <= now())
            and (r.kind in ('public', 'follower') or exists (
              select 1 from entitlements e where e.user_id = ${userId}::uuid and e.resource_type = 'tier'
                and e.resource_id = r.tier_id and ${validEntitlement})))
    ) pass on true
    where p.deleted_at is null and p.published_at is not null
      and (p.status = 'published' or p.status = 'archived' and own.source_type is not null)`;
  const products = Prisma.sql`
    select 'product' as kind, p.id, p.creator_id, p.name as title, date_trunc('milliseconds', own.starts_at) as added_at,
      own.source_type, own.ends_at
    from products p ${direct('product', Prisma.sql`p.id`)}
    where own.source_type is not null`;
  const courses = Prisma.sql`
    select 'course' as kind, k.id, k.creator_id, k.name as title,
      date_trunc('milliseconds', coalesce(own.starts_at, course_started(${userId}::uuid, k.id), k.published_at)) as added_at,
      coalesce(own.source_type, 'subscription') as source_type, own.ends_at
    from courses k ${direct('course', Prisma.sql`k.id`)}
    where own.source_type is not null or k.status = 'published' and exists (
      select 1 from course_tiers t join entitlements e on e.resource_type = 'tier' and e.resource_id = t.tier_id
      where t.course_id = k.id and e.user_id = ${userId}::uuid and ${validEntitlement})`;
  const parts = { post: posts, product: products, course: courses };
  const all = kind ? parts[kind] : Prisma.sql`${posts} union all ${products} union all ${courses}`;
  const opened = Prisma.sql`coalesce(heard.updated_at, taken.opened_at)`;
  return db.$queryRaw<LibraryRow[]>`
    select item.kind, item.id, item.added_at, item.ends_at, item.progress_ms, item.duration_ms, item.last_opened_at,
      item.lessons, item.lessons_done,
      case when item.source_type in ('subscription', 'order') then item.source_type
        when item.source_type is not null then 'manual'
        when item.kind = 'post' and exists (
          select 1 from post_access_rules r join entitlements e on e.resource_type = 'tier' and e.resource_id = r.tier_id
          where r.post_id = item.id and e.user_id = ${userId}::uuid and ${validEntitlement}) then 'subscription'
        else 'follow' end as source
    from (
      select x.*, heard.position_ms::float8 as progress_ms, heard.duration_ms::float8 as duration_ms,
        coalesce(heard.updated_at, taken.opened_at) as last_opened_at, taken.lessons, taken.lessons_done
      from (${all}) x
      left join lateral (
        select g.position_ms, m.duration_ms, date_trunc('milliseconds', g.updated_at) as updated_at
        from post_media pm join content_progress g on g.media_id = pm.media_id join media_assets m on m.id = pm.media_id
        where x.kind = 'post' and pm.post_id = x.id and g.user_id = ${userId}::uuid
          and g.completed_at is null and g.position_ms > 0
        order by g.updated_at desc limit 1
      ) heard on true
      left join lateral (
        select count(*)::int as lessons, count(p.completed_at)::int as lessons_done,
          case when count(*) > count(p.completed_at) then date_trunc('milliseconds', max(p.opened_at)) end as opened_at
        from lessons l left join lesson_progress p on p.lesson_id = l.id and p.user_id = ${userId}::uuid
        where x.kind = 'course' and l.course_id = x.id having count(*) > 0
      ) taken on true
      where x.creator_id in (${libraryCreators(userId)})
        ${creator_id ? Prisma.sql`and x.creator_id = ${creator_id}::uuid` : Prisma.empty}
        ${like ? Prisma.sql`and x.title ilike ${like}` : Prisma.empty}
        ${in_progress ? Prisma.sql`and ${opened} is not null` : Prisma.empty}
        ${
          after
            ? Prisma.sql`and (${in_progress ? opened : Prisma.sql`x.added_at`}, x.id) < (${after.time}::timestamptz, ${after.id}::uuid)`
            : Prisma.empty
        }
      order by ${in_progress ? opened : Prisma.sql`x.added_at`} desc, x.id desc
      offset 0
    ) item
    where can_access(${userId}::uuid, item.kind, item.id)
    limit ${limit}`;
}
