/** Regeln des Finanzierungsziels (E-11), gemeinsam für API und Web. */
export const GOAL_TITLE_MAX = 80;
export const GOAL_TEXT_MAX = 600;
/** Höchstes Ziel: knapp eine Million, so viel fasst auch das Eingabefeld. */
export const GOAL_TARGET_MAX = 99_999_900;
export const GOAL_TARGET_MIN = 1000;
export const GOALS_MAX = 100;

/** Was zum Ziel zählt: nur Trinkgeld oder jede Zahlung der Fans. */
export const GOAL_COUNTS = ['tips', 'all'] as const;
export type GoalCounts = (typeof GOAL_COUNTS)[number];

/** Beendet ist ein Ziel, wenn seine Zeit um ist oder der Creator es schliesst. */
export const goalState = (
  { ends_at, closed_at }: { ends_at: Date | null; closed_at: Date | null },
  now = new Date(),
): 'running' | 'ended' => (closed_at || (ends_at && ends_at <= now) ? 'ended' : 'running');

/** Ganze Prozent, abgerundet: 100 steht erst da, wenn das Ziel wirklich erreicht ist. */
export const goalPercent = ({ raised_minor, target_minor }: { raised_minor: number; target_minor: number }) =>
  Math.floor((raised_minor * 100) / target_minor);
