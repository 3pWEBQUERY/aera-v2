import { cp } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { captionLines, CLIP_HEIGHT, CLIP_WIDTH, type Word } from '@aera/core/highlights';

const { resolve } = createRequire(import.meta.url);
const FONTS = {
  'Montserrat ExtraBold': '@expo-google-fonts/montserrat/800ExtraBold/Montserrat_800ExtraBold.ttf',
  // Montserrat kennt keine griechischen Buchstaben.
  'DejaVu Sans': 'dejavu-fonts-ttf/ttf/DejaVuSans-Bold.ttf',
};
/** Legt die Schriften in einen Ordner, aus dem ffmpeg sie liest. */
export async function copyFonts(folder: string) {
  for (const file of Object.values(FONTS)) await cp(resolve(file), join(folder, file.split('/').at(-1)!));
}
const fontFor = (text: string): keyof typeof FONTS =>
  /\p{Script=Greek}/u.test(text) ? 'DejaVu Sans' : 'Montserrat ExtraBold';

const time = (ms: number) => {
  const cs = Math.max(0, Math.round(ms / 10));
  const two = (value: number) => String(value).padStart(2, '0');
  return `${Math.floor(cs / 360_000)}:${two(Math.floor(cs / 6000) % 60)}:${two(Math.floor(cs / 100) % 60)}.${two(cs % 100)}`;
};
/** Geschweifte Klammern und Schrägstriche sind im Format ASS Befehle. */
const plain = (text: string) =>
  text.replaceAll('\\', '/').replaceAll('{', '(').replaceAll('}', ')').replace(/\s+/g, ' ');

/** Farben im Format ASS: Blau, Grün, Rot. */
const WHITE = '&HFFFFFF&';
const ACTIVE = '&H3DE1FF&';
/** So lange bleibt eine Zeile nach dem letzten Wort stehen, wenn nichts folgt. */
const HOLD_MS = 500;
/** Breite, die für die Untertitel frei ist. Rechts liegen bei TikTok und Reels die Knöpfe. */
const ROOM = CLIP_WIDTH - 2 * 90;
const SIZE = 104;
/** Eine sehr lange Zeile wird kleiner statt breiter als das Bild. */
const sizeFor = (text: string) => Math.max(40, Math.min(SIZE, Math.floor((ROOM * 2.4) / text.length)));

/**
 * Untertitel und Adresse der Seite als ASS. Das gesprochene Wort leuchtet. `start` ist der Beginn des Clips im Video,
 * `length` seine Dauer.
 */
export function clipOverlay(input: { words: Word[]; start: number; length: number; link: string | null }) {
  const { words, start, length, link } = input;
  const events: string[] = [];
  const say = (from: number, to: number, style: string, text: string) => {
    const [a, b] = [Math.max(0, from), Math.min(length, to)];
    if (b > a) events.push(`Dialogue: 0,${time(a)},${time(b)},${style},,0,0,0,,${text}`);
  };
  if (link) say(0, length, 'Link', plain(link));
  const lines = captionLines(words);
  lines.forEach((line, i) => {
    const next = lines[i + 1]?.[0]!.from ?? Infinity;
    const end = Math.min(next, line.at(-1)!.to + HOLD_MS);
    const all = line.map((word) => plain(word.text)).join(' ');
    const look = `{\\fn${fontFor(all)}\\fs${sizeFor(all)}}`;
    line.forEach((word, j) => {
      const text = line
        .map((w, k) => (k === j ? `{\\c${ACTIVE}}${plain(w.text)}{\\c${WHITE}}` : plain(w.text)))
        .join(' ');
      say(word.from - start, (line[j + 1]?.from ?? end) - start, 'Text', look + text);
    });
  });
  const style = (name: string, size: number, outline: number, align: number, margin: number) =>
    `Style: ${name},Montserrat ExtraBold,${size},&H00FFFFFF,&H00FFFFFF,&H00000000,&H64000000,0,0,0,0,100,100,0,0,1,${outline},2,${align},60,60,${margin},1`;
  return `[Script Info]
ScriptType: v4.00+
PlayResX: ${CLIP_WIDTH}
PlayResY: ${CLIP_HEIGHT}
WrapStyle: 0
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
${style('Text', SIZE, 7, 2, 520)}
${style('Link', 44, 4, 8, 190)}

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
${events.join('\n')}
`;
}
