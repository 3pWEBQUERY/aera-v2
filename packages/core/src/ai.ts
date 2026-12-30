export const AI_DEFAULT_MODEL = 'gpt-6.3-astra';
export const AI_FEATURES = ['drafts', 'highlights', 'astra'] as const;
export type AiFeature = (typeof AI_FEATURES)[number];
export type AiSettings = {
  feature: AiFeature;
  model: string;
  enabled: boolean;
  dailyLimit: number | null;
  revision: number;
  updatedAt: string | null;
};
export type AiUsage = {
  day: string;
  feature: AiFeature;
  model: string;
  requests: number;
  succeeded: number;
  failed: number;
  measured: number;
  /** Anfragen mit bekanntem Tarif. Währungsbeträge sind Milliardstel als Dezimalstrings. */
  priced: number;
  usdNano: string | null;
  chfNano: string | null;
  fxDay: string | null;
  chfPerUsd: number | null;
  input: number;
  cached: number;
  output: number;
  reasoning: number;
};
export type AiReport = {
  today: string;
  days: number;
  keyConfigured: boolean;
  models: string[];
  catalogAvailable: boolean;
  settings: AiSettings[];
  usage: AiUsage[];
};
