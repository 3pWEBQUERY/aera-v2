import { expect, it } from 'vitest';
import { captionLines, editLines, lineView, moveBounds, type Word } from './highlights';

/** Jedes Wort dauert 300 ms, danach folgen 100 ms Pause. */
const speak = (text: string, start = 0): Word[] =>
  text.split(' ').map((word, i) => ({ from: start + i * 400, to: start + i * 400 + 300, text: word }));
const texts = (words: Word[]) => captionLines(words).map((line) => lineView(line).text);

it('teilt Untertitel in kurze Zeilen', () => {
  expect(texts(speak('Das ist gut. Und jetzt kommt der beste Teil'))).toEqual([
    'Das ist gut.',
    'Und jetzt kommt der',
    'beste Teil',
  ]);
  expect(texts([...speak('Eins zwei'), ...speak('drei', 3000)])).toEqual(['Eins zwei', 'drei']);
  expect(texts(speak('Donaudampfschifffahrtsgesellschaft fährt'))).toHaveLength(2);
  expect(captionLines([])).toEqual([]);
});

it('ändert Zeilen, ohne die Zeiten zu verlieren', () => {
  const words = speak('Ich heisse Mira Wale. Und du?');
  // Ein gleich langes Ergebnis behält die Zeit jedes Wortes.
  expect(editLines(words, ['Ich heisse Mira Vale.', 'Und du?'])).toEqual(
    words.map((word) => (word.text === 'Wale.' ? { ...word, text: 'Vale.' } : word)),
  );
  // Sonst teilen sich die neuen Wörter die Zeit der Zeile.
  expect(editLines(words, ['Ich bin Mira', 'Und du?'])!.slice(0, 3)).toEqual([
    { from: 0, to: 450, text: 'Ich' },
    { from: 450, to: 900, text: 'bin' },
    { from: 900, to: 1500, text: 'Mira' },
  ]);
  expect(editLines(words, ['', 'Und du?'])).toEqual(words.slice(4));
  expect(editLines(words, ['Nur eine'])).toBeNull();
});

it('behält Korrekturen beim Verschieben der Grenzen', () => {
  const all = speak('a b c d e f');
  const clip = {
    starts_at_ms: 800,
    ends_at_ms: 1600,
    words: [
      { ...all[2]!, text: 'C' },
      { ...all[3]!, text: 'D' },
    ],
  };
  const move = (from: number, to: number) =>
    moveBounds(all, clip, from, to)
      .map((word) => word.text)
      .join('');
  expect(move(400, 2000)).toBe('bCDe');
  expect(move(1200, 2400)).toBe('Def');
  expect(move(0, 800)).toBe('ab');
  expect(move(1600, 2400)).toBe('ef');
});
