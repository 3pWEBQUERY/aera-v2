import { palette, textOn } from '@aera/core/theme';
import type { Theme } from './types';

/** CSS-Werte zur Farbe des Creators. */
export const brandColors = (color: string) =>
  ({ '--brand': color, '--on-brand': textOn(color) }) as React.CSSProperties;

/** Klassen und CSS-Werte einer Creator-Seite: Ansicht, Schrift, hell oder dunkel und Farben (S-4). */
export function pageLook(theme: Theme): { className: string; style: React.CSSProperties } {
  const classes = ['cpage', `layout-${theme.layout}`, `font-${theme.font}`];
  const style = brandColors(theme.accent_color);
  if (theme.background_color) {
    const { dark, ...tones } = palette(
      theme.background_color,
      theme.text_color ?? textOn(theme.background_color),
    );
    classes.push(dark ? 'scheme-dark' : 'scheme-light');
    Object.assign(style, Object.fromEntries(Object.entries(tones).map(([name, v]) => [`--${name}`, v])), {
      // Die geteilte Ansicht hat keine eigenen Flächen für Karten; ihr Grund ist der Hintergrund selbst.
      ...(theme.layout === 'split' && { '--surface': tones.canvas }),
      '--faint': tones.secondary,
      '--rule': tones.line,
    });
  } else if (theme.mode !== 'auto') classes.push(`scheme-${theme.mode}`);
  return { className: classes.join(' '), style };
}
