import type { DbLike, Prisma } from '@aera/db';
import type { Env } from '../env';
import { imageView } from './images';

export const pageInclude = {
  page_sections: { orderBy: { position: 'asc' } },
  media_assets: true,
} satisfies Prisma.pagesInclude;

/** Schema `Page` aus openapi.yaml. */
export const pageView = (env: Env, page: Prisma.pagesGetPayload<{ include: typeof pageInclude }>) => ({
  id: page.id,
  kind: page.kind,
  seo_title: page.seo_title,
  seo_description: page.seo_description,
  og_image: imageView(env, page.media_assets),
  sections: page.page_sections.map(({ id, kind, position, is_visible, content }) => ({
    id,
    kind,
    position,
    is_visible,
    content,
  })),
  settings: page.settings,
  updated_at: page.updated_at,
});

const SECTION: Record<string, 'posts' | 'offers' | 'shop' | 'courses'> = {
  posts: 'posts',
  memberships: 'offers',
  shop: 'shop',
  tips: 'offers',
  courses: 'courses',
};

/** Schaltet einen Bereich ein. Fehlt sein Abschnitt auf der Seite, kommt er unten dazu. */
export async function enableFeature(db: DbLike, creator_id: string, feature: string) {
  await db.creator_features.upsert({
    where: { creator_id_feature: { creator_id, feature } },
    create: { creator_id, feature, enabled: true },
    update: { enabled: true },
  });
  const kind = SECTION[feature];
  if (!kind) return;
  const page = await db.pages.findUniqueOrThrow({
    where: { creator_id_kind_slug: { creator_id, kind: 'home', slug: '' } },
    include: { page_sections: true },
  });
  if (page.page_sections.some((s) => s.kind === kind)) return;
  const position = Math.max(-1, ...page.page_sections.map((s) => s.position)) + 1;
  await db.page_sections.create({ data: { creator_id, page_id: page.id, kind, position } });
  await touchPage(db, page.id);
}

/** Der Trigger setzt updated_at bei jeder Änderung der Zeile; Abschnitte liegen in einer anderen Tabelle. */
export const touchPage = (db: DbLike, id: string) =>
  db.pages.update({ where: { id }, data: { updated_at: new Date() } });
