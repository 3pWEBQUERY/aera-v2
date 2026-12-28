import { accentOn, palette, textOn } from '@aera/core/theme';
import type { PublicPage, Theme } from './types';

/** CSS-Werte zur Farbe des Creators. */
export const brandColors = (color: string) =>
  ({ '--brand': color, '--on-brand': textOn(color) }) as React.CSSProperties;

/** Die Kasse liegt über der Seite, ausserhalb ihrer Farben. So trägt sie statt des Blaus von Ovateo die des Creators. */
export function accentColors(color: string) {
  const [light, dark] = [accentOn(color, 'light'), accentOn(color, 'dark')];
  return {
    '--accent': `light-dark(${light.accent}, ${dark.accent})`,
    '--accent-soft': `light-dark(${light.soft}, ${dark.soft})`,
    '--accent-text': `light-dark(${light.text}, ${dark.text})`,
  } as React.CSSProperties;
}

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

export function websiteTheme(page: PublicPage) {
  if (!page.website) return page;
  const { style, article } = page.website.site;
  const theme = { ...page.theme, post_display: { ...page.theme.post_display } };
  theme.background_color = style.bg;
  theme.text_color = style.ink;
  theme.accent_color = style.color;
  theme.font = style.font === 'news' ? 'newsreader' : style.font === 'sans' ? 'system' : style.font;
  // Die Kachel bleibt gleich. Der Slider ändert nur die Anordnung auf der individuellen Website.
  if (article?.list) theme.post_display.view = article.list === 'list' ? 'list' : 'grid';
  return { ...page, theme };
}
