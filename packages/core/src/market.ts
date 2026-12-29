import { z } from 'zod';
import { PLAN_MAX } from './ecosystem';
import { CURRENCIES, CREATOR_TYPES } from './onboarding';

const text = (min: number, max: number) =>
  z
    .string()
    .trim()
    .min(min)
    .max(max)
    .refine((s) => !s.includes('\0'));
const line = (max: number) => text(2, max).refine((s) => !s.includes('\n') && !s.includes('\r'));
const money = z.int().min(1).max(99999999);
const page = z.coerce.number().int().min(1).max(10000).default(1);
export const listing = z.strictObject({
  brand: line(80),
  months: z.int().min(1).max(12).default(1),
  exclusive: z.boolean().default(false),
  destination: z
    .url({ protocol: /^https$/ })
    .max(500)
    .refine((value) => {
      try {
        const url = new URL(value);
        return !url.username && !url.password && value.startsWith('https://') && !/\s/.test(value);
      } catch {
        return false;
      }
    })
    .nullable()
    .default(null),
  title: line(100),
  field: z.enum(CREATOR_TYPES),
  brief: text(20, 1600),
  deliverables: text(5, 650),
  rights: text(3, 450),
  budget: money,
  currency: z.enum(CURRENCIES),
  deadline: z.iso.date().refine((s) => s >= '2000-01-01' && s < '2200-01-01'),
});
export const boardQuery = z.union([
  z.strictObject({ id: z.uuid() }),
  z
    .strictObject({
      q: text(0, 80).default(''),
      field: z.enum(CREATOR_TYPES).optional(),
      currency: z.enum(CURRENCIES).optional(),
      minimum: z.coerce.number().pipe(money).optional(),
      sort: z.enum(['deadline', 'budget', 'new']).default('deadline'),
      page,
    })
    .refine((v) => !v.minimum || !!v.currency),
]);
export const deskQuery = z.strictObject({
  campaign: z.uuid().optional(),
  thread: z.uuid().optional(),
  page,
  tab: z.enum(['brand', 'creator', 'review']).default('brand'),
});
const id = z.uuid(),
  revision = z.int().positive().max(2147483646);
