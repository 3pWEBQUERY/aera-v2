import type { DbLike, Prisma, promo_codes } from '@aera/db';
import type { Env } from '../env';
import { physical, type Goods } from '@aera/core/shop';
import { goodsViews, inventory } from './shop';
import { salePrice } from './discount';
import { imageView } from './images';
import { licenseKeyCounts } from './license-keys';
import { mediaView } from './media';
import { currentPrices, priceView } from './prices';

export const productInclude = {
  prices: currentPrices,
  media_assets: true,
  product_files: { include: { media_assets: true }, orderBy: { position: 'asc' } },
} satisfies Prisma.productsInclude;
export type ProductRow = Prisma.productsGetPayload<{ include: typeof productInclude }>;

const files = (product: ProductRow) => product.product_files.map((file) => file.media_assets);

/** Was fehlt, damit das Produkt erscheinen kann. Ausverkauft darf es sein, ganz ohne Schlüssel nicht. */
export async function missingInProduct(db: DbLike, product: ProductRow, currency: string) {
  if (!product.prices.some((price) => price.currency === currency)) return 'prices';
  if (physical(product.kind)) return product.goods ? null : 'goods';
  if (product.kind !== 'license_key') return product.product_files.length ? null : 'file_media_ids';
  return (await db.license_keys.count({ where: { product_id: product.id } })) ? null : 'license_keys';
}

/** Schema `Product` aus openapi.yaml. */
export async function productViews(db: DbLike, env: Env, products: ProductRow[]) {
  const ids = products.map((product) => product.id);
  const keys = await licenseKeyCounts(db, ids);
  const left = await inventory(db, products);
  const sold = new Set(
    (
      await db.entitlements.findMany({
        where: { resource_type: 'product', resource_id: { in: ids } },
        distinct: ['resource_id'],
        select: { resource_id: true },
      })
    ).map((row) => row.resource_id),
  );
  return products.map((product) => {
    const licensed = product.kind === 'license_key';
    const goods = product.goods as Goods | null;
    return {
      id: product.id,
      kind: product.kind,
      ...(goods && {
        // Ältere Varianten können zusätzliche Felder enthalten, die der Editor nicht mehr speichern darf.
        goods: {
          ...goods,
          variants: goods.variants.map(({ id, name, sku, warehouse, capacity, price, image }) => ({
            id,
            name,
            sku,
            warehouse,
            capacity,
            price,
            image,
          })),
        },
        available: goods.variants.map((v) => left(product.id, v)),
      }),
      name: product.name,
      slug: product.slug,
      description: product.description,
      cover: imageView(env, product.media_assets),
      status: product.status,
      prices: product.prices.map((price) => priceView(price)),
      files: files(product).map(mediaView),
      license_keys_left: licensed ? keys(product.id).left : null,
      license_keys_used: licensed ? keys(product.id).used : null,
      sold: sold.has(product.id),
    };
  });
}

/** Schema `ProductView`: was alle vom Produkt sehen. Namen der Dateien und Schlüssel gehören nicht dazu. */
export async function publicProductViews(
  db: DbLike,
  env: Env,
  products: ProductRow[],
  userId: string | null,
  sales: promo_codes[],
) {
  const ids = products.map((product) => product.id);
  const keys = await licenseKeyCounts(db, ids);
  const now = new Date();
  const goods = await goodsViews(db, products, userId);
  const owned = new Set(
    userId && ids.length
      ? (
          await db.entitlements.findMany({
            where: {
              user_id: userId,
              resource_type: 'product',
              resource_id: { in: ids },
              revoked_at: null,
              starts_at: { lte: now },
              OR: [{ ends_at: null }, { ends_at: { gt: now } }],
            },
            select: { resource_id: true },
          })
        ).map((row) => row.resource_id)
      : [],
  );
  return products.map((product) => ({
    id: product.id,
    kind: product.kind,
    name: product.name,
    slug: product.slug,
    description: product.description,
    ...(goods.has(product.id) && { goods: goods.get(product.id) }),
    cover: imageView(env, product.media_assets),
    prices: product.prices.map((price) =>
      priceView(price, product.goods ? null : salePrice(sales, { kind: 'product', id: product.id }, price)),
    ),
    file_count: product.product_files.length,
    file_types: [
      ...new Set(
        files(product).map((file) => (/\.([^.]+)$/.exec(file.file_name)?.[1] ?? file.kind).toUpperCase()),
      ),
    ],
    total_bytes: files(product).reduce((sum, file) => sum + Number(file.size_bytes), 0),
    sold_out:
      goods.get(product.id)?.variants.every((v) => v.left === 0) ??
      (product.kind === 'license_key' && keys(product.id).left === 0),
    owned: owned.has(product.id),
  }));
}
