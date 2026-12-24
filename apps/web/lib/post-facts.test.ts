import { expect, it } from 'vitest';
import { messages } from '../messages';
import { plainText, postFact } from './post-facts';
import type { PostView } from './types';

const text = (words: string) => [{ kind: 'paragraph', content: { text: words } }];
const media = (kind: string, more = {}) => ({ kind, duration_ms: null, ...more });
const fact = (post: Partial<Parameters<typeof postFact>[0]>) =>
  postFact({ type: 'text', blocks: [], poll: null, media: [], ...post }, messages.de, 'de');

it('nennt, was einen im Beitrag erwartet', () => {
  expect(fact({ type: 'video', media: [media('video', { duration_ms: 768_000 })] })).toBe('12:48');
  expect(fact({ type: 'image', media: [media('image'), media('image')] })).toBe('2 Bilder');
  expect(fact({ type: 'image', media: [media('image')] })).toBe('');
  expect(
    fact({ type: 'file', media: [media('file', { file_name: 'heft.pdf', size_bytes: 2_516_582 })] }),
  ).toMatch(/^PDF, 2.4 MB$/);
  expect(fact({ blocks: text('Wort '.repeat(600)) })).toBe('3 Min.');
  expect(fact({ blocks: text('Kurz.') })).toBe('');
});

it('rechnet aus dem Anfang eines gesperrten Textes keine Lesezeit', () => {
  const locked = { duration_ms: null, hidden_media_count: 0, files: [] } as unknown as PostView['locked'];
  expect(fact({ blocks: text('Wort '.repeat(600)), locked })).toBe('');
  expect(fact({ type: 'image', locked: { ...locked!, hidden_media_count: 4 } })).toBe('4 Bilder');
});

it('zeigt Verdecktes im Anfang nicht', () => {
  expect(
    plainText([
      {
        kind: 'paragraph',
        content: { text: 'Der Täter ist Kai', styles: [{ from: 14, to: 17, type: 'spoiler' }] },
      },
    ] as never),
  ).not.toContain('Kai');
});
