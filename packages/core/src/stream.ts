import type { PageLocale } from './translation';
/** Regeln der Overlays (SW-2, E-11) und der bezahlten Nachricht im Stream (SW-3), gemeinsam für API und Web. */
export const OVERLAY_KINDS = ['recent', 'top', 'goal'] as const;
export type OverlayKind = (typeof OVERLAY_KINDS)[number];
export const OVERLAY_PERIODS = ['day', 'week', 'month', 'all'] as const;
export type OverlayPeriod = (typeof OVERLAY_PERIODS)[number];
/** Die letzten 24 Stunden, 7 oder 30 Tage. */
export const PERIOD_DAYS: Record<OverlayPeriod, number | null> = { day: 1, week: 7, month: 30, all: null };
export const OVERLAYS_MAX = 10;
export const OVERLAY_ITEMS_MAX = 10;
/** So oft fragt eine offene Quelle nach. */
export const OVERLAY_REFRESH_MS = 10_000;

export interface OverlayDesign {
  /** Fläche hinter der Liste; ohne sie steht der Text mit Schatten direkt auf dem Bild. */
  background: string | null;
  color: string;
  show_amount: boolean;
}
export const OVERLAY_DESIGN: OverlayDesign = { background: '#14161b', color: '#ffffff', show_amount: true };

export interface OverlayGoal {
  title: string;
  percent: number;
  supporters: number;
  state: 'running' | 'ended';
  /** Leer, wenn der Creator keine Beträge zeigt. */
  amounts: { raised_minor: number; target_minor: number; currency: string } | null;
}

/** Was die Quelle zeigt. Ein leerer Name steht für einen Fan ohne Namen. */
export interface OverlayShow {
  kind: OverlayKind;
  period: OverlayPeriod;
  design: OverlayDesign;
  locale: PageLocale;
  items: { name: string; amount: { amount_minor: number; currency: string } | null }[];
  /** Nur beim Overlay für das Finanzierungsziel (E-11). Ohne offenes Ziel zeigt es nichts. */
  goal: OverlayGoal | null;
}

export const OVERLAY_TOKEN_HEADER = 'x-overlay-token';
export const MODERATION_TOKEN_HEADER = 'x-moderation-token';

/** Länger als das lässt sich kein Zeichen am Stück vorlesen, ohne dass es stört. */
const REPEATS = 3;
/** Bereitet eine Nachricht zum Vorlesen auf: ohne Adressen, Emojis und endlose Wiederholungen. */
export const speakable = (text: string) =>
  text
    .replace(/(?:https?:\/\/|www\.)\S+/giu, ' Link ')
    .replace(/\p{Extended_Pictographic}|\p{Cc}|\u200d|\ufe0f/gu, ' ')
    .replace(/(.)\1{3,}/gu, (_, char: string) => char.repeat(REPEATS))
    .replace(/\s+/g, ' ')
    .trim();
