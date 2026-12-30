import { z } from 'zod';
import { PAGE_LOCALES } from './translation';

export const DRAFT_KINDS = ['post', 'offer', 'campaign', 'message', 'pitch'] as const;
export const DRAFT_TONES = ['warm', 'short', 'formal'] as const;
export const BRIEF_MAX = 1200;
export const DRAFT_MAX = 1800;
export const draftInput = z.strictObject({
  kind: z.enum(DRAFT_KINDS),
  tone: z.enum(DRAFT_TONES),
  locale: z.enum(PAGE_LOCALES),
  brief: z
    .string()
    .trim()
    .min(3)
    .max(BRIEF_MAX)
    .refine((s) => !s.includes('\0')),
  consent: z.literal(true),
});
export type DraftInput = z.infer<typeof draftInput>;
export interface Forecast {
  currency: string;
  /** Acht vollständige Siebentagesblöcke, ältester zuerst. Auch Wochen ohne Umsatz zählen. */
  weeks_minor: number[];
  payments: number;
  estimate_minor: number | null;
}
export interface AssistantReport {
  today: string;
  live: boolean;
  ai: boolean;
  visits: number;
  buyers: number;
  forecasts: Forecast[];
}

export type AstraStep = { title: string; detail: string; href: string };
export type AstraTurn = {
  id: string;
  prompt: string;
  source: 'voice' | 'text';
  answer: string;
  state: 'answered' | 'pending' | 'running' | 'done' | 'failed' | 'cancelled';
  createdAt: string;
  completed: number;
  steps: AstraStep[];
};
export type AstraHistory = { available: boolean; model: string; turns: AstraTurn[] };
