import { may } from './team';
import type {
  Bundle,
  Collection,
  Course,
  Page,
  Pass,
  PostDraft,
  PricingTemplate,
  Product,
  Tier,
  User,
} from './types';

const paths = {
  tiers: '/tiers?limit=100',
  products: '/products?limit=100',
  courses: '/courses?limit=100',
  bundles: '/bundles?limit=100',
  passes: '/passes',
  posts: '/posts?limit=50',
  collections: '/collections?limit=100',
  templates: '/pricing-templates?limit=100',
  tags: '/tags?limit=100',
};
export type AreaList = keyof typeof paths;

/** Listen der geöffneten Ansicht. Dialoge ergänzen ihre eigenen Listen erst beim Öffnen. */
const views: Record<string, AreaList[]> = {
  '/seite': ['tiers', 'products', 'bundles', 'posts'],
  '/seite/ansicht': ['tiers'],
  '/studio': ['tiers', 'posts'],
  '/studio/aktionsseiten': ['tiers', 'products'],
  '/studio/angebote': ['tiers', 'products', 'bundles', 'courses', 'passes'],
  '/studio/assistent': ['tiers', 'posts'],
  '/studio/automationen': ['tiers'],
  '/studio/beitragsansicht': ['tiers'],
  '/studio/bindung': ['products'],
  '/studio/discord': ['tiers'],
  '/studio/einstellungen': ['tiers', 'templates'],
  '/studio/knoepfe': ['tiers', 'products'],
  '/studio/kooperationen': ['posts', 'products', 'courses'],
  '/studio/kurse': ['tiers', 'courses'],
  '/studio/mitglieder': ['tiers', 'products'],
  '/studio/postfach': ['tiers'],
  '/studio/rundnachrichten': ['tiers', 'products'],
  '/studio/sammlungen': ['collections'],
  '/studio/umzug': ['tiers'],
  '/studio/vereinsheft': ['tiers', 'products', 'passes'],
  '/studio/versand': ['products'],
  '/studio/website': ['tiers'],
};

export function viewLists(path: string): AreaList[] {
  if (path.startsWith('/studio/mitglieder/')) return ['tiers', 'products', 'courses', 'posts'];
  if (/^\/studio\/(chat|forum|kurse)\/(?!meldungen$|auswertung$)/.test(path)) return ['tiers'];
  if (path.startsWith('/studio/rundnachrichten/')) return ['tiers', 'products'];
  return views[path] ?? [];
}

export function editorLists(kind: string): AreaList[] {
  switch (kind) {
    case 'post':
      return ['tiers', 'collections', 'tags', 'templates', 'passes'];
    case 'bulk':
      return ['tiers', 'templates', 'passes'];
    case 'tier':
      return ['tiers'];
    case 'product':
      return ['tiers', 'posts'];
    case 'bundle':
      return ['bundles'];
    case 'publish':
      return ['tiers', 'posts'];
    default:
      return [];
  }
}

export function allowedLists(user: Pick<User, 'team'>, lists: AreaList[]) {
  if (!user.team) return lists;
  return lists.filter(
    (key) =>
      key === 'tiers' ||
      (may(user, 'editorial') && ['posts', 'tags', 'collections', 'templates'].includes(key)),
  );
}

export async function loadLists(keys: AreaList[], get: <T>(path: string) => Promise<T>) {
  const list = <T>(key: AreaList): Promise<Page<T>> =>
    keys.includes(key) ? get<Page<T>>(paths[key]) : Promise.resolve({ items: [], next_cursor: null });
  const [tiers, products, courses, bundles, passes, posts, collections, templates, tags] = await Promise.all([
    list<Tier>('tiers'),
    list<Product>('products'),
    list<Course>('courses'),
    list<Bundle>('bundles'),
    list<Pass>('passes'),
    list<PostDraft>('posts'),
    list<Collection>('collections'),
    list<PricingTemplate>('templates'),
    list<{ name: string }>('tags'),
  ]);
  return {
    loaded: keys,
    tiers: tiers.items,
    tiersCursor: tiers.next_cursor,
    products: products.items,
    productsCursor: products.next_cursor,
    courses: courses.items,
    coursesCursor: courses.next_cursor,
    bundles: bundles.items,
    bundlesCursor: bundles.next_cursor,
    passes: passes.items,
    posts: posts.items,
    collections: collections.items,
    collectionsCursor: collections.next_cursor,
    templates: templates.items,
    tags: tags.items.map((tag) => tag.name),
  };
}
export type AreaLists = Awaited<ReturnType<typeof loadLists>>;
