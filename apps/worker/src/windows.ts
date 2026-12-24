import type { Word } from '@aera/core/highlights';

export const SAMPLE_RATE = 16_000;
/** So viel Ton hört das Modell auf einmal. */
export const WINDOW = 30 * SAMPLE_RATE;
/** Am Ende eines Stücks sucht `quietCut` in diesem Bereich eine Pause. */
const SEARCH = 10 * SAMPLE_RATE;
const FRAME = SAMPLE_RATE / 5;
const STEP = SAMPLE_RATE / 20;

/** Leiseste Stelle gegen Ende des Stücks. Mitten im Wort geschnitten, ginge es auf beiden Seiten verloren. */
export function quietCut(samples: Float32Array) {
  let best = samples.length;
  let least = Infinity;
  for (let start = samples.length - SEARCH; start + FRAME <= samples.length; start += STEP) {
    let sum = 0;
    for (let i = start; i < start + FRAME; i++) sum += samples[i]! ** 2;
    // Bei gleicher Stille die spätere Stelle: So bleiben die Stücke lang.
    if (sum <= least) {
      least = sum;
      best = start + FRAME / 2;
    }
  }
  return best;
}

/** Was das Modell zu einem Stück liefert: Silben, ihr Beginn und ihre Dauer in Sekunden. */
export interface Tokens {
  tokens: string[];
  timestamps: number[];
  durations?: number[];
}

/** Setzt Silben zu Wörtern zusammen. Ein neues Wort beginnt mit einem Leerzeichen, Satzzeichen hängen am Wort davor. */
export function toWords({ tokens, timestamps, durations }: Tokens, offsetMs: number): Word[] {
  const words: Word[] = [];
  tokens.forEach((token, i) => {
    const from = Math.round(offsetMs + timestamps[i]! * 1000);
    const to = Math.round(from + (durations?.[i] ?? 0.16) * 1000);
    const text = token.trim();
    const last = words.at(-1);
    // Vor Zahlen fehlt das Leerzeichen manchmal: «der116».
    const glued = last && /^\d/.test(text) && /\p{L}[.,!?:]?$/u.test(last.text);
    if (!last || glued || (/^\s/.test(token) && text)) {
      if (text) words.push({ from, to, text });
    } else if (text) {
      last.text += text;
      // Ein Satzzeichen trägt oft die Pause danach und verlängerte das Wort sonst.
      if (/[\p{L}\p{N}]/u.test(text)) last.to = to;
    }
  });
  return words;
}
