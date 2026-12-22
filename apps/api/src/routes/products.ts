import { PRODUCT_TEXT_MAX, toSlug } from '@aera/core/page';
import type { DbLike, Prisma } from '@aera/db';
import { z } from 'zod';
import { editing } from '../lib/creators';
import { enableFeature } from '../lib/page';
import { page, pageArgs, pageQuery } from '../lib/pagination';
import { currentPrices, priceView, productPrices, setPrices } from '../lib/prices';
import { notFound } from '../lib/problem';
import { uniqueSlug } from '../lib/slug';
import { requireCreator } from '../plugins/sessions';
import type { App } from '../plugins/validation';

/**
 * Produkte beginnen als Entwurf. Dateien, Titelbild und Verkauf folgen mit dem Studio; vorher lässt sich ein Produkt
 * nicht veröffentlichen, weil es nichts zu liefern gäbe.
 */
const fields = {
  kind: z.enum(['file', 'file_bundle', 'license_key']),
  name: z.string().trim().min(1).max(60),
  description: z.string().trim().max(PRODUCT_TEXT_MAX).nullable(),
  prices: productPrices,
};
const createBody = z.strictObject(fields).partial().required({ kind: true, name: true });
const updateBody = z.strictObject(fields).partial();
const params = z.object({ productId: z.uuid() });

const include = { prices: currentPrices } satisfies Prisma.productsInclude;

/** Schema `Product` aus openapi.yaml. */
const productView = (product: Prisma.productsGetPayload<{ include: typeof include }>) => ({
  id: product.id,
  kind: product.kind,
  name: product.name,
  slug: product.slug,
  description: product.description,
  cover: null,
  status: product.status,
  prices: product.prices.map(priceView),
  files: [],
  license_keys_left: null,
});

async function findProduct(db: DbLike, creator_id: string, id: string) {
  const product = await db.products.findFirst({ where: { id, creator_id, deleted_at: null }, include });
  if (!product) throw notFound();
  return product;
}

export async function productRoutes(app: App) {
  const { db } = app.ctx;

  app.get(
    '/products',
    { config: { access: 'user' }, schema: { querystring: pageQuery } },
    async (request) => {
      const { where, ...args } = pageArgs(request.query);
      const rows = await db.products.findMany({
        where: {
          ...where,
          creator_id: requireCreator(request).creatorId,
          status: { not: 'archived' },
          deleted_at: null,
        },
        include,
        ...args,
      });
      return page(rows, request.query.limit, productView);
    },
  );

  app.post(
    '/products',
    { config: { access: 'user' }, schema: { body: createBody } },
    async (request, reply) => {
      const { prices = [], ...data } = request.body;
      const view = await editing(request, async (tx, creator, auth) => {
        const slug = await uniqueSlug(toSlug(data.name) || 'produkt', (startsWith) =>
          tx.products.findMany({
            where: { creator_id: creator.id, slug: { startsWith } },
            select: { slug: true },
          }),
        );
        const { id } = await tx.products.create({ data: { ...data, slug, creator_id: creator.id } });
        await setPrices(tx, creator, auth, { type: 'product', id }, prices);
        await enableFeature(tx, creator.id, 'shop');
        return productView(await findProduct(tx, creator.id, id));
      });
      return reply.code(201).send(view);
    },
  );

  app.patch(
    '/products/:productId',
    { config: { access: 'user' }, schema: { params, body: updateBody } },
    (request) =>
      editing(request, async (tx, creator, auth) => {
        const { prices, ...data } = request.body;
        const { id } = await findProduct(tx, creator.id, request.params.productId);
        await tx.products.update({ where: { id }, data });
        if (prices) await setPrices(tx, creator, auth, { type: 'product', id }, prices);
        return productView(await findProduct(tx, creator.id, id));
      }),
  );

  app.delete(
    '/products/:productId',
    { config: { access: 'user' }, schema: { params } },
    async (request, reply) => {
      await editing(request, async (tx, creator) => {
        const { id } = await findProduct(tx, creator.id, request.params.productId);
        await tx.products.update({ where: { id }, data: { status: 'archived' } });
      });
      return reply.code(204).send();
    },
  );
}
