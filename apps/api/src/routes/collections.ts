import { COLLECTION_POSTS_MAX, COLLECTION_TEXT_MAX, COLLECTION_TITLE_MAX, toSlug } from '@aera/core/page';
import type { DbLike } from '@aera/db';
import { z } from 'zod';
import { collectionInclude, collectionView } from '../lib/collections';
import { editing } from '../lib/creators';
import { containsText, page, pageArgs, pageQuery, searchPageQuery } from '../lib/pagination';
import { invalidField, notFound } from '../lib/problem';
import { uniqueSlug } from '../lib/slug';
import { requireCreator } from '../plugins/sessions';
import type { App } from '../plugins/validation';

/** Ein eigenes Titelbild folgt. */
const body = z.strictObject({
  kind: z.enum(['collection', 'series']),
  title: z.string().trim().min(1).max(COLLECTION_TITLE_MAX),
  description: z
    .string()
    .trim()
    .max(COLLECTION_TEXT_MAX)
    .nullable()
    .optional()
    .transform((v) => v || null),
  post_ids: z.array(z.uuid()).max(COLLECTION_POSTS_MAX).optional(),
});
const params = z.object({ collectionId: z.uuid() });

/** Setzt Beiträge und Reihenfolge. */
async function setPosts(db: DbLike, creator_id: string, collection_id: string, ids: string[]) {
  const found = await db.posts.count({ where: { creator_id, id: { in: ids }, deleted_at: null } });
  if (found !== ids.length)
    throw invalidField('post_ids', 'not_found', 'Einen dieser Beiträge gibt es nicht');
  await db.collection_posts.deleteMany({ where: { collection_id } });
  await db.collection_posts.createMany({
    data: ids.map((post_id, position) => ({ creator_id, collection_id, post_id, position })),
  });
}

/** Sammlungen und Serien sowie die eigenen Schlagworte (I-5). */
export async function collectionRoutes(app: App) {
  const { db } = app.ctx;
  const read = async (tx: DbLike, id: string) =>
    collectionView(await tx.collections.findUniqueOrThrow({ where: { id }, include: collectionInclude }));
  const slugFor = (tx: DbLike, creator_id: string, title: string, id?: string) =>
    uniqueSlug(toSlug(title) || 'sammlung', (startsWith) =>
      tx.collections.findMany({
        where: { creator_id, slug: { startsWith }, id: { not: id } },
        select: { slug: true },
      }),
    );

  app.get(
    '/collections',
    { config: { access: 'user', team: ['editorial'] }, schema: { querystring: searchPageQuery } },
    async (request) => {
      const { where, ...args } = pageArgs(request.query);
      const rows = await db.collections.findMany({
        where: {
          ...where,
          creator_id: requireCreator(request).creatorId,
          ...(request.query.query && { title: containsText(request.query.query) }),
        },
        include: collectionInclude,
        ...args,
      });
      return page(rows, request.query.limit, (row) => collectionView(row));
    },
  );

  app.post(
    '/collections',
    { config: { access: 'user', team: ['editorial'] }, schema: { body } },
    async (request, reply) => {
      const { post_ids = [], ...data } = request.body;
      const view = await editing(request, async (tx, { id: creator_id }) => {
        const { id } = await tx.collections.create({
          data: { ...data, creator_id, slug: await slugFor(tx, creator_id, data.title) },
        });
        await setPosts(tx, creator_id, id, post_ids);
        return read(tx, id);
      });
      return reply.code(201).send(view);
    },
  );

  app.put(
    '/collections/:collectionId',
    { config: { access: 'user', team: ['editorial'] }, schema: { params, body } },
    (request) =>
      editing(request, async (tx, { id: creator_id }) => {
        const { collectionId: id } = request.params;
        const { post_ids, ...data } = request.body;
        // Die Adresse bleibt auch bei einem neuen Titel, damit geteilte Links gelten.
        const { count } = await tx.collections.updateMany({
          where: { id, creator_id },
          data: { ...data, updated_at: new Date() },
        });
        if (!count) throw notFound();
        if (post_ids) await setPosts(tx, creator_id, id, post_ids);
        return read(tx, id);
      }),
  );

  app.delete(
    '/collections/:collectionId',
    { config: { access: 'user', team: ['editorial'] }, schema: { params } },
    async (request, reply) => {
      await editing(request, async (tx, { id: creator_id }) => {
        const { count } = await tx.collections.deleteMany({
          where: { id: request.params.collectionId, creator_id },
        });
        if (!count) throw notFound();
      });
      return reply.code(204).send();
    },
  );

  app.get(
    '/tags',
    { config: { access: 'user', team: ['editorial'] }, schema: { querystring: pageQuery } },
    async (request) => {
      const { where, ...args } = pageArgs(request.query);
      const rows = await db.tags.findMany({
        where: { ...where, creator_id: requireCreator(request).creatorId },
        include: { _count: { select: { post_tags: { where: { posts: { deleted_at: null } } } } } },
        ...args,
      });
      return page(rows, request.query.limit, (tag) => ({
        id: tag.id,
        name: tag.name,
        post_count: tag._count.post_tags,
      }));
    },
  );
}
