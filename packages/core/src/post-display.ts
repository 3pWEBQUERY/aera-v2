import { z } from 'zod';

/** Wie die Beiträge auf der Seite eines Creators angeordnet sind und was dabei steht (S-4). */

/** Raster, Liste, Magazin (der erste gross), Galerie (Bilder in ihrer eigenen Form) und ein Beitrag nach dem anderen. */
export const POST_VIEWS = ['grid', 'list', 'magazine', 'gallery', 'feed'] as const;
export type PostViewKind = (typeof POST_VIEWS)[number];
export const POST_COLUMNS = [2, 3, 4] as const;
/** «auto» folgt der Ansicht der Seite, «original» behält die Form des Bildes. */
export const POST_RATIOS = ['auto', 'landscape', 'wide', 'square', 'portrait', 'original'] as const;
export type PostRatio = (typeof POST_RATIOS)[number];
export const POST_TITLES = ['below', 'over', 'hidden'] as const;
export const POST_FRAMES = ['auto', 'none', 'card'] as const;
export const POST_CORNERS = ['round', 'soft', 'square'] as const;
export const POST_SPACINGS = ['tight', 'normal', 'wide'] as const;
export const POST_DETAILS = [
  'author',
  'date',
  'excerpt',
  'type',
  'price',
  'reactions',
  'comments',
  'tags',
] as const;
export type PostDetail = (typeof POST_DETAILS)[number];
export const POST_SORTS = ['newest', 'oldest', 'popular'] as const;
export type PostSort = (typeof POST_SORTS)[number];
export const POSTS_PER_PAGE = [6, 12, 24, 48] as const;

export const postDisplay = z.strictObject({
  view: z.enum(POST_VIEWS),
  /** Spalten am Computer; null passt sie der Breite an. */
  columns: z.literal(POST_COLUMNS).nullable(),
  phone_columns: z.literal([1, 2]),
  ratio: z.enum(POST_RATIOS),
  title: z.enum(POST_TITLES),
  frame: z.enum(POST_FRAMES),
  corners: z.enum(POST_CORNERS),
  spacing: z.enum(POST_SPACINGS),
  details: z.array(z.enum(POST_DETAILS)).max(POST_DETAILS.length),
  sort: z.enum(POST_SORTS),
  per_page: z.literal(POSTS_PER_PAGE),
  show_search: z.boolean(),
  show_collections: z.boolean(),
});
export type PostDisplay = z.infer<typeof postDisplay>;

/** So sieht eine Seite aus, auf der noch niemand etwas eingestellt hat. */
export const POST_DISPLAY: PostDisplay = {
  view: 'grid',
  columns: null,
  phone_columns: 2,
  ratio: 'auto',
  title: 'below',
  frame: 'auto',
  corners: 'round',
  spacing: 'normal',
  details: [...POST_DETAILS],
  sort: 'newest',
  per_page: 24,
  show_search: true,
  show_collections: true,
};

/** Gespeicherter Stand. Was fehlt oder nicht mehr gilt, bekommt den Startwert, der Rest bleibt. */
export function toPostDisplay(stored: unknown): PostDisplay {
  const given = (stored && typeof stored === 'object' ? stored : {}) as Record<string, unknown>;
  return Object.fromEntries(
    Object.entries(postDisplay.shape).map(([key, schema]) => {
      const value = schema.safeParse(given[key]);
      return [key, value.success ? value.data : POST_DISPLAY[key as keyof PostDisplay]];
    }),
  ) as PostDisplay;
}

/** Was in einer Ansicht etwas bewirkt. Das Studio zeigt nur diese Einstellungen. */
export const POST_OPTIONS: Record<PostViewKind, readonly (keyof PostDisplay)[]> = {
  grid: ['columns', 'phone_columns', 'ratio', 'title', 'frame'],
  list: ['ratio', 'frame'],
  magazine: ['columns', 'phone_columns', 'ratio', 'title', 'frame'],
  gallery: ['columns', 'phone_columns', 'title'],
  feed: ['ratio', 'frame'],
};
/** Wo der Titel wirklich steht: In der Galerie hat er unter dem Bild keinen Platz, in Liste und Feed gehört er daneben. */
export const titlePlace = ({ view, title }: PostDisplay) =>
  view === 'gallery' && title === 'below' ? 'over' : view === 'list' || view === 'feed' ? 'below' : title;
