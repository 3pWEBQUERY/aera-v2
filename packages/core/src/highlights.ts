import { z } from 'zod';

/** Kürzer lohnt sich die Suche nicht: Das Video ist dann selbst schon ein Clip. */
export const HIGHLIGHT_SOURCE_MIN_MS = 60_000;
export const HIGHLIGHT_CLIPS_MAX = 10;
export const CLIP_MIN_MS = 5_000;
export const CLIP_MAX_MS = 90_000;
export const CLIP_TITLE_MAX = 100;
export const CLIP_TEXT_MAX = 2200;
export const CAPTION_LINE_MAX = 80;
/** Den Personen folgen, fester Ausschnitt oder das ganze Bild. */
export const FRAMINGS = ['follow', 'fill', 'fit'] as const;
export type Framing = (typeof FRAMINGS)[number];
/** Grösse der fertigen Clips. */
export const CLIP_WIDTH = 1080;
export const CLIP_HEIGHT = 1920;

/** Steht in Redis, solange der Worker Highlights suchen kann: Schlüssel und Sprachmodell sind eingerichtet. */
export const HIGHLIGHTS_READY_KEY = 'highlights:bereit';

/** Ein gesprochenes Wort, Zeiten im ganzen Video in Millisekunden. */
export const wordSchema = z.object({ from: z.number().int(), to: z.number().int(), text: z.string() });
export type Word = z.infer<typeof wordSchema>;
export const wordsSchema = z.array(wordSchema);

export const clipKey = (clipId: string, revision: number) => `highlights/${clipId}/${revision}.mp4`;

/** Zeile der Untertitel: so viele Wörter, wie auf einmal zu sehen sind. */
export interface CaptionLine {
  starts_at_ms: number;
  ends_at_ms: number;
  text: string;
}

const LINE_WORDS = 4;
const LINE_CHARS = 22;
/** Nach einer solchen Pause beginnt eine neue Zeile. */
const LINE_PAUSE_MS = 600;
const endsSentence = (word: Word) => /[.!?…]["»”']?$/.test(word.text);

/** Teilt die Wörter in kurze Zeilen, die sich auf dem Handy im Vorbeigehen lesen lassen. */
export function captionLines(words: Word[]): Word[][] {
  const lines: Word[][] = [];
  let chars = 0;
  for (const word of words) {
    const line = lines.at(-1);
    const last = line?.at(-1);
    if (
      line &&
      last &&
      line.length < LINE_WORDS &&
      chars + 1 + word.text.length <= LINE_CHARS &&
      word.from - last.to < LINE_PAUSE_MS &&
      !endsSentence(last)
    ) {
      line.push(word);
      chars += 1 + word.text.length;
    } else {
      lines.push([word]);
      chars = word.text.length;
    }
  }
  return lines;
}

export const lineView = (line: Word[]): CaptionLine => ({
  starts_at_ms: line[0]!.from,
  ends_at_ms: line.at(-1)!.to,
  text: line.map((word) => word.text).join(' '),
});

/**
 * Übernimmt geänderte Zeilen. Die Zeit einer Zeile bleibt; ihre neuen Wörter teilen sie nach ihrer Länge auf. Eine leere
 * Zeile fällt weg. Null, wenn die Zahl der Zeilen nicht mehr stimmt.
 */
export function editLines(words: Word[], texts: string[]): Word[] | null {
  const lines = captionLines(words);
  if (lines.length !== texts.length) return null;
  return lines.flatMap((line, i) => {
    const next = texts[i]!.split(/\s+/).filter(Boolean);
    if (next.join(' ') === lineView(line).text) return line;
    if (next.length === line.length) return line.map((word, j) => ({ ...word, text: next[j]! }));
    const { starts_at_ms, ends_at_ms } = lineView(line);
    const all = next.reduce((sum, text) => sum + text.length, 0);
    let done = 0;
    return next.map((text) => {
      const at = (chars: number) => Math.round(starts_at_ms + ((ends_at_ms - starts_at_ms) * chars) / all);
      const from = at(done);
      done += text.length;
      return { from, to: at(done), text };
    });
  });
}

const within = (word: Word, from: number, to: number) => {
  const middle = (word.from + word.to) / 2;
  return middle >= from && middle < to;
};
export const wordsBetween = (words: Word[], from: number, to: number) =>
  words.filter((word) => within(word, from, to));

/** Wörter nach einer Verschiebung der Grenzen: Was schon im Clip war, behält seine Korrekturen. */
export function moveBounds(
  all: Word[],
  clip: { starts_at_ms: number; ends_at_ms: number; words: Word[] },
  from: number,
  to: number,
) {
  return [
    ...wordsBetween(all, from, Math.min(to, clip.starts_at_ms)),
    ...wordsBetween(clip.words, from, to),
    ...wordsBetween(all, Math.max(from, clip.ends_at_ms), to),
  ];
}
