import { expect, it } from 'vitest';
import { speakable } from './stream';

it('bereitet Nachrichten zum Vorlesen auf', () => {
  expect(speakable('Schau  https://example.com/a?b=1 an 🎉')).toBe('Schau Link an');
  expect(speakable('Jaaaaaaaaaa!!!!!!!!')).toBe('Jaaa!!!');
  expect(speakable('Zeile eins\nZeile zwei')).toBe('Zeile eins Zeile zwei');
  expect(speakable('100 Franken')).toBe('100 Franken');
  expect(speakable('👩‍🚀🎉')).toBe('');
});
