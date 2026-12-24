import { z } from 'zod';
import { FORUM_TEXT_MAX } from './forum';
import { isMark, POST_TEXT_MAX } from './page';

/**
 * Formatierter Text eines Beitrags. Jeder Baustein trägt seinen reinen Text in `text`, die Auszeichnungen stehen
 * daneben mit Anfang und Ende. So bleiben Suche, Platzhalterzeilen und ältere Beiträge ohne Auszeichnung gleich, und
 * nirgends liegt HTML. In Listen ist jede Zeile ein Punkt.
 */
const range = { from: z.int().min(0), to: z.int().min(1) };
const styles = [
  z.strictObject({ type: z.literal('bold'), ...range }),
  z.strictObject({ type: z.literal('italic'), ...range }),
  z.strictObject({ type: z.literal('strike'), ...range }),
  z.strictObject({ type: z.literal('link'), ...range, href: z.url({ protocol: /^https?$/ }).max(2000) }),
] as const;
const style = z.discriminatedUnion('type', styles);
/** Im Forum kommen Code, Spoiler und Erwähnungen dazu (FO-11). */
const forumStyle = z.discriminatedUnion('type', [
  ...styles,
  z.strictObject({ type: z.literal('code'), ...range }),
  z.strictObject({ type: z.literal('spoiler'), ...range }),
  z.strictObject({ type: z.literal('mention'), ...range, user_id: z.uuid() }),
]);
export type TextStyle = z.infer<typeof forumStyle>;

interface Styled {
  text: string;
  styles?: TextStyle[];
}
/** Leerraum am Rand fällt weg; die Auszeichnungen rücken mit. */
export function trimText<T extends Styled>({ styles, ...content }: T) {
  const start = content.text.length - content.text.trimStart().length;
  const text = content.text.trim();
  const kept = (styles ?? [])
    .map((s) => ({ ...s, from: Math.max(0, s.from - start), to: Math.min(text.length, s.to - start) }))
    .filter((s) => s.from < s.to);
  return { ...content, text, ...(kept.length && { styles: kept }) };
}
const contents = <T extends z.ZodType<TextStyle>>(style: T, max: number) => {
  const styled = {
    text: z.string().max(max).regex(/\S/),
    styles: z.array(style).max(2000).optional(),
  };
  return {
    paragraph: z.strictObject(styled).transform(trimText),
    quote: z.strictObject(styled).transform(trimText),
    heading: z.strictObject({ ...styled, level: z.literal([2, 3]) }).transform(trimText),
    list: z.strictObject({ ...styled, ordered: z.boolean() }).transform(trimText),
  };
};
export const richContent = contents(style, POST_TEXT_MAX);
export const forumContent = {
  ...contents(forumStyle, FORUM_TEXT_MAX),
  // Einrückungen gehören zum Code, darum fällt nur der Leerraum am Ende weg.
  code: z.strictObject({
    text: z
      .string()
      .max(FORUM_TEXT_MAX)
      .regex(/\S/)
      .transform((text) => text.trimEnd()),
  }),
};
export type TextKind = keyof typeof forumContent;
export interface TextBlock {
  kind: TextKind;
  content: Styled & { level?: 2 | 3; ordered?: boolean };
}
/** Alte und fremde Bausteine gelten als Absatz. */
export const textBlocks = (blocks: { kind: string; content: unknown }[]): TextBlock[] =>
  blocks
    .filter((block) => !isMark(block))
    .map(({ kind, content }) => ({
      kind: kind in forumContent ? (kind as TextKind) : 'paragraph',
      content: { ...(content as object), text: (content as { text?: string }).text ?? '' },
    }));

export interface Run {
  text: string;
  bold?: boolean;
  italic?: boolean;
  strike?: boolean;
  code?: boolean;
  spoiler?: boolean;
  /** Erwähnte Person. */
  mention?: string;
  href?: string;
}
/** Zerlegt den Text in Zeilen und diese in Stücke mit gleicher Auszeichnung. */
export function textLines({ text, styles = [] }: Styled): Run[][] {
  let start = 0;
  return text.split('\n').map((line) => {
    const from = start;
    const to = from + line.length;
    start = to + 1;
    const inside = (at: number) => at > from && at < to;
    const cuts = [...new Set([from, to, ...styles.flatMap((s) => [s.from, s.to]).filter(inside)])].sort(
      (a, b) => a - b,
    );
    return cuts.slice(0, -1).map((cut, i) => {
      const run: Run = { text: text.slice(cut, cuts[i + 1]) };
      for (const s of styles) {
        if (s.from > cut || s.to <= cut) continue;
        if (s.type === 'link') run.href = s.href;
        else if (s.type === 'mention') run.mention = s.user_id;
        else run[s.type] = true;
      }
      return run;
    });
  });
}

/** Kürzt an einer Wortgrenze. */
function cut({ kind, content }: TextBlock, length: number): TextBlock {
  const word = content.text.slice(0, length + 1).search(/\s\S*$/);
  const text = content.text.slice(0, word > 0 ? word : length).trimEnd();
  const styles = content.styles?.filter((s) => s.from < text.length);
  return {
    kind,
    content: trimText({
      ...content,
      text: `${text}…`,
      styles: styles?.map((s) => ({ ...s, to: Math.min(s.to, text.length) })),
    }),
  };
}

/**
 * Anriss eines Beitrags ohne Paywall-Marke (M-7): der Anfang des Textes, höchstens dessen Hälfte. `hidden` nennt die
 * Länge von allem, was gesperrt bleibt.
 */
export function teaserOf(blocks: { kind: string; content: unknown }[], length: number) {
  const texts = textBlocks(blocks);
  const total = texts.reduce((sum, block) => sum + block.content.text.length, 0);
  let left = Math.min(length, Math.floor(total / 2));
  const shown: TextBlock[] = [];
  const hidden: number[] = [];
  for (const block of texts) {
    const size = block.content.text.length;
    if (left >= size) shown.push(block);
    else {
      if (left > 0) shown.push(cut(block, left));
      hidden.push(size - left);
    }
    left = Math.max(0, left - size);
  }
  return { shown, hidden };
}
