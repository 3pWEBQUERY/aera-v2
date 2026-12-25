import { IMAGE_MAX_BYTES } from '@aera/core/onboarding';

/**
 * Nur die Bildpunkte hochladen. Das SVG bleibt in einem isolierten Bild im Browser, sein Markup
 * landet weder in der Seite noch im öffentlichen Speicher. Die Transparenz dient später als Farbmaske.
 */
export async function svgLogo(file: File): Promise<File> {
  if (file.size > IMAGE_MAX_BYTES) throw new Error('size');
  const source = await file.text();
  if (/<!ENTITY/i.test(source)) throw new Error('entity');
  const doc = new DOMParser().parseFromString(source, 'image/svg+xml');
  const root = doc.documentElement;
  if (!(root instanceof SVGSVGElement) || doc.querySelector('parsererror, script, foreignObject')) {
    throw new Error('svg');
  }
  // Auch Dateien mit einer viewBox ohne feste Breite und Höhe behalten ihr Seitenverhältnis.
  const box = root.viewBox.baseVal;
  const width = box.width || root.width.baseVal.value;
  const height = box.height || root.height.baseVal.value;
  if (!(width > 0 && height > 0)) throw new Error('dimensions');
  if (!box.width || !box.height) root.setAttribute('viewBox', `0 0 ${width} ${height}`);
  const scale = 1600 / Math.max(width, height);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  root.setAttribute('width', String(canvas.width));
  root.setAttribute('height', String(canvas.height));
  const blob = new Blob([new XMLSerializer().serializeToString(root)], { type: 'image/svg+xml' });
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
    const png = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!png) throw new Error('png');
    return new File([png], 'logo.png', { type: 'image/png' });
  } finally {
    URL.revokeObjectURL(url);
  }
}
