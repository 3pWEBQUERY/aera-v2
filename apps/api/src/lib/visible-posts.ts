import { Prisma, type DbLike } from '@aera/db';
import { z } from 'zod';
import { Problem } from './problem';
import { postInclude, type Viewer } from './posts';

/** Für Anfragen mit posts p. Echte Zugriffe entscheidet can_access, die Vorschau simuliert die gewählte Rolle. */
export function visiblePosts(creatorId: string, viewer: Viewer, all: boolean, owned: string[]) {
  // Bei Gästen kann nur eine freigeschaltete öffentliche Regel can_access erfüllen.
  const publicRule = Prisma.sql`exists (select 1 from post_access_rules r
    where r.post_id = p.id and r.kind = 'public' and (r.available_from is null or r.available_from <= now()))`;
  const open =
    viewer.kind === 'user'
      ? Prisma.sql`${viewer.userId ? Prisma.empty : Prisma.sql`${publicRule} and`} can_access(${viewer.userId}::uuid, 'post', p.id)`
      : Prisma.sql`exists (select 1 from post_access_rules r
        where r.post_id = p.id and (r.available_from is null or r.available_from <= now())
          and (r.kind = 'public'
            ${viewer.kind !== 'visitor' ? Prisma.sql`or r.kind = 'follower'` : Prisma.empty}
            ${viewer.kind === 'tier' ? Prisma.sql`or (r.kind = 'tier' and r.tier_id = ${viewer.tierId}::uuid)` : Prisma.empty}))`;
  const available = all
    ? Prisma.empty
    : Prisma.sql`
    and (p.id = any(${owned}::uuid[]) or exists (select 1 from post_access_rules r
      where r.post_id = p.id and r.kind in ('public', 'follower') and (r.available_from is null or r.available_from <= now())))`;
  return Prisma.sql`p.creator_id = ${creatorId}::uuid and p.status = 'published' and p.deleted_at is null
    ${available} and (p.locked_visibility <> 'hidden' or ${open})`;
}

interface Query {
  collection?: string;
  tag?: string;
  sort: string;
  cursor?: string;
  limit: number;
}
interface PostKey {
  id: string;
  stamp: string | null;
  position: number | null;
  score: number;
}

const position = z
  .string()
  .regex(/^\d{1,10}$/)
  .transform(Number)
  .pipe(z.int().nonnegative().max(2147483647));
// PostgreSQL ordnet NULL wie einen unendlichen Zeitpunkt ein. Altbestände können ohne Datum vorliegen.
const time = z.union([z.iso.datetime(), z.literal('infinity')]);
const key = z.tuple([time, z.uuid()]);
const popularity = z.tuple([position, time, z.uuid()]);
const collectionKey = z.tuple([position, z.uuid()]);
const invalid = () => new Problem(400, 'bad_request', 'Cursor ist ungültig');

