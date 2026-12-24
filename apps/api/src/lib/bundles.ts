import { BUNDLE_MIN } from '@aera/core/passes';
import type { DbLike, Prisma, promo_codes } from '@aera/db';
import type { Env } from '../env';
import { salePrice } from './discount';
import { imageView } from './images';
import { currentPrices, priceView } from './prices';
import { productInclude, publicProductViews } from './products';

export const bundleInclude = {
  prices: currentPrices,
  media_assets: true,
  bundle_items: { include: { products: { include: productInclude } }, orderBy: { position: 'asc' } },
} satisfies Prisma.bundlesInclude;
type BundleRow = Prisma.bundlesGetPayload<{ include: typeof bundleInclude }>;

const contents = (bundle: BundleRow) => bundle.bundle_items.map((item) => item.products);
/** Verkauft wird ein Bundle nur ganz: Jedes Produkt darin steht auch im Shop. */
export const isComplete = (bundle: BundleRow) =>
  bundle.bundle_items.length >= BUNDLE_MIN &&
  contents(bundle).every((product) => product.status === 'published' && !product.deleted_at);

/** Schema `Bundle`. */
export const bundleView = (env: Env, bundle: BundleRow) => ({
  id: bundle.id,
  name: bundle.name,
  slug: bundle.slug,
  description: bundle.description,
  cover: imageView(env, bundle.media_assets),
  status: bundle.status,
  prices: bundle.prices.map((price) => priceView(price)),
  product_ids: bundle.bundle_items.map((item) => item.product_id),
  complete: isComplete(bundle),
});

/** Schema `BundleView`: die Bundles, die es gerade zu kaufen gibt, neue zuerst. */
export async function publicBundles(
  db: DbLike,
  env: Env,
  where: { creator_id: string; slug?: string },
  userId: string | null,
  sales: promo_codes[],
) {
  const rows = await db.bundles.findMany({
    where: { ...where, status: 'published' },
    include: bundleInclude,
    orderBy: { id: 'desc' },
  });
  const bundles = rows.filter(isComplete);
  const all = new Map(bundles.flatMap(contents).map((product) => [product.id, product]));
  const views = await publicProductViews(db, env, [...all.values()], userId, sales);
  return bundles.map((bundle) => {
    const products = bundle.bundle_items.map((item) => views.find((view) => view.id === item.product_id)!);
    return {
      id: bundle.id,
      name: bundle.name,
      slug: bundle.slug,
      description: bundle.description,
      cover: imageView(env, bundle.media_assets),
      prices: bundle.prices.map((price) =>
        priceView(price, salePrice(sales, { kind: 'bundle', id: bundle.id }, price)),
      ),
      products,
      sold_out: products.some((product) => product.sold_out),
      owned: products.every((product) => product.owned),
    };
  });
}

/** Texte des Bundles und seiner Produkte in der Sprache der Besucher (S-8). */
export const translateBundle = (
  bundle: Awaited<ReturnType<typeof publicBundles>>[number],
  t: <T extends string | null>(text: T) => T,
) => ({
  ...bundle,
  name: t(bundle.name),
  description: t(bundle.description),
  products: bundle.products.map((product) => ({
    ...product,
    name: t(product.name),
    description: t(product.description),
  })),
});
