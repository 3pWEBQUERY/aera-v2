import { BUNDLE_MIN } from '@aera/core/passes';
import type { DbLike, Prisma, promo_codes } from '@aera/db';
import type { Env } from '../env';
import { courseInclude, publicCourseViews } from './courses';
import { salePrice } from './discount';
import { imageView } from './images';
import { currentPrices, priceView } from './prices';
import { productInclude, publicProductViews } from './products';

export const bundleInclude = {
  prices: currentPrices,
  media_assets: true,
  bundle_courses: { include: { courses: { include: courseInclude } }, orderBy: { position: 'asc' } },
  bundle_items: { include: { products: { include: productInclude } }, orderBy: { position: 'asc' } },
} satisfies Prisma.bundlesInclude;
type BundleRow = Prisma.bundlesGetPayload<{ include: typeof bundleInclude }>;

const contents = (bundle: BundleRow) => bundle.bundle_items.map((item) => item.products);
const coursesIn = (bundle: BundleRow) => bundle.bundle_courses.map((item) => item.courses);
/** Verkauft wird ein Bundle nur ganz: Jedes Produkt und jeder Kurs darin ist auch einzeln veröffentlicht. */
export const isComplete = (bundle: BundleRow) =>
  bundle.bundle_items.length + bundle.bundle_courses.length >= BUNDLE_MIN &&
  contents(bundle).every((product) => product.status === 'published' && !product.deleted_at) &&
  coursesIn(bundle).every((course) => course.status === 'published');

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
  course_ids: bundle.bundle_courses.map((item) => item.course_id),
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
  const lessons = new Map(bundles.flatMap(coursesIn).map((course) => [course.id, course]));
  const courseViews = await publicCourseViews(db, env, [...lessons.values()], userId, sales, {
    t: (text) => text,
    membershipsOn: false,
  });
  return bundles.map((bundle) => {
    const courses = bundle.bundle_courses.map((item) =>
      courseViews.find((view) => view.id === item.course_id)!,
    );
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
      courses,
      sold_out: products.some((product) => product.sold_out),
      owned: [...products, ...courses].every((item) => item.owned),
    };
  });
}

/** Texte des Bundles und seines Inhalts in der Sprache der Besucher (S-8). */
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
  courses: bundle.courses.map((course) => ({
    ...course,
    name: t(course.name),
    description: t(course.description),
  })),
});