/** Eine alte Adresse bleibt lesbar. Wechselt die Sortierung, beginnt die neue Liste wieder vorn. */
function pageOrder({ cursor, sort, collection }: Query) {
  const text = cursor && Buffer.from(cursor, 'base64url').toString();
  let first = !cursor;
  let offset = 0;
  let after = Prisma.empty;
  if (collection) {
    if (text?.startsWith('c:')) {
      const parsed = collectionKey.safeParse(text.slice(2).split('|'));
      if (!parsed.success) throw invalid();
      const [place, id] = parsed.data;
      after = Prisma.sql`where (position, id) > (${place}, ${id}::uuid)`;
    } else if (cursor) {
      const old = position.safeParse(text);
      if (!old.success) throw invalid();
      offset = old.data;
    }
    return {
      first,
      offset,
      after,
      by: Prisma.sql`position, id`,
      cursorOf: (row: PostKey) => `c:${row.position}|${row.id}`,
    };
  }
  const popular = sort === 'popular';
  const oldest = sort === 'oldest';
  const prefix = popular ? 'p:' : oldest ? 'o:' : 'n:';
  if (cursor && !text) throw invalid();
  if (text?.startsWith('p:')) {
    const value = text.slice(2);
    const old = position.safeParse(value);
    const parsed = popularity.safeParse(value.split('|'));
    if (!old.success && !parsed.success) throw invalid();
    if (!popular) first = true;
    else if (old.success) offset = old.data;
    else if (parsed.success) {
      const [score, at, id] = parsed.data;
      after = Prisma.sql`where (score, coalesce(at, 'infinity'), id) < (${score}, ${at}::timestamptz, ${id}::uuid)`;
    }
  } else if (text) {
    const tagged = text.startsWith('n:') || text.startsWith('o:');
    const parsed = key.safeParse((tagged ? text.slice(2) : text).split('|'));
    if (!parsed.success) throw invalid();
    const [at, id] = parsed.data;
    if (popular || (tagged && !text.startsWith(prefix))) first = true;
    else
      after = oldest
        ? Prisma.sql`where (coalesce(at, 'infinity'), id) > (${at}::timestamptz, ${id}::uuid)`
        : Prisma.sql`where (coalesce(at, 'infinity'), id) < (${at}::timestamptz, ${id}::uuid)`;
  }
  const by = popular
    ? Prisma.sql`score desc, at desc, id desc`
    : oldest
      ? Prisma.sql`at, id`
      : Prisma.sql`at desc, id desc`;
  const cursorOf = (row: PostKey) =>
    `${prefix}${popular ? row.score + '|' : ''}${row.stamp ?? 'infinity'}|${row.id}`;
  return { first, offset, after, by, cursorOf };
}

/** Die Datenbank begrenzt nur sichtbare Treffer. Erst für die fertige Seite laden wir Blöcke und Medien. */
export async function visiblePostPage(db: DbLike, visible: Prisma.Sql, query: Query, matches?: string[]) {
  const { collection, tag, limit, sort } = query;
  const { first, offset, after, by, cursorOf } = pageOrder(query);
  const separatePin = !collection && !matches && !tag;
  // Sortieren über den Index auf published_at, im Cursor alle sechs Nachkommastellen übernehmen.
  const keys = await db.$queryRaw<PostKey[]>`
    select id, to_char(at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as stamp, position, score from (
      select p.id, p.published_at as at,
        ${collection ? Prisma.sql`cp.position` : Prisma.sql`null::int`} as position,
        ${
          sort === 'popular' && !collection
            ? Prisma.sql`(select count(*)::int from reactions r where r.post_id = p.id)`
            : Prisma.sql`0`
        } as score
      from posts p
      ${collection ? Prisma.sql`join collection_posts cp on cp.post_id = p.id and cp.collection_id = ${collection}::uuid` : Prisma.empty}
      where ${visible}
        ${separatePin ? Prisma.sql`and p.pinned_at is null` : Prisma.empty}
        ${matches ? Prisma.sql`and p.id = any(${matches}::uuid[])` : Prisma.empty}
        ${
          tag
            ? Prisma.sql`and exists (select 1 from post_tags pt join tags t on pt.tag_id = t.id
          where pt.post_id = p.id and lower(t.name) = lower(${tag}))`
            : Prisma.empty
        }
    ) visible ${after} order by ${by} limit ${limit + 1} offset ${offset}`;
  const last = keys.length > limit ? keys[limit - 1] : undefined;
  const selected = keys.slice(0, limit);
  const pins =
    separatePin && first
      ? await db.$queryRaw<
          { id: string }[]
        >`select p.id from posts p where ${visible} and p.pinned_at is not null order by p.pinned_at desc, p.id desc`
      : [];
  const ids = [...pins, ...selected].map(({ id }) => id);
  const rows = await db.posts.findMany({
    where: { id: { in: ids }, status: 'published', deleted_at: null },
    include: postInclude,
  });
  const byId = new Map(rows.map((p) => [p.id, p]));
  return {
    rows: ids.flatMap((id) => byId.get(id) ?? []),
    next_cursor: last ? Buffer.from(cursorOf(last)).toString('base64url') : null,
  };
}
