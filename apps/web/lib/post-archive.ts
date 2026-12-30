import type { Destination, recommendationsFor } from '@aera/core/website';
import type { PostDisplay } from '@aera/core/post-display';
import type { Page, PostView } from './types';
import type { SearchParams } from './paths';

export type Recommendations = ReturnType<typeof recommendationsFor>;
export type PostResults = Page<PostView> & { recommendations?: Recommendations };
export const formats = ['text', 'image', 'audio', 'video', 'file', 'poll', 'link'] as const;
export const statuses = ['unplayed', 'progress', 'played'] as const;
export type ArchiveSelection = {
  sort: PostDisplay['sort'] | 'comments';
  types?: string;
  status?: (typeof statuses)[number];
  access?: string;
  accessible?: '1';
  year?: string;
  suche?: string;
};
type Counts = Record<string, number>;
export type ArchiveFacets = { total: number; types: Counts; status: Counts; access: Counts; years: Counts };
export type ArchiveResults = Page<PostView> & {
  total: number;
  facets: ArchiveFacets;
  popular: PostView[];
  time_zone: string;
};
export type ArchiveData = { selection: ArchiveSelection; results: ArchiveResults };
export type ArchiveItem = Pick<
  Destination,
  'title' | 'path' | 'img' | 'blurredImg' | 'desc' | 'sponsor_name' | 'key' | 'locked'
>;

export function archiveSelection(
  params: Awaited<SearchParams>,
  fallback: PostDisplay['sort'],
): ArchiveSelection {
  const text = (key: string) => {
    const raw = params[key];
    return typeof raw === 'string' ? raw.trim() : '';
  };
  const sort =
    (['newest', 'oldest', 'popular', 'comments'] as const).find((s) => s === text('sort')) ?? fallback;
  const types = formats.filter((type) => text('types').split(',').includes(type)).join(',');
  const status = statuses.find((s) => s === text('status'));
  const access = text('access');
  const year = text('year');
  const suche = text('suche').slice(0, 100);
  return {
    sort,
    ...(types && { types }),
    ...(status && { status }),
    ...((['public', 'follower', 'purchase'].includes(access) ||
      /^[a-f\d]{8}-[a-f\d]{4}-[1-8][a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i.test(access)) && { access }),
    ...(text('accessible') === '1' && { accessible: '1' }),
    ...(/^[1-9]\d{3}$/.test(year) && { year }),
    ...(suche && { suche }),
  };
}

export function archiveRequest({ suche, ...selection }: ArchiveSelection) {
  return { archive: '1', ...selection, ...(suche && { query: suche }) };
}

export function archiveHref(base: string, selection: ArchiveSelection, cursor?: string) {
  const [url, params] = base.split('?');
  const next = new URLSearchParams(params);
  for (const [key, value] of Object.entries(selection)) if (value) next.set(key, value);
  if (cursor) next.set('cursor', cursor);
  return url + '?' + next;
}
