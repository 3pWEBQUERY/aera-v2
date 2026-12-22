const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y) as [number, number];
  return (high + 0.05) / (low + 0.05);
};
const LIGHT = '#ffffff';
const DARK = '#0f1115';

/** CSS-Werte zur Farbe des Creators. Auf jeder Farbe hat die hellere oder die dunklere Schrift genug Kontrast. */
export function brandColors(color: string) {
  const on = contrast(color, LIGHT) >= contrast(color, DARK) ? LIGHT : DARK;
  return { '--brand': color, '--on-brand': on } as React.CSSProperties;
}
