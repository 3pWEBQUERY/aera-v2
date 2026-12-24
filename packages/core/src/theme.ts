/** Farben und Schriften der Creator-Seite (S-4), die API und Web gemeinsam nutzen. */

/** Schriften zur Wahl. «system» ist die Schrift von Ovateo. Aussehen in apps/web/app/design.css. */
export const PAGE_FONTS = ['system', 'fraunces', 'newsreader', 'grotesk', 'nunito', 'archivo'] as const;
export type PageFont = (typeof PAGE_FONTS)[number];

/** Hell und dunkel: wie es die Besucher eingestellt haben, oder fest. */
export const PAGE_MODES = ['auto', 'light', 'dark'] as const;
export type PageMode = (typeof PAGE_MODES)[number];

const channels = (hex: string) =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
const luminance = (hex: string) => {
  const [r, g, b] = channels(hex).map((value) => {
    const v = value / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
/** Kontrast nach WCAG, von 1 bis 21. */
export function contrast(a: string, b: string) {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y) as [number, number];
  return (high + 0.05) / (low + 0.05);
}
/** So viel verlangt WCAG AA für Text. */
export const MIN_CONTRAST = 4.5;

const LIGHT = '#ffffff';
const DARK = '#0f1115';
/** Schrift, die auf dieser Farbe lesbar ist. Auf mittleren Tönen reicht dafür nur reines Schwarz. */
export function textOn(color: string) {
  const best = contrast(color, LIGHT) >= contrast(color, DARK) ? LIGHT : DARK;
  return contrast(color, best) >= MIN_CONTRAST ? best : '#000000';
}

/** Mischt `part` (0 bis 1) der ersten Farbe in die zweite. */
export function mix(color: string, into: string, part: number) {
  const [a, b] = [channels(color), channels(into)];
  return `#${a
    .map((v, i) =>
      Math.round(v * part + b[i]! * (1 - part))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
}

/**
 * Leitet aus Hintergrund und Schrift alle Töne der Seite ab. Text bleibt auf jeder Fläche lesbar: Reicht der Kontrast
 * nicht, rückt die Fläche näher an den Hintergrund und der Text näher an die volle Schriftfarbe.
 */
export function palette(background: string, text: string) {
  const area = (part: number) => {
    for (let p = part; p > 0; p -= 0.01) {
      const color = mix(text, background, p);
      if (contrast(text, color) >= MIN_CONTRAST) return color;
    }
    return background;
  };
  const press = area(0.1);
  const shade = (part: number) => {
    for (let p = part; p < 1; p += 0.02) {
      const color = mix(text, background, p);
      if (contrast(color, press) >= MIN_CONTRAST) return color;
    }
    return text;
  };
  return {
    dark: luminance(background) < luminance(text),
    canvas: background,
    surface: area(0.04),
    hover: area(0.06),
    press,
    text,
    body: shade(0.82),
    secondary: shade(0.62),
    line: mix(text, background, 0.14),
    control: mix(text, background, 0.26),
  };
}

/** Flächen der Dialoge, hell und dunkel: --raised in apps/web/app/globals.css. */
const RAISED = { light: '#ffffff', dark: '#1f2127' };
/** Verlangt WCAG AA für Zeichen und Rahmen, etwa ein angekreuztes Kästchen. */
export const MIN_CONTRAST_SHAPE = 3;

/** Farbe des Creators als Akzent auf der Fläche eines Dialogs. Reicht der Kontrast nicht, rückt sie zur Schrift hin. */
export function accentOn(color: string, mode: keyof typeof RAISED) {
  const area = RAISED[mode];
  const text = textOn(area);
  const soft = mix(color, area, mode === 'light' ? 0.12 : 0.26);
  const shade = (on: string, least: number) => {
    for (let part = 0; part < 1; part += 0.04) {
      const tone = mix(text, color, part);
      if (contrast(tone, on) >= least) return tone;
    }
    return text;
  };
  const accent = shade(area, MIN_CONTRAST_SHAPE);
  // Fast weisse und fast schwarze Farben gäben eine Fläche, die man nicht sieht.
  const seen = contrast(soft, area) >= 1.1 ? soft : mix(accent, area, 0.16);
  return { accent, soft: seen, text: shade(seen, MIN_CONTRAST) };
}
