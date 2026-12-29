import {
  LICENSE_KEY_MAX,
  LICENSE_KEYS_BATCH,
  PRODUCT_FILES_MAX,
  PRODUCT_TEXT_MAX,
  toSlug,
} from '@aera/core/page';
import type { creators, DbLike, products } from '@aera/db';
import { z } from 'zod';
import { editing, requireOwnImage } from '../lib/creators';
import { imageView } from '../lib/images';
import { addLicenseKeys, licenseKeyCounts, licenseKeysOf } from '../lib/license-keys';
import { mediaView } from '../lib/media';
import { enableFeature } from '../lib/page';
import { namedPageArgs, page, searchPageQuery } from '../lib/pagination';
import { oncePrices, setPrices } from '../lib/prices';
import { invalidField, notFound, Problem } from '../lib/problem';
import { missingInProduct, productInclude, productViews } from '../lib/products';
import { uniqueSlug } from '../lib/slug';
import { requireAuth, requireCreator } from '../plugins/sessions';
import type { App } from '../plugins/validation';

import { goodsSchema, physical } from '@aera/core/shop';
import { checkGoods, requireShipping } from '../lib/shop';

const fields = {
  goods: goodsSchema,
  kind: z.enum(['file', 'file_bundle', 'license_key', 'physical', 'custom']),
  name: z.string().trim().min(1).max(60),
  description: z.string().trim().max(PRODUCT_TEXT_MAX).nullable(),
  cover_media_id: z.uuid().nullable(),
  status: z.enum(['draft', 'published', 'archived']),
  prices: oncePrices,
  file_media_ids: z
    .array(z.uuid())
    .max(PRODUCT_FILES_MAX)
    .refine((ids) => new Set(ids).size === ids.length, 'Jede Datei nur einmal'),
};
const createBody = z.strictObject(fields).partial().required({ kind: true, name: true });
const updateBody = z.strictObject(fields).partial();
const keysBody = z.strictObject({
  keys: z.array(z.string().trim().min(1).max(LICENSE_KEY_MAX)).min(1).max(LICENSE_KEYS_BATCH),
});
const params = z.object({ productId: z.uuid() });

async function findProduct(db: DbLike, creator_id: string, id: string) {
  const product = await db.products.findFirst({
    where: { id, creator_id, deleted_at: null },
    include: productInclude,
  });
  if (!product) throw notFound();
  return product;
}

const freeSlug = (db: DbLike, creator_id: string, name: string, own?: string) =>
  uniqueSlug(toSlug(name) || 'produkt', (startsWith) =>
    db.products.findMany({
      where: { creator_id, slug: { startsWith }, id: { not: own } },
      select: { slug: true },
    }),
  );

