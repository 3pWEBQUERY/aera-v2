import { PRODUCT_TEXT_MAX, toSlug } from '@aera/core/page';
import { BUNDLE_MAX } from '@aera/core/passes';
import type { creators, DbLike } from '@aera/db';
import { z } from 'zod';
import { bundleInclude, bundleView, isComplete } from '../lib/bundles';
import { editing, requireOwnImage } from '../lib/creators';
import { enableFeature } from '../lib/page';
import { page, pageArgs, pageQuery } from '../lib/pagination';
import { fixedPrices, setPrices } from '../lib/prices';
import { invalidField, notFound } from '../lib/problem';
import { uniqueSlug } from '../lib/slug';
import { requireCreator } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const fields = {
  name: z.string().trim().min(1).max(60),
  description: z.string().trim().max(PRODUCT_TEXT_MAX).nullable(),
  cover_media_id: z.uuid().nullable(),
  status: z.enum(['draft', 'published', 'archived']),
  prices: fixedPrices,
  product_ids: z
    .array(z.uuid())
    .max(BUNDLE_MAX)
    .refine((ids) => new Set(ids).size === ids.length, 'Jedes Produkt nur einmal'),
  course_ids: z
    .array(z.uuid())
    .max(BUNDLE_MAX)
    .refine((ids) => new Set(ids).size === ids.length, 'Jeden Kurs nur einmal'),
};
const createBody = z.strictObject(fields).partial().required({ name: true });
const updateBody = z.strictObject(fields).partial();
const params = z.object({ bundleId: z.uuid() });

async function findBundle(db: DbLike, creator_id: string, id: string) {
  const bundle = await db.bundles.findFirst({ where: { id, creator_id }, include: bundleInclude });
  if (!bundle) throw notFound();
  return bundle;
}

const freeSlug = (db: DbLike, creator_id: string, name: string, own?: string) =>
  uniqueSlug(toSlug(name) || 'bundle', (startsWith) =>
    db.bundles.findMany({
      where: { creator_id, slug: { startsWith }, id: { not: own } },
      select: { slug: true },
    }),
  );

/** Bundles aus mehreren Produkten und Kursen zu einem gemeinsamen Festpreis (E-9). */
export async function bundleRoutes(app: App) {
  const { db, env } = app.ctx;

  async function setItems(tx: DbLike, creator_id: string, bundle_id: string, ids: string[]) {
    const usable = await tx.products.count({
      where: { id: { in: ids }, creator_id, status: { not: 'archived' }, deleted_at: null },
    });
    if (usable !== ids.length) throw invalidField('product_ids', 'not_found', 'Dieses Produkt gibt es nicht');
    await tx.bundle_items.deleteMany({ where: { bundle_id } });
    await tx.bundle_items.createMany({
      data: ids.map((product_id, position) => ({ creator_id, bundle_id, product_id, position })),
    });
  }

  async function setCourses(tx: DbLike, creator_id: string, bundle_id: string, ids: string[]) {
    const usable = await tx.courses.count({
      where: { id: { in: ids }, creator_id, status: { not: 'archived' } },
    });
    if (usable !== ids.length) throw invalidField('course_ids', 'not_found', 'Diesen Kurs gibt es nicht');
    await tx.bundle_courses.deleteMany({ where: { bundle_id } });
    await tx.bundle_courses.createMany({
      data: ids.map((course_id, position) => ({ creator_id, bundle_id, course_id, position })),
    });
  }

  /** Beim Veröffentlichen muss alles da sein. Verschwindet später ein Teil, ruht das Bundle von selbst. */
  async function checked(tx: DbLike, creator: creators, id: string, publishing: boolean) {
    const bundle = await findBundle(tx, creator.id, id);
    if (bundle.bundle_items.length + bundle.bundle_courses.length > BUNDLE_MAX)
      throw invalidField('product_ids', 'too_many', `Ein Bundle hat höchstens ${BUNDLE_MAX} Teile`);
    if (publishing) {
      if (!isComplete(bundle))
        throw invalidField(
          'product_ids',
          'missing',
          'Ein Bundle braucht mehrere veröffentlichte Produkte oder Kurse',
        );
      if (!bundle.prices.some((price) => price.currency === creator.default_currency))
        throw invalidField('prices', 'missing', 'Der Preis fehlt');
    }
    return bundleView(env, bundle);
  }

  app.get('/bundles', { config: { access: 'user' }, schema: { querystring: pageQuery } }, async (request) => {
    const { where, ...args } = pageArgs(request.query);
    const rows = await db.bundles.findMany({
      where: { ...where, creator_id: requireCreator(request).creatorId, status: { not: 'archived' } },
      include: bundleInclude,
      ...args,
    });
    return page(rows, request.query.limit, (row) => bundleView(env, row));
  });

  app.post(
    '/bundles',
    { config: { access: 'user' }, schema: { body: createBody } },
    async (request, reply) => {
      const { prices = [], product_ids = [], course_ids = [], ...data } = request.body;
      const view = await editing(request, async (tx, creator, auth) => {
        if (data.cover_media_id) await requireOwnImage(tx, creator.id, 'cover_media_id', data.cover_media_id);
        const { id } = await tx.bundles.create({
          data: { ...data, slug: await freeSlug(tx, creator.id, data.name), creator_id: creator.id },
        });
        await setItems(tx, creator.id, id, product_ids);
        await setCourses(tx, creator.id, id, course_ids);
        await setPrices(tx, creator, auth, { type: 'bundle', id }, prices);
        await enableFeature(tx, creator.id, 'shop');
        return checked(tx, creator, id, data.status === 'published');
      });
      return reply.code(201).send(view);
    },
  );

  app.patch(
    '/bundles/:bundleId',
    { config: { access: 'user' }, schema: { params, body: updateBody } },
    (request) =>
      editing(request, async (tx, creator, auth) => {
        const { prices, product_ids, course_ids, ...data } = request.body;
        const { id, ...bundle } = await findBundle(tx, creator.id, request.params.bundleId);
        if (data.cover_media_id && data.cover_media_id !== bundle.cover_media_id)
          await requireOwnImage(tx, creator.id, 'cover_media_id', data.cover_media_id);
        // Solange niemand die Adresse kennt, folgt sie dem Namen.
        const slug =
          bundle.status === 'draft' && data.name && data.name !== bundle.name
            ? await freeSlug(tx, creator.id, data.name, id)
            : undefined;
        await tx.bundles.update({ where: { id }, data: { ...data, slug } });
        if (product_ids) await setItems(tx, creator.id, id, product_ids);
        if (course_ids) await setCourses(tx, creator.id, id, course_ids);
        if (prices) await setPrices(tx, creator, auth, { type: 'bundle', id }, prices);
        const live = (data.status ?? bundle.status) === 'published';
        return checked(tx, creator, id, live && Boolean(data.status || prices || product_ids || course_ids));
      }),
  );

  /** Käufer behalten den Inhalt. */
  app.delete(
    '/bundles/:bundleId',
    { config: { access: 'user' }, schema: { params } },
    async (request, reply) => {
      await editing(request, async (tx, creator) => {
        const { id } = await findBundle(tx, creator.id, request.params.bundleId);
        await tx.bundles.update({ where: { id }, data: { status: 'archived' } });
      });
      return reply.code(204).send();
    },
  );
}
