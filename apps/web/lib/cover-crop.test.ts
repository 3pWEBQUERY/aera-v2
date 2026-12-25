import { DEFAULT_COVER_CROP } from '@aera/core/page';
import { expect, it } from 'vitest';
import { moveCover } from './cover-crop';

const square = { width: 400, height: 400 };
const portrait = { width: 400, height: 800 };
const center = { x: 200, y: 200 };

it('verschiebt das Bild um die gezogene Strecke und hält die Ränder im Rahmen', () => {
  const start = moveCover(DEFAULT_COVER_CROP, square, portrait, center, { x: 300, y: 100 }, 100);
  expect(start).toEqual({ x: 50, y: 75, zoom: 100 });
  expect(moveCover(start, square, portrait, center, { x: 200, y: -500 }, 100).y).toBe(100);
  expect(moveCover(start, square, portrait, center, { x: 200, y: 800 }, 100).y).toBe(0);
});

it('zoomt zum Mittelpunkt der Geste und kann gleichzeitig in beide Richtungen verschieben', () => {
  const point = { x: 100, y: 300 };
  const zoomed = moveCover(DEFAULT_COVER_CROP, square, square, point, point, 200);
  expect(zoomed).toEqual({ x: 25, y: 75, zoom: 200 });
  const shifted = moveCover(zoomed, square, square, center, { x: 100, y: 300 }, 200);
  expect(shifted).toEqual({ x: 50, y: 50, zoom: 200 });
  expect(moveCover(shifted, square, square, center, center, 40)).toEqual(DEFAULT_COVER_CROP);
  expect(moveCover(shifted, square, square, center, center, 600).zoom).toBe(400);
});
