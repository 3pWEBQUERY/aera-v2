import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import {
  gamePhoto,
  homePhoto,
  illustrateStadiums,
  photoSource,
  stadiumPack,
  stadiumSrc,
} from '@aera/core/fm-stadiums';
import { season } from '../../../packages/core/test/fm-fixture';

it('bindet nur eigene Dateien mit Quelle und freier Lizenz ein', () => {
  expect(stadiumPack.length).toBeGreaterThan(100);
  expect(new Set(stadiumPack.map((p) => p.slug)).size).toBe(stadiumPack.length);
  expect(new Set(stadiumPack.map((p) => p.id)).size).toBe(stadiumPack.length);
  for (const photo of stadiumPack) {
    expect(photo.slug).toMatch(/^[a-z0-9-]+$/);
    expect(photo.credit.length).toBeGreaterThan(0);
    expect(photoSource(photo)).toMatch(/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/);
    expect(photo.license).toMatch(/^(?:CC BY(?:-SA)? [234]\.0(?: de)?|CC0|Public domain)$/);
    expect(photo.link).toMatch(/^https:\/\/(?:creativecommons\.org|commons\.wikimedia\.org)\//);
    expect(readFileSync(new URL('../public' + stadiumSrc(photo), import.meta.url)).subarray(0, 3)).toEqual(
      Buffer.from([255, 216, 255]),
    );
  }
});

it('verlangt getrennte FM-Kennungen und belässt eigene Spielfeldaufnahmen bei den Spielen', () => {
  const raw = season();
  raw.game = 'FM27';
  const club = raw.clubs[0]!,
    match = raw.matches[0]!;
  Object.assign(club, { identity: '899', stadiumId: '1287', stadium: '#1287' });
  Object.assign(match, { homeId: '12', home: 'Wrexham', stadiumId: '741', stadium: '#741' });
  const venue = { home: 'Wrexham', stadium: '#741', image: 'own' };
  const view = structuredClone(raw);
  const result = illustrateStadiums(raw, view, [venue]);
  expect(result.venues).toEqual([{ ...venue, stadium: 'Racecourse Ground' }]);
  expect(view.matches[0]!.stadium).toBe('Racecourse Ground');
  expect(view.clubs[0]!.stadium).toBe('Max-Morlock-Stadion');
  expect(match.stadium).toBe('#741');
  expect(homePhoto(raw)?.slug).toBe('max-morlock-stadion');
  expect(gamePhoto(raw, match)?.slug).toBe('racecourse-ground');
  match.home = 'Fremder Verein';
  expect(gamePhoto(raw, match)).toBeUndefined();
  match.homeId = raw.team;
  expect(gamePhoto(raw, match)).toBeUndefined();
  club.identity = '1287';
  expect(homePhoto(raw)).toBeUndefined();
  club.identity = '899';
  raw.game = 'FM26';
  expect(homePhoto(raw)).toBeUndefined();
});
