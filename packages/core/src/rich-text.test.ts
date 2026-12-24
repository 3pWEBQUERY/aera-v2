import { describe, expect, it } from 'vitest';
import { richContent, textBlocks, textLines, teaserOf } from './rich-text';

it('kürzt Leerraum am Rand und rückt die Auszeichnungen nach', () => {
  expect(
    richContent.paragraph.parse({
      text: '  Hallo Welt \n',
      styles: [
        { type: 'bold', from: 0, to: 7 },
        { type: 'italic', from: 12, to: 14 },
      ],
    }),
  ).toEqual({ text: 'Hallo Welt', styles: [{ type: 'bold', from: 0, to: 5 }] });
  expect(richContent.paragraph.parse({ text: 'Alt' })).toEqual({ text: 'Alt' });
});

it('lehnt leeren Text, fremde Felder und gefährliche Adressen ab', () => {
  const link = (href: string) =>
    richContent.paragraph.safeParse({ text: 'x', styles: [{ type: 'link', from: 0, to: 1, href }] }).success;
  expect(link('https://aera.example')).toBe(true);
  expect(link('javascript:alert(1)')).toBe(false);
  expect(link('data:text/html,x')).toBe(false);
  expect(richContent.paragraph.safeParse({ text: ' \n ' }).success).toBe(false);
  expect(richContent.heading.safeParse({ text: 'x', level: 1 }).success).toBe(false);
  expect(richContent.quote.safeParse({ text: 'x', html: '<b>' }).success).toBe(false);
});

it('teilt den Text in Zeilen und gleich ausgezeichnete Stücke', () => {
  expect(
    textLines({
      text: 'eins zwei\ndrei',
      styles: [
        { type: 'bold', from: 5, to: 12 },
        { type: 'link', from: 7, to: 9, href: 'https://a.ch/' },
      ],
    }),
  ).toEqual([
    [{ text: 'eins ' }, { text: 'zw', bold: true }, { text: 'ei', bold: true, href: 'https://a.ch/' }],
    [{ text: 'dr', bold: true }, { text: 'ei' }],
  ]);
  expect(textLines({ text: 'a\n\nb' })).toEqual([[{ text: 'a' }], [], [{ text: 'b' }]]);
});

it('liest ältere Bausteine und lässt die Marken weg', () => {
  expect(
    textBlocks([
      { kind: 'paragraph', content: { text: 'Alt' } },
      { kind: 'paywall_start', content: {} },
      { kind: 'unbekannt', content: { text: 'x' } },
    ]),
  ).toEqual([
    { kind: 'paragraph', content: { text: 'Alt' } },
    { kind: 'paragraph', content: { text: 'x' } },
  ]);
});

describe('teaserOf', () => {
  const p = (text: string, more = {}) => ({ kind: 'paragraph', content: { text, ...more } });
  it('kürzt an einer Wortgrenze und nennt die Länge des Rests', () => {
    const { shown, hidden } = teaserOf(
      [p('Eins zwei'), p('Drei vier fünf sechs'), p('Sieben acht neun')],
      16,
    );
    expect(shown.map((b) => b.content.text)).toEqual(['Eins zwei', 'Drei…']);
    expect(hidden).toEqual([13, 16]);
  });
  it('gibt höchstens die Hälfte frei', () => {
    expect(teaserOf([p('Kurzer Text')], 280).shown[0]!.content.text).toBe('Kurze…');
  });
  it('schneidet Auszeichnungen mit ab', () => {
    const [block] = teaserOf(
      [
        p('Eins zwei drei vier', {
          styles: [
            { type: 'bold', from: 0, to: 19 },
            { type: 'italic', from: 15, to: 19 },
          ],
        }),
      ],
      9,
    ).shown;
    expect(block!.content).toEqual({ text: 'Eins zwei…', styles: [{ type: 'bold', from: 0, to: 9 }] });
  });
  it('zeigt ohne Länge nichts', () => {
    expect(teaserOf([p('Eins'), p('Zwei')], 0)).toEqual({ shown: [], hidden: [4, 4] });
  });
});