/** Produkte mit Dateien oder Lizenzschlüsseln (E-6), zum Festpreis oder zur freien Preiswahl (E-4). */
export async function productRoutes(app: App) {
  const { db, env } = app.ctx;

  async function setFiles(tx: DbLike, product: products, ids: string[]) {
    const { creator_id, id: product_id } = product;
    const usable = await tx.media_assets.count({
      where: { id: { in: ids }, creator_id, purpose: 'product', status: 'ready', deleted_at: null },
    });
    if (usable !== ids.length) throw invalidField('file_media_ids', 'not_found', 'Diese Datei gibt es nicht');
    await tx.product_files.deleteMany({ where: { product_id } });
    await tx.product_files.createMany({
      data: ids.map((media_id, position) => ({ creator_id, product_id, media_id, position })),
    });
  }

  /** Fans sehen nur, was auch geliefert werden kann. */
  async function checked(tx: DbLike, creator: creators, id: string) {
    const product = await findProduct(tx, creator.id, id);
    if (physical(product.kind)) {
      if (
        product.product_files.length ||
        product.prices.some((p) => p.model !== 'fixed' || p.currency !== creator.default_currency)
      )
        throw invalidField('prices', 'invalid', 'Für Waren gilt der Festpreis in der Währung der Seite');
      await checkGoods(tx, product);
    }
    if (product.kind === 'file' && product.product_files.length > 1) {
      throw invalidField('file_media_ids', 'too_many', 'Mehrere Dateien sind ein Dateipaket');
    }
    const missing =
      product.status === 'published' && (await missingInProduct(tx, product, creator.default_currency));
    if (missing) throw invalidField(missing, 'missing', 'Damit das Produkt erscheint, fehlt noch etwas');
    return (await productViews(tx, env, [product]))[0]!;
  }

  app.get(
    '/products',
    { config: { access: 'user' }, schema: { querystring: searchPageQuery } },
    async (request) => {
      const { where, ...args } = namedPageArgs(request.query);
      const rows = await db.products.findMany({
        where: {
          ...where,
          creator_id: requireCreator(request).creatorId,
          status: { not: 'archived' },
          deleted_at: null,
        },
        include: productInclude,
        ...args,
      });
      const views = new Map((await productViews(db, env, rows)).map((view) => [view.id, view]));
      return page(rows, request.query.limit, (row) => views.get(row.id));
    },
  );

  app.post(
    '/products',
    { config: { access: 'user' }, schema: { body: createBody } },
    async (request, reply) => {
      const { prices = [], file_media_ids, ...data } = request.body;
      const view = await editing(request, async (tx, creator, auth) => {
        if (data.cover_media_id) await requireOwnImage(tx, creator.id, 'cover_media_id', data.cover_media_id);
        if (physical(data.kind) !== !!data.goods)
          throw invalidField('goods', 'invalid', 'Angaben zur Ware prüfen');
        if (physical(data.kind)) await requireShipping(tx, creator.id);
        const product = await tx.products.create({
          data: { ...data, slug: await freeSlug(tx, creator.id, data.name), creator_id: creator.id },
        });
        if (file_media_ids) await setFiles(tx, product, file_media_ids);
        await setPrices(tx, creator, auth, { type: 'product', id: product.id }, prices);
        await enableFeature(tx, creator.id, 'shop');
        return checked(tx, creator, product.id);
      });
      return reply.code(201).send(view);
    },
  );

  app.get(
    '/products/:productId',
    { config: { access: 'user' }, schema: { params } },
    async (request) =>
      (
        await productViews(db, env, [
          await findProduct(db, requireCreator(request).creatorId, request.params.productId),
        ])
      )[0],
  );

  app.patch(
    '/products/:productId',
    { config: { access: 'user' }, schema: { params, body: updateBody } },
    (request) =>
      editing(request, async (tx, creator, auth) => {
        const { prices, file_media_ids, ...data } = request.body;
        const product = await findProduct(tx, creator.id, request.params.productId);
        const { id } = product;
        if (product.status === 'blocked')
          throw new Problem(409, 'product_blocked', 'Dieses Produkt ist gesperrt');
        if (
          (data.kind && physical(data.kind) !== physical(product.kind)) ||
          (data.goods && !physical(product.kind))
        )
          throw invalidField('kind', 'invalid', 'Lege für diese Art ein neues Produkt an');
        if (physical(product.kind) && data.status === 'published' && product.status !== 'published')
          await requireShipping(tx, creator.id);
        // Wer Schlüssel gekauft hat, soll keinen Wechsel zu Dateien erleben und umgekehrt.
        const licensed = (kind: string) => kind === 'license_key';
        if (data.kind && licensed(data.kind) !== licensed(product.kind)) {
          const sold = await tx.entitlements.count({ where: { resource_type: 'product', resource_id: id } });
          if (sold) throw invalidField('kind', 'already_sold', 'Die Art steht nach dem ersten Verkauf fest');
        }
        if (data.cover_media_id && data.cover_media_id !== product.cover_media_id)
          await requireOwnImage(tx, creator.id, 'cover_media_id', data.cover_media_id);
        // Solange niemand die Adresse kennt, folgt sie dem Namen.
        const slug =
          product.status === 'draft' && data.name && data.name !== product.name
            ? await freeSlug(tx, creator.id, data.name, id)
            : undefined;
        await tx.products.update({ where: { id }, data: { ...data, slug } });
        if (file_media_ids) await setFiles(tx, product, file_media_ids);
        if (prices) await setPrices(tx, creator, auth, { type: 'product', id }, prices);
        return checked(tx, creator, id);
      }),
  );

  /** Käufer behalten ihren Zugang. */
  app.delete(
    '/products/:productId',
    { config: { access: 'user' }, schema: { params } },
    async (request, reply) => {
      await editing(request, async (tx, creator) => {
        const { id, status } = await findProduct(tx, creator.id, request.params.productId);
        if (status === 'blocked') throw new Problem(409, 'product_blocked', 'Dieses Produkt ist gesperrt');
        await tx.products.update({ where: { id }, data: { status: 'archived' } });
      });
      return reply.code(204).send();
    },
  );

  app.post(
    '/products/:productId/license-keys',
    { config: { access: 'user' }, schema: { params, body: keysBody } },
    async (request, reply) => {
      const result = await editing(request, async (tx, creator) => {
        const product = await findProduct(tx, creator.id, request.params.productId);
        if (product.kind !== 'license_key')
          throw new Problem(409, 'not_licensed', 'Dieses Produkt hat keine Lizenzschlüssel');
        const added = await addLicenseKeys(tx, env, product, request.body.keys);
        return { ...added, left: (await licenseKeyCounts(tx, [product.id]))(product.id).left };
      });
      return reply.code(201).send(result);
    },
  );

  /** Nimmt alle Schlüssel zurück, die noch niemand hat. */
  app.delete(
    '/products/:productId/license-keys',
    { config: { access: 'user' }, schema: { params } },
    async (request, reply) => {
      await editing(request, async (tx, creator) => {
        const product = await findProduct(tx, creator.id, request.params.productId);
        await tx.license_keys.deleteMany({ where: { product_id: product.id, order_item_id: null } });
        await checked(tx, creator, product.id);
      });
      return reply.code(204).send();
    },
  );

  /** Dateien und Schlüssel für alle, die das Produkt haben, auch wenn es nicht mehr verkauft wird (F-4). */
  app.get(
    '/products/:productId/delivery',
    { config: { access: 'user', guests: true }, schema: { params } },
    async (request) => {
      const { userId } = requireAuth(request);
      const { productId } = request.params;
      const [access] = await db.$queryRaw<{ allowed: boolean }[]>`
        select can_access(${userId}::uuid, 'product', ${productId}::uuid) as allowed`;
      if (!access?.allowed) throw notFound();
      const product = await db.products.findUniqueOrThrow({
        where: { id: productId },
        include: { ...productInclude, creators: true },
      });
      const keys = await licenseKeysOf(db, env, userId, [productId]);
      return {
        id: product.id,
        kind: product.kind,
        name: product.name,
        description: product.description,
        cover: imageView(env, product.media_assets),
        creator: { name: product.creators.name, handle: product.creators.handle },
        files: product.product_files
          .map((file) => file.media_assets)
          .filter((media) => media.status === 'ready' && media.deleted_at === null)
          .map(mediaView),
        license_keys: [...keys.values()],
      };
    },
  );
}
