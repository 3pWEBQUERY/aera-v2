import { z } from 'zod';
import type { Feature, CreatorType } from './onboarding';

export const fields = [
  'gaming',
  'beauty',
  'fitness',
  'cooking',
  'music',
  'podcast',
  'photo',
  'art',
  'travel',
  'dev',
] as const;
export type Field = (typeof fields)[number];
export const goals = ['community', 'shop', 'stream', 'courses', 'patreon', 'site'] as const;
export type Goal = (typeof goals)[number];
export const blueprint = z.strictObject({ field: z.enum(fields), goal: z.enum(goals) });
export type Blueprint = z.infer<typeof blueprint>;
export const industries: Record<
  Field,
  { type: CreatorType; color: string; font: string; layout: 'banner' | 'split'; mode: 'light' | 'dark' }
> = {
  gaming: { type: 'gaming', color: '#47e5aa', font: 'grotesk', layout: 'banner', mode: 'dark' },
  beauty: { type: 'video', color: '#a73148', font: 'fraunces', layout: 'split', mode: 'light' },
  fitness: { type: 'fitness', color: '#d0f44b', font: 'archivo', layout: 'banner', mode: 'dark' },
  cooking: { type: 'education', color: '#9b3b16', font: 'newsreader', layout: 'split', mode: 'light' },
  music: { type: 'music', color: '#bd9bff', font: 'grotesk', layout: 'banner', mode: 'dark' },
  podcast: { type: 'podcast', color: '#1858c4', font: 'archivo', layout: 'split', mode: 'light' },
  photo: { type: 'photography', color: '#e7c396', font: 'newsreader', layout: 'banner', mode: 'dark' },
  art: { type: 'art', color: '#822d67', font: 'fraunces', layout: 'banner', mode: 'light' },
  travel: { type: 'video', color: '#00645c', font: 'newsreader', layout: 'banner', mode: 'light' },
  dev: { type: 'education', color: '#6fc4ff', font: 'grotesk', layout: 'split', mode: 'dark' },
};
const goalTools: Record<Goal, Feature[]> = {
  community: ['memberships', 'forum', 'inbox'],
  shop: ['shop', 'inbox'],
  stream: ['shop', 'memberships', 'stream_tools', 'tips'],
  courses: ['courses', 'inbox', 'memberships'],
  patreon: ['memberships', 'forum'],
  site: ['inbox'],
};
export function starter(plan: Blueprint) {
  const { type, ...theme } = industries[plan.field];
  const tools = new Set<Feature>(['posts', ...goalTools[plan.goal]]);
  if (['beauty', 'photo', 'art', 'music'].includes(plan.field)) tools.add('shop');
  if (plan.field === 'gaming') tools.add('stream_tools');
  return {
    theme,
    features: [...tools],
    types: [...new Set<CreatorType>([type, ...(plan.goal === 'stream' ? ['streamer' as const] : [])])],
  };
}
const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .refine((v) => !v.includes('\0'));
const link = z.union([
  z.literal(''),
  z
    .url({ protocol: /^https$/ })
    .max(1000)
    .refine((raw) => {
      if (!URL.canParse(raw)) return false;
      const u = new URL(raw);
      return !u.username && !u.password;
    }),
]);
const step = z.strictObject({
  title: text(100).refine(Boolean),
  note: text(1500),
  image: z.uuid().nullable(),
  link,
  seconds: z.int().min(0).max(86400),
  amount: z.number().min(0).max(100000),
  unit: text(24),
  product: z.uuid().optional(),
  location: z.tuple([z.number().min(-90).max(90), z.number().min(-180).max(180)]).optional(),
  phase: z.enum(['planned', 'building', 'done']).optional(),
});
export const episodeContent = z
  .strictObject({
    title: text(100).refine(Boolean),
    field: z.enum(fields),
    intro: text(1800),
    cover: z.uuid().nullable(),
    replay: link,
    steps: z.array(step).max(40),
    servings: z.int().min(1).max(50),
    question: text(180),
    choices: z.array(text(100).refine(Boolean)).max(6),
    closed: z.boolean(),
    extra: z.uuid().nullable(),
    offers: z.array(z.uuid()).max(30),
  })
  .refine(
    (v) =>
      (v.question ? v.choices.length >= 2 : !v.choices.length) &&
      new Set(v.choices.map((x) => x.toLowerCase())).size === v.choices.length &&
      new Set(v.offers).size === v.offers.length &&
      v.steps.every((s) => !s.product || v.offers.includes(s.product)),
  );
export type Content = z.infer<typeof episodeContent>;
export type Step = Content['steps'][number];
export function blank(field: Field): Content {
  return {
    title: '',
    intro: '',
    field,
    cover: null,
    replay: '',
    steps: [],
    servings: 2,
    question: '',
    choices: [],
    closed: false,
    offers: [],
    extra: null,
  };
}
export type Moment = { id: string; second: number };
export type Offer = {
  id: string;
  name: string;
  image: string | null;
  kind: 'tier' | 'product' | 'bundle';
  renewal?: { price: number; months: number };
  price: number;
  currency: string;
  left: number | null;
  path: string;
  fixed: boolean;
  from: boolean;
  restricted: boolean;
};
export type Episode = {
  credit?: { brand: string; destination: string | null; since: string };
  sponsor?: string;
  id: string;
  version: number;
  content: Content;
  published: boolean;
  live: boolean;
  ended: boolean;
  moments: Moment[];
  activeUntil: string | null;
  votes: number[];
};
export type Revenue = {
  episode: string;
  id: string;
  source: string;
  currency: string;
  amount: number;
  count: number;
};
export type Desk = {
  panel: import('./episode-panel').PanelState | null;
  items: Episode[];
  plan: Blueprint | null;
  offers: Offer[];
  posts: { id: string; title: string }[];
  revenue: Revenue[];
  stream: boolean;
  paid: boolean;
  online: boolean;
  url: string;
  handle: string;
};
export type Summary = Pick<Content, 'title' | 'field' | 'cover'> & {
  id: string;
  live: boolean;
  sponsor?: string;
};
export type Reading = {
  progress?: import('./ecosystem').SavedGuide | null;
  challenge?: import('./ecosystem').CommunityGoal | null;
  episode: Episode;
  offers: Offer[];
  extra: string | null;
  choice: number | null;
  home: string;
  creator: string;
};
export type Signal = { id: string; title: string; url: string; offer: Offer | null; until: string | null };
export function destination(home: string, offer: Offer, id: string, live: boolean) {
  const url = new URL(home + offer.path);
  url.searchParams.set('utm_source', live ? 'ovateo-live' : 'ovateo-replay');
  url.searchParams.set('utm_campaign', id);
  url.searchParams.set('utm_medium', offer.id);
  return url.href;
}
export function atTime(link: string, seconds: number) {
  const u = new URL(link);
  if (/(^|\.)(youtube\.com|youtu\.be|twitch\.tv)$/.test(u.hostname)) u.searchParams.set('t', seconds + 's');
  else if (u.hostname.endsWith('.vimeo.com') || u.hostname === 'vimeo.com') u.hash = 't=' + seconds + 's';
  return u.href;
}
export function clock(seconds: number) {
  return [Math.floor(seconds / 60), seconds % 60].map((n) => String(n).padStart(2, '0')).join(':');
}
