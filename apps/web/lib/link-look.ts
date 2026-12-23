import { backgroundText, linkSettings, type LinkSettings } from '@aera/core/link-page';
import { contrast, palette } from '@aera/core/theme';
import { pageLook } from './color';
import { imagePath } from './images';
import type { LinkLook, Theme } from './types';

/** Grund unter einem Hintergrundbild. Der Schleier macht das Bild mindestens so dunkel. */
const UNDER_IMAGE = '#202126';

/**
 * Klassen und CSS-Werte der Link-Seite. Was der Creator hier nicht wählt, folgt dem Design der ganzen Seite. `image`
 * ist das Hintergrundbild mit der Stärke des Schleiers.
 */
export function linkLook(theme: Theme, look: LinkLook) {
  const { background: own, accent_color, font, shape = 'soft', style: tiles = 'card' } = look;
  const text = own && backgroundText(own);
  // Bei einem Verlauf zählt die Seite, auf der sich die Schrift am wenigsten abhebt.
  const ground =
    own &&
    text &&
    (own.kind === 'image'
      ? UNDER_IMAGE
      : own.kind === 'color'
        ? own.color
        : contrast(own.from, text) < contrast(own.to, text)
          ? own.from
          : own.to);
  const { className, style } = pageLook({
    ...theme,
    accent_color: accent_color ?? theme.accent_color,
    font: font ?? theme.font,
    ...(ground && text && { background_color: ground, text_color: text }),
  });
  const values: Record<string, string> = {};
  if (own && ground && text) {
    values['--surface'] = palette(ground, text).surface;
    if (own.kind !== 'color')
      // Zwischentöne passen nur zu einer der beiden Farben, darum hier die volle Schriftfarbe.
      for (const name of ['--body', '--secondary', '--faint']) values[name] = text;
    if (own.kind === 'gradient') values['--ground'] = `linear-gradient(165deg, ${own.from}, ${own.to})`;
  }
  return {
    className: `${className} link-page shape-${shape} tiles-${tiles}`,
    style: { ...style, ...values } as React.CSSProperties,
    image:
      own?.kind === 'image' && own.image
        ? { src: imagePath(own.image), dim: own.dim / 100 }
        : own?.kind === 'image'
          ? { src: null, dim: 1 }
          : null,
  };
}

/** Das Aussehen, wie die API es annimmt, oder null, solange zum Beispiel das Hintergrundbild fehlt. */
export function validLook({ background, ...look }: LinkLook): LinkSettings | null {
  // Ein gelöschtes oder gesperrtes Bild nennt die API als null; dann gilt der Hintergrund der ganzen Seite.
  const gone = background?.kind === 'image' && background.image === null;
  const result = linkSettings.safeParse({
    ...look,
    background:
      background && !gone
        ? Object.fromEntries(Object.entries(background).filter(([key]) => key !== 'image'))
        : undefined,
  });
  return result.success ? result.data : null;
}
