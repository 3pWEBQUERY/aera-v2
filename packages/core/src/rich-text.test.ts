import { expect, it } from 'vitest';
import { richContent, textBlocks, textLines } from './rich-text';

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
      { kind: 'code', content: { text: 'x' } },
    ]),
  ).toEqual([
    { kind: 'paragraph', content: { text: 'Alt' } },
    { kind: 'paragraph', content: { text: 'x' } },
  ]);
});
