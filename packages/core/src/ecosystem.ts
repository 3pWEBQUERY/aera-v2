import { z } from 'zod';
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
