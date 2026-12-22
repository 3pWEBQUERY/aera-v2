import { expect, it } from 'vitest';
import { isHandle, isReserved, suggestedFeatures, suggestedPrices, toHandle } from './onboarding';

it.each([
  [['streamer'], ['posts', 'memberships', 'tips', 'stream_tools']],
  [['music'], ['posts', 'shop', 'tips']],
  [
    ['art', 'photography'],
    ['posts', 'memberships', 'shop'],
  ],
  [['coaching'], ['posts', 'memberships', 'inbox']],
  // Das Forum fehlt, bis es ausgeliefert ist.
  [['community'], ['memberships']],
  [
    ['community', 'music'],
    ['posts', 'memberships', 'shop', 'tips'],
  ],
  [[], ['posts', 'memberships']],
])('%j schaltet %j ein', (types, expected) => expect(suggestedFeatures(types)).toEqual(expected));

it('richtet den Preis nach dem ersten Typ', () => {
  expect(suggestedPrices(['coaching', 'music']).price).toBe(2500);
  expect(suggestedPrices([]).price).toBe(500);
});

it.each(['ab', '-abc', 'abc-', 'Abc', 'a_b', 'xn--abc', 'a'.repeat(41), 'ä12'])(
  'lehnt die Adresse «%s» ab',
  (value) => expect(isHandle(value)).toBe(false),
);
it.each(['abc', 'mira-vale', 'a1b', 'a'.repeat(40)])('nimmt die Adresse «%s» an', (value) =>
  expect(isHandle(value)).toBe(true),
);

it('macht aus Namen Adressen', () => {
  expect(toHandle('Zoë Müller & Söhne')).toBe('zoemuellersoehne');
  expect(isReserved('admin')).toBe(true);
});
