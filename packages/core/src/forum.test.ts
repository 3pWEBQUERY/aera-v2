import { expect, it } from 'vitest';
import { hasLink, matchFilter, roundState } from './forum';
import { forumContent, richContent, textLines } from './rich-text';

const filters = [
  { word: 'Casino', action: 'hold' },
  { word: 'ass', action: 'block' },
];

it('findet gefilterte Wörter am Wortanfang, auch mit Endung', () => {
  expect(matchFilter('Das beste CASINO der Welt', filters)).toBe('hold');
  expect(matchFilter('casinos und asse', filters)).toBe('block');
  expect(matchFilter('Eine Klasse für sich', filters)).toBeNull();
});

it('erkennt Links als Auszeichnung und im Text', () => {
  const block = (text: string, styles?: { type: string }[]) => [{ content: { text, styles } }];
  expect(hasLink(block('schau auf https://x.example'))).toBe(true);
  expect(hasLink(block('www.x.example'))).toBe(true);
  expect(hasLink(block('hier', [{ type: 'link' }]))).toBe(true);
  expect(hasLink(block('nur Text, z.B. so'))).toBe(false);
});

it('kennt Spoiler, Code und Erwähnungen nur im Forum', () => {
  const user_id = '019b4e4c-1111-7111-8111-111111111111';
  const styles = [
    { type: 'mention' as const, from: 0, to: 4, user_id },
    { type: 'spoiler' as const, from: 5, to: 9 },
  ];
  const content = { text: '@Lea stirbt', styles };
  expect(richContent.paragraph.safeParse(content).success).toBe(false);
  expect(textLines(forumContent.paragraph.parse(content))[0]).toEqual([
    { text: '@Lea', mention: user_id },
    { text: ' ' },
    { text: 'stir', spoiler: true },
    { text: 'bt' },
  ]);
  expect(forumContent.code.parse({ text: '  a\n    b\n\n' }).text).toBe('  a\n    b');
});

it('öffnet eine Fragerunde nur in ihrem Zeitraum', () => {
  const round = { starts_at: '2026-12-24T10:00:00Z', ends_at: '2026-12-25T10:00:00Z' };
  const at = (time: string, closed = false) => roundState(round, closed, Date.parse(time));
  expect(at('2026-12-24T09:59:59Z')).toBe('upcoming');
  expect(at('2026-12-24T10:00:00Z')).toBe('open');
  expect(at('2026-12-25T10:00:00Z')).toBe('closed');
  expect(at('2026-12-24T12:00:00Z', true)).toBe('closed');
});
