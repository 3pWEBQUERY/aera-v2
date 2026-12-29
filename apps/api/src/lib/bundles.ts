import { BUNDLE_MIN } from '@aera/core/passes';
import type { DbLike, Prisma, promo_codes } from '@aera/db';
import type { Env } from '../env';
import { courseInclude, publicCourseViews } from './courses';
import { features, paidOffersVisible } from './creators';
import { salePrice } from './discount';
import { imageView } from './images';
import { partnerView } from './partners';
import { currentPrices, priceView } from './prices';
import { productInclude, publicProductViews } from './products';
import { siteUrl } from './site-url';

export const bundleInclude = {
  prices: currentPrices,
  media_assets: true,
  creators: true,
  bundle_courses: { include: { courses: { include: courseInclude } }, orderBy: { position: 'asc' } },
  bundle_items: {
    include: { products: { include: { ...productInclude, creators: true } } },
    orderBy: { position: 'asc' },
  },
  bundle_partners: {
    where: { status: { in: ['invited', 'active'] } },
    include: { creators: true },
    orderBy: { id: 'asc' },
  },
} satisfies Prisma.bundlesInclude;
export type BundleRow = Prisma.bundlesGetPayload<{ include: typeof bundleInclude }>;

const contents = (bundle: BundleRow) => bundle.bundle_items.map((item) => item.products);
/** Bei einem gemeinsamen Bundle haben alle zugesagt, auch zum heutigen Preis (P-2). */
export const isAgreed = (bundle: BundleRow) =>
  bundle.bundle_partners.every((partner) => partner.status === 'active');
const coursesIn = (bundle: BundleRow) => bundle.bundle_courses.map((item) => item.courses);
/** Verkauft wird ein Bundle nur ganz: Jedes Produkt und jeder Kurs darin ist auch einzeln veröffentlicht. */
export const isComplete = (bundle: BundleRow) =>
  isAgreed(bundle) &&
  bundle.bundle_items.length + bundle.bundle_courses.length >= BUNDLE_MIN &&
  contents(bundle).every(
    (product) =>
      !product.goods &&
      product.status === 'published' &&
      !product.deleted_at &&
      (product.creator_id === bundle.creator_id || product.creators.status === 'published'),
  ) &&
  coursesIn(bundle).every((course) => course.status === 'published');

/** Eigene Produkte des Creators, dem das Bundle gehört. */
export const ownItems = (bundle: BundleRow) =>
  bundle.bundle_items.filter((item) => item.product_creator_id === bundle.creator_id);

/** Schema `Bundle`. */
export const bundleView = async (db: DbLike, env: Env, bundle: BundleRow) => ({
  id: bundle.id,
  name: bundle.name,
  slug: bundle.slug,
  description: bundle.description,
  cover: imageView(env, bundle.media_assets),
  status: bundle.status,
  prices: bundle.prices.map((price) => priceView(price)),
  product_ids: ownItems(bundle).map((item) => item.product_id),
  course_ids: bundle.bundle_courses.map((item) => item.course_id),
  // Auch ausgewählte Inhalte ausserhalb der ersten Katalogseite im Editor anzeigen.
  contents: [
    ...ownItems(bundle).map(({ products }) => ({ kind: 'product', item: products })),
    ...coursesIn(bundle).map((item) => ({ kind: 'course', item })),
  ].map(({ kind, item }) => ({
    kind,
    id: item.id,
    title: item.name,
    published: item.status === 'published' && !('deleted_at' in item && item.deleted_at),
    prices: item.prices.map((p) => priceView(p)),
  })),
  partners: await Promise.all(
    bundle.bundle_partners.map(async (row) => ({
      id: row.id,
      partner: await partnerView(db, env, row.creators),
      share_bps: row.share_bps,
      status: row.status,
      products: contents(bundle)
        .filter((product) => product.creator_id === row.partner_id)
        .map(({ id, name }) => ({ id, name })),
    })),
  ),
  complete: isComplete(bundle),
});

/** Schema `BundleView`: die Bundles, die es gerade zu kaufen gibt, neue zuerst. */
export async function publicBundles(
  db: DbLike,
  env: Env,
  where: Prisma.bundlesWhereInput,
  userId: string | null,
  sales: promo_codes[],
) {
  const rows = await db.bundles.findMany({
    where: { ...where, status: 'published' },
    include: bundleInclude,
    orderBy: { id: 'desc' },
  });
  const bundles = rows.filter(isComplete);
  const all = [...new Map(bundles.flatMap(contents).map((product) => [product.id, product])).values()];
  // Aktionen gelten nur auf den Produkten der Seite, die sie macht.
  const views = (
    await Promise.all(
      [true, false].map((own) =>
        publicProductViews(
          db,
          env,
          all.filter((product) => sales.some((sale) => sale.creator_id === product.creator_id) === own),
          userId,
          own ? sales : [],
        ),
      ),
    )
  ).flat();
  // Kurse kommen immer von der Seite, die das Bundle verkauft.
  const lessons = new Map(bundles.flatMap(coursesIn).map((course) => [course.id, course]));
  const courseViews = await publicCourseViews(db, env, [...lessons.values()], userId, sales, {
    t: (text) => text,
    membershipsOn: false,
  });
  return Promise.all(
    bundles.map(async (bundle) => {
      const products = bundle.bundle_items.map((item) => views.find((view) => view.id === item.product_id)!);
      const courses = bundle.bundle_courses.map((item) =>
        courseViews.find((view) => view.id === item.course_id)!,
      );
      const joint = bundle.bundle_partners.length > 0;
      return {
        id: bundle.id,
        name: bundle.name,
        slug: bundle.slug,
        description: bundle.description,
        cover: imageView(env, bundle.media_assets),
        prices: bundle.prices.map((price) =>
          // Den Preis eines gemeinsamen Bundles haben alle zugesagt, darum gilt darauf kein Rabatt.
          priceView(price, joint ? null : salePrice(sales, { kind: 'bundle', id: bundle.id }, price)),
        ),
        products,
        courses,
        seller: { name: bundle.creators.name, handle: bundle.creators.handle },
        url: `${await siteUrl(db, env.WEB_ORIGIN, bundle.creators)}/bundle/${bundle.slug}`,
        partners: await Promise.all(
          bundle.bundle_partners.map(async (row) => ({
            ...(await partnerView(db, env, row.creators)),
            product_ids: contents(bundle)
              .filter((product) => product.creator_id === row.partner_id)
              .map(({ id }) => id),
          })),
        ),
        sold_out: products.some((product) => product.sold_out),
        owned: [...products, ...courses].every((item) => item.owned),
      };
    }),
  );
}

/** Gemeinsame Bundles anderer Seiten, bei denen diese mitmacht (P-2). Verkauft werden sie dort. */
export async function joinedBundles(db: DbLike, env: Env, partner_id: string, userId: string | null) {
  const rows = await db.bundles.findMany({
    where: {
      status: 'published',
      bundle_partners: { some: { partner_id, status: 'active' } },
      creators: { status: 'published' },
    },
    select: { id: true, creator_id: true },
  });
  const open = await Promise.all(
    rows.map(
      async ({ creator_id }) =>
        (await features(db, creator_id)).has('shop') && (await paidOffersVisible(db, creator_id)),
    ),
  );
  const ids = rows.filter((_, i) => open[i]).map(({ id }) => id);
  return ids.length ? publicBundles(db, env, { id: { in: ids } }, userId, []) : [];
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
