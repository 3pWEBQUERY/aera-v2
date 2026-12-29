import { z } from 'zod';
import { CURRENCIES, CREATOR_TYPES } from './onboarding';
import type { Field } from './episodes';

const plain = (limit: number) =>
  z
    .string()
    .trim()
    .max(limit)
    .refine((text) => !text.includes('\0'));
const revision = z.int().min(0).max(2147483646);
const distinct = (values: unknown[]) => new Set(values).size === values.length;
export const setupSchema = z
  .strictObject({
    revision,
    listed: z.boolean(),
    pitch: plain(700),
    show_stats: z.boolean(),
    show_audience: z.boolean().optional(),
    show_channels: z.boolean(),
    package_ids: z.array(z.uuid()).max(20).refine(distinct),
    challenge_goal: z.int().min(0).max(1000000),
  })
  .refine((x) => !x.listed || x.pitch.length > 0, { path: ['pitch'], message: 'Kurzprofil fehlt' });
export type Setup = z.infer<typeof setupSchema>;
export const defaults: Setup = {
  revision: 0,
  listed: false,
  pitch: '',
  show_stats: false,
  show_audience: false,
  show_channels: false,
  package_ids: [],
  challenge_goal: 0,
};
export const scopes = ['profile', 'episodes', 'activity', 'sponsoring'] as const;
export type Scope = (typeof scopes)[number];
export const appSchema = z.strictObject({
  name: plain(68).refine(Boolean),
  scopes: z.array(z.enum(scopes)).min(1).max(scopes.length).refine(distinct),
});
export const sponsorSchema = z.strictObject({ post_id: z.uuid(), name: plain(90) });
const position = z.strictObject({ id: z.uuid(), revision });
export const progressSchema = position.extend({
  version: z.int().positive(),
  done: z.array(z.int().min(0).max(39)).max(40).refine(distinct),
  servings: z.int().min(1).max(50),
  planned_on: z.iso.date().nullable(),
  note: plain(500),
});
export const forgetSchema = position;
export type ProgressInput = z.infer<typeof progressSchema>;
export type SavedGuide = Pick<ProgressInput, 'revision' | 'done' | 'servings' | 'planned_on' | 'note'> & {
  completed_at: string | null;
  changed: boolean;
};
export type CommunityGoal = { goal: number; count: number };
export type KitOffer = {
  id: string;
  title: string;
  description: string | null;
  delivery_days: number;
  prices: { currency: string; amount_minor: number }[];
};
export type Kit = {
  handle: string;
  name: string;
  pitch: string;
  fields: string[];
  channels: { platform: string; title: string }[];
  audience?: { from: string; to: string; visits: number; members: number };
  stats: { followers: number; posts: number; episodes: number } | null;
  packages: KitOffer[];
};
export type StudioKit = {
  handle: string;
  setup: Setup;
  available: KitOffer[];
  inbox: boolean;
  online: boolean;
  posts: { id: string; title: string; sponsor_name: string | null }[];
  apps: { id: string; name: string; scopes: string[]; created_at: string; last_used_at: string | null }[];
  jobs: { id: string; title: string; status: string; created_at: string }[];
  activity: { id: string; title: string; saved: number; completed: number }[];
};
export type PassEntry = {
  sponsor?: string;
  ingredients?: { title: string; amount: number; unit: string }[];
  id: string;
  handle: string;
  creator: string;
  title: string;
  field: Field;
  steps: number;
  live: boolean;
  updated_at: string;
  url: string;
} & SavedGuide;
export type PassItem = {
  id: string;
  creator: string;
  title: string;
  date: string;
  url: string;
  detail?: string;
  months?: number;
};
export type FanPass = {
  streaks: { id: string; creator: string; months: number; paused: boolean }[];
  saved: PassEntry[];
  memberships: PassItem[];
  library: PassItem[];
  tickets: PassItem[];
  rewards: PassItem[];
  history: PassItem[];
};

export const PLAN_MAX = 8;
export type CampaignCurrency = (typeof CURRENCIES)[number];
export type Selection = { id: string; currency: CampaignCurrency };
export type SponsoringPackage = Selection &
  Pick<KitOffer, 'title' | 'description' | 'delivery_days'> & {
    handle: string;
    name: string;
    amount_minor: number;
    fields: string[];
  };
export type PackageResult = { items: SponsoringPackage[]; more: boolean };

// Eine Position pro Angebot. In der URL stehen nur öffentliche Paket-IDs und Währungen.
export const planSchema = z
  .string()
  .max(PLAN_MAX * 41)
  .transform((text) => text.split(',').map((item) => item.split(':')))
  .pipe(
    z
      .array(z.tuple([z.uuid(), z.enum(CURRENCIES)]))
      .min(1)
      .max(PLAN_MAX),
  )
  .transform((pairs) => pairs.map(([id, currency]) => ({ id: id.toLowerCase(), currency })))
  .refine((rows) => distinct(rows.map((row) => row.id)));
export const planText = (rows: Selection[]) => rows.map((row) => row.id + ':' + row.currency).join(',');
export const packageQuery = z.union([
  z.strictObject({ plan: planSchema }),
  z.strictObject({
    q: plain(80).default(''),
    field: z.enum(CREATOR_TYPES).optional(),
    currency: z.enum(CURRENCIES).default('CHF'),
    max_minor: z.coerce.number().int().min(1).max(99999999).optional(),
    days: z.coerce.number().int().min(1).max(30).optional(),
    order: z.enum(['price', 'time']).default('price'),
    page: z.coerce.number().int().min(1).max(10000).default(1),
  }),
]);
export function planTotals(items: SponsoringPackage[]) {
  return CURRENCIES.flatMap((currency) => {
    const matching = items.filter((row) => row.currency === currency);
    return matching.length
      ? [{ currency, amount_minor: matching.reduce((sum, row) => sum + row.amount_minor, 0) }]
      : [];
  });
}
