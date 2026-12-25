import type { CoverCrop } from '@aera/core/page';

export type Point = { x: number; y: number };
type Size = { width: number; height: number };

const clamp = (value: number, min = 0, max = 100) => Math.min(max, Math.max(min, value));

/** object-fit und Zoom benutzen denselben Anker. So bleiben auch an den Rändern alle Pixel bedeckt. */
export function coverStyle(crop?: CoverCrop) {
  if (!crop) return;
  const anchor = `${crop.x}% ${crop.y}%`;
  return {
    objectPosition: anchor,
    transformOrigin: anchor,
    transform: `scale(${crop.zoom / 100})`,
  };
}

/** Bewegung in Bildschirmpixeln. Beim Zoomen bleibt der Bildpunkt zwischen den Fingern an Ort und Stelle. */
export function moveCover(
  crop: CoverCrop,
  frame: Size,
  image: Size,
  from: Point,
  to: Point,
  zoom: number,
): CoverCrop {
  const fit = Math.max(frame.width / image.width, frame.height / image.height);
  const next = clamp(Math.round(zoom), 100, 400);
  const axis = (key: keyof Point, size: keyof Size) => {
    const full = image[size] * fit;
    const before = (full * crop.zoom) / 100 - frame[size];
    const after = (full * next) / 100 - frame[size];
    if (after < 0.01) return 50;
    const offset = (((before * crop[key]) / 100 + from[key]) * next) / crop.zoom - to[key];
    return clamp((100 * offset) / after);
  };
  return { x: axis('x', 'width'), y: axis('y', 'height'), zoom: next };
}
