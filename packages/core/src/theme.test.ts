import { describe, expect, it } from 'vitest';
import { contrast, MIN_CONTRAST, palette, textOn } from './theme';

const COLORS = Array.from({ length: 6 ** 3 }, (_, i) =>
  [i % 6, Math.floor(i / 6) % 6, Math.floor(i / 36)].map((v) => (v * 51).toString(16).padStart(2, '0')),
).map((parts) => `#${parts.join('')}`);

describe('Farben der Seite', () => {
  it('misst den Kontrast wie WCAG', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21);
    expect(contrast('#777777', '#ffffff')).toBeCloseTo(4.48, 2);
  });

  it('findet zu jeder Farbe eine lesbare Schrift', () => {
    for (const color of [...COLORS, '#757575', '#767676', '#777777'])
      expect(contrast(color, textOn(color)), color).toBeGreaterThanOrEqual(MIN_CONTRAST);
  });

  it('hält jeden Text auf jeder Fläche lesbar', () => {
    for (const color of COLORS) {
      const tones = palette(color, textOn(color));
      for (const text of [tones.text, tones.body, tones.secondary])
        for (const area of [tones.canvas, tones.surface, tones.hover, tones.press])
          expect(contrast(text, area), `${text} auf ${area}`).toBeGreaterThanOrEqual(MIN_CONTRAST);
    }
  });

  it('erkennt dunkle Seiten', () => {
    expect(palette('#101418', '#ffffff').dark).toBe(true);
    expect(palette('#fdf6e3', '#1c1a17').dark).toBe(false);
  });
});
