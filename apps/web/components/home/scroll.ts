/** Wie weit eine Szene gescrollt ist, als Zahl von 0 bis 1. */
type Box = Pick<DOMRect, 'top' | 'height'>;

const clamp = (value: number) => Math.min(1, Math.max(0, value));

/**
 * Festgehaltene Szene: ein hoher Kasten, dessen Bühne oben am Fenster klebt. 0, solange sein oberer Rand das
 * Fenster nicht erreicht hat; 1, sobald sein unterer Rand unten ankommt.
 */
export function pinProgress(box: Box, viewport: number) {
  const distance = box.height - viewport;
  return distance <= 0 ? 0 : clamp(-box.top / distance);
}

/** Kasten, der durchs Fenster wandert: 0 unterhalb von `from`, 1 oberhalb von `to` (Anteile der Fensterhöhe). */
export const crossProgress = (box: Box, viewport: number, from: number, to: number) =>
  clamp((from * viewport - box.top) / ((from - to) * viewport));

/** Langsam an beiden Enden (kubisch). */
export function easeInOut(value: number) {
  const k = clamp(value);
  return k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2;
}

/** Anteil von `value` zwischen `start` und `end`. */
export const between = (value: number, start: number, end: number) => clamp((value - start) / (end - start));
