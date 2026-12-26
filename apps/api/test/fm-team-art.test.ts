import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { edition, type Frame } from '@aera/core/fm';
import { season } from '../../../packages/core/test/fm-fixture';
import catalog from '../src/lib/fm/team-art.json' with { type: 'json' };
import { approvedTeam, matchTeam, teamImages } from '../src/lib/fm/team-art';
import { historySlice } from '../src/lib/fm/history';

function sample() {
  const d = season();
  d.game = 'FM27';
  Object.assign(d.players[0]!, { identity: '92021439', name: 'Christian Mathenia', born: '1992-03-31' });
  Object.assign(d.clubs[0]!, { identity: '741', name: 'Wrexham' });
  return d;
}
it('bindet nur genau bestimmte FM27-Spieler und Vereine an Vorschläge', () => {
  const d = sample(),
    p = d.players[0]!;
  const picks = matchTeam(d)!;
  expect(picks).toHaveLength(2);
  expect(picks[0]!.image).toBe('wre-monogram-1');
  expect(picks[1]!.player).toBe('p0');
  const player = { ...p };
  for (const change of [
    { name: 'Anderer Spieler' },
    { born: '1992-03-30' },
    { identity: '92021438' },
    { identity: undefined },
    { born: undefined },
    { generated: true },
  ]) {
    d.players[0] = { ...player, ...change };
    expect(matchTeam(d)).toEqual([picks[0]]);
  }
  d.players[0] = player;
  d.players[1]!.identity = player.identity;
  expect(matchTeam(d)).toEqual([picks[0]]);
  d.clubs[0]!.name = 'Anderer Verein';
  expect(matchTeam(d)).toBeUndefined();
  d.game = 'FM26';
  expect(matchTeam(d)).toBeUndefined();
});
it('lässt die Auswahl beim Creator und respektiert eigene Bilder, Ausschnitte und gesperrte Bereiche', () => {
  const d = sample(),
    picks = matchTeam(d)!;
  const e = edition.parse({ photoSelection: picks.map((p) => p.image) });
  expect(approvedTeam(d, edition.parse({}), true, true)).toBeUndefined();
  expect(approvedTeam(d, e, true, true)).toEqual(picks);
  expect(approvedTeam(d, e, false, true)).toEqual([picks[0]]);
  expect(approvedTeam(d, e, true, false)).toEqual([picks[1]]);
  expect(approvedTeam(d, e, false, false)).toBeUndefined();
  expect(
    approvedTeam(
      d,
      { ...e, ground: { crest: 'own' }, portraits: [{ image: 'mine', player: 'p0' }] },
      true,
      true,
    ),
  ).toBeUndefined();
  const f = { data: d, editorial: e, teamMatches: picks } as Frame;
  const subset = historySlice(f, 'profiles', 'p1')!;
  expect(teamImages([subset])).toBeUndefined();
  expect(teamImages([f, f])?.[picks[0]!.image]?.src).toBe('/fm-reader/badges/wre.svg');
  expect(Object.keys(teamImages([f, subset, f])!)).toHaveLength(2);
});
it('liefert für jedes Motiv genau die geprüfte Datei und die zugehörige freie Lizenz', () => {
  const ids = new Set(catalog.map((row) => row.id));
  expect(ids.size).toBe(catalog.length);
  expect(new Set(catalog.map((row) => row.identity)).size).toBe(catalog.length);
  const images = teamImages([{ teamMatches: catalog.map(({ id }) => ({ image: id })) } as Frame])!;
  for (const row of catalog) {
    const art = images[row.id]!;
    expect(art.name).toBe(row.name);
    expect(art.credit.length).toBeGreaterThan(0);
    expect(art.rights?.file).toMatch(/\.(jpe?g|svg|png)$/i);
    expect(art.rights?.license).toMatch(/^(CC0|CC BY(-SA)? [234]\.0|Public domain)$/);
    expect(art.rights?.link).toMatch(/^https:\/\/(creativecommons.org|commons.wikimedia.org)\//);
    expect(art.src).toMatch(/^data:image\/webp;base64,/);
    const bytes = Buffer.from(art.src.split(',')[1]!, 'base64');
    expect(bytes.subarray(8, 12).toString()).toBe('WEBP');
    expect(createHash('sha256').update(bytes).digest('hex').slice(0, 16)).toBe(row.id);
    expect(art).not.toHaveProperty('born');
    expect(art).not.toHaveProperty('identity');
  }
});
