import type { DbLike, posts, Prisma } from '@aera/db';
import { TAGS_MAX } from '@aera/core/page';
import { invalidField } from './problem';

export const collectionInclude = {
  collection_posts: {
    where: { posts: { deleted_at: null } },
    orderBy: [{ position: 'asc' }, { post_id: 'asc' }],
  },
} satisfies Prisma.collectionsInclude;
type CollectionRow = Prisma.collectionsGetPayload<{ include: typeof collectionInclude }>;

/** Schema `Collection`. Ein eigenes Titelbild gibt es noch nicht. */
export const collectionView = (row: CollectionRow, visible?: Set<string>) => ({
  id: row.id,
  kind: row.kind,
  title: row.title,
  slug: row.slug,
  description: row.description,
  cover: null,
  post_ids: row.collection_posts.map((p) => p.post_id).filter((id) => !visible || visible.has(id)),
});

/** Setzt die Schlagworte eines Beitrags. Gross- und Kleinschreibung zählt nicht; die erste Schreibweise bleibt. */
export async function setTags(db: DbLike, post: Pick<posts, 'id' | 'creator_id'>, names: string[]) {
  const { creator_id, id: post_id } = post;
  const wanted = new Map(names.toReversed().map((name) => [name.toLowerCase(), name]));
  if (wanted.size > TAGS_MAX) throw invalidField('tags', 'too_many', `Höchstens ${TAGS_MAX} Schlagworte`);
  const known = new Map(
    (await db.tags.findMany({ where: { creator_id } })).map((tag) => [tag.name.toLowerCase(), tag.id]),
  );
  await db.post_tags.deleteMany({ where: { post_id } });
  for (const [key, name] of wanted) {
    const tag_id = known.get(key) ?? (await db.tags.create({ data: { creator_id, name } })).id;
    await db.post_tags.create({ data: { creator_id, post_id, tag_id } });
  }
  // Ein Schlagwort ohne Beitrag stünde sonst für immer in den Vorschlägen.
  await db.tags.deleteMany({ where: { creator_id, post_tags: { none: {} } } });
}

/** Nimmt einen Beitrag in Sammlungen auf, jeweils ans Ende, und aus allen übrigen heraus. */
export async function setCollections(db: DbLike, post: Pick<posts, 'id' | 'creator_id'>, ids: string[]) {
  const { creator_id, id: post_id } = post;
  const wanted = [...new Set(ids)];
  if ((await db.collections.count({ where: { creator_id, id: { in: wanted } } })) !== wanted.length) {
    throw invalidField('collection_ids', 'not_found', 'Diese Sammlung gibt es nicht');
  }
  await db.collection_posts.deleteMany({ where: { post_id, collection_id: { notIn: wanted } } });
  const kept = await db.collection_posts.findMany({ where: { post_id } });
  for (const collection_id of wanted.filter((id) => !kept.some((k) => k.collection_id === id))) {
    const last = await db.collection_posts.aggregate({ where: { collection_id }, _max: { position: true } });
    await db.collection_posts.create({
      data: { creator_id, collection_id, post_id, position: (last._max.position ?? -1) + 1 },
    });
  }
}

/** Beiträge, deren Titel oder frei lesbarer Text jedes Wort enthält; ein Wortanfang genügt. */
export async function searchPosts(db: DbLike, creator_id: string, query: string) {
  const words = query.match(/[\p{L}\p{N}]+/gu)?.map((word) => `${word}:*`) ?? [];
  if (!words.length) return [];
  const rows = await db.$queryRaw<{ id: string }[]>`
    select id from posts where creator_id = ${creator_id}::uuid
      and search_vector @@ to_tsquery('simple', ${words.join(' & ')})`;
  return rows.map((row) => row.id);
}
