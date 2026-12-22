export const POST_FILTERS = ['all', 'published', 'scheduled', 'draft', 'archived'] as const;
export type PostFilter = (typeof POST_FILTERS)[number];