const target = { campaign: id };
const proposal = { ...target, proposal: id, revision };
export const marketAction = z.discriminatedUnion('action', [
  z.strictObject({
    action: z.literal('save'),
    prior: z.strictObject({ id, revision }).nullable(),
    data: listing,
  }),
  z.strictObject({ ...target, revision, action: z.literal('publish'), authorized: z.literal(true) }),
  z.strictObject({ ...target, revision, action: z.enum(['delete', 'close', 'archive']) }),
  z.strictObject({
    ...target,
    action: z.literal('apply'),
    accept_terms: z.literal(true).optional(),
    package_id: id,
    amount: money,
    days: z.int().min(1).max(30),
    package_title: text(1, 300),
    pitch: text(20, 1200),
  }),
  z.strictObject({ ...proposal, action: z.enum(['shortlist', 'select', 'decline', 'withdraw', 'read']) }),
  z.strictObject({ ...proposal, action: z.literal('link'), request: id }),
  z.strictObject({
    ...proposal,
    action: z.literal('suggestEpisode'),
    share_sales: z.boolean().optional(),
    episode: z.uuid(),
    version: revision,
  }),
  z.strictObject({
    ...proposal,
    action: z.literal('approveEpisode'),
    episode: id,
    version: revision,
  }),
  z.strictObject({ ...proposal, action: z.literal('removeEpisode'), episode: id }),
  z.strictObject({ ...proposal, action: z.literal('note'), body: text(1, 800) }),
  z.strictObject({ ...target, action: z.literal('report'), reason: text(8, 500) }),
  z.strictObject({ ...target, revision, action: z.enum(['hide', 'clear']) }),
]);
export type MarketAction = z.infer<typeof marketAction>;
export type Listing = z.infer<typeof listing>;
export type CampaignRow = Listing & {
  id: string;
  state: string;
  revision: number;
  available: number;
  count?: number;
  updated?: string;
};
export type MarketList = { items: CampaignRow[]; more: boolean };
export type Offer = { package_id: string; package_title: string; days: number; amount: number };
export type PartnerEpisode = { id: string; version: number; title: string; live: boolean; ended: boolean };
export type Placement = {
  eligible: boolean;
  options: PartnerEpisode[];
  linked:
    | (PartnerEpisode & {
        share_sales: boolean;
        proposed: string;
        approved: string | null;
        totals: {
          clicks: number | null;
          impressions: number;
          active: number;
          votes: number | null;
          saved: number | null;
          completed: number | null;
          goal: number | null;
        } | null;
      })
    | null;
};
export type Proposal = Offer & {
  placement?: Placement;
  milestones?: Milestone[];
  invoices?: SponsorInvoice[];
  sales?: SponsorSales;
  id: string;
  name: string;
  handle: string;
  state: string;
  revision: number;
  pitch: string;
  current: boolean;
  created: string;
  updated: string;
  unread: boolean;
  noteCount: number;
  lastByBrand: boolean | null;
  order: { id: string; state: string; due: string | null } | null;
  followups: { period: number; id: string; state: string; due: string | null }[];
  bookable: boolean;
  next_period: string | null;
  candidates: { id: string; date: string; state: string }[];
  notes: { from_brand: boolean; body: string; date: string }[];
};
export type CampaignDetail = {
  paid?: number;
  results?: { episodes: number; impressions: number; clicks: number };
  row: CampaignRow;
  owner: boolean;
  canApply: boolean;
  creator: boolean;
  reported: boolean;
  offers: Offer[];
  proposals: Proposal[];
};
export type MarketActivity = { brand: boolean; creator: boolean };
export type Workspace = {
  staff: boolean;
  creator: boolean;
  more: boolean;
  items: { row: CampaignRow; unread: boolean; state: string; updated: string }[];
  reports: { row: CampaignRow; reasons: string[] }[];
};
export const canDiscuss = (state: string) => ['shortlisted', 'selected'].includes(state);
export const canChoose = (state: string) => ['submitted', 'shortlisted'].includes(state);
// Anchor each period independently so 31 January + two months remains 31 March.
export function periodStart(start: Date, offset: number) {
  const next = new Date(start);
  next.setUTCDate(1);
  next.setUTCMonth(next.getUTCMonth() + offset);
  const last = new Date(next);
  last.setUTCMonth(last.getUTCMonth() + 1, 0);
  next.setUTCDate(Math.min(start.getUTCDate(), last.getUTCDate()));
  return next;
}
export const marketDate = (date = new Date()) => date.toISOString().slice(0, 10);
export function brandUrl(portal: string, id?: string) {
  const url = new URL(portal);
  if (url.pathname === '/') url.pathname = '/kampagnen';
  else url.searchParams.set('bereich', 'kampagnen');
  if (id) url.searchParams.set('id', id);
  return url;
}

export const sponsorBooking = z.strictObject({
  proposal: id,
  period: z.int().min(1).max(12),
});
export type SponsorBooking = z.infer<typeof sponsorBooking>;

export const sponsorPlan = z
  .strictObject({
    limits: z.strictObject({ CHF: money.optional(), EUR: money.optional(), USD: money.optional() }),
    currency: z.enum(CURRENCIES),
    parts: z.int().min(1).max(99),
    packages: z
      .array(z.strictObject({ id: id.toLowerCase(), currency: z.enum(CURRENCIES) }))
      .max(PLAN_MAX)
      .refine((rows) => new Set(rows.map((x) => x.id)).size === rows.length),
  })
  .refine((x) => x.packages.length > 0 || Object.keys(x.limits).length > 0);
export const planChange = z.strictObject({
  revision: z.int().min(0).max(2147483646),
  plan: sponsorPlan.nullable(),
});
export type SponsorPlan = z.infer<typeof sponsorPlan>;
export type PlanSnapshot = z.infer<typeof planChange>;

export const milestoneChange = z.discriminatedUnion('action', [
  z.strictObject({
    action: z.literal('add'),
    proposal: id,
    day: z.iso.date().refine((s) => s >= '2000-01-01' && s < '2200-01-01'),
    title: text(1, 120).refine((t) => !/[\r\n]/.test(t)),
  }),
  z.strictObject({ action: z.literal('set'), proposal: id, id, revision, done: z.boolean() }),
  z.strictObject({ action: z.literal('remove'), proposal: id, id, revision }),
]);
export type MilestoneChange = z.infer<typeof milestoneChange>;
export type Milestone = {
  id: string;
  day: string;
  title: string;
  creator_side: boolean;
  done: boolean;
  revision: number;
};
export type SponsorInvoice = {
  period: number;
  start: string;
  paid: number;
  refunded: number;
  paid_at: string | null;
  status: 'paid' | 'refund' | 'partial' | 'unpaid' | 'disputed';
  request: string | null;
  due: string | null;
};
export type SponsorSales = { currency: string; count: number; amount: number }[];
