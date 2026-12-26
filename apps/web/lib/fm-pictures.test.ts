import { expect, it } from 'vitest';
import { carryPictures, edition } from '@aera/core/fm';
import { season } from '../../../packages/core/test/fm-fixture';
import { portraitNames, readPicturePack } from './fm-pictures';

function issue() {
  const s = season();
  s.parser = 'fmsave/0.25.0';
  s.game = 'FM27';
  s.build = '27.2.1+2536568';
  const club = s.clubs.find((c) => c.id === s.club)!;
  club.identity = '899';
  club.stadiumId = '1287';
  s.players[0]!.identity = '317';
  s.players[1]!.identity = '318';
  s.matches[0]!.stadiumId = '990';
  s.matches[0]!.stadium = 'Feld';
  return s;
}
const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13]);
it('übernimmt bei einer neuen Stadion-ID und einer neu vergebenen Spielernummer nur das Wappen', () => {
  const original = issue(),
    next = issue();
  const image = 'b9b2f167-754b-4f92-833b-06e862d5d240';
  const old = edition.parse({
    portraits: [{ player: 'p0', image }],
    ground: { crest: image, stadiumPhoto: image },
    venues: [{ home: original.matches[0]!.home, stadium: 'Feld', image }],
  });
  expect(carryPictures(original, next, old)).toMatchObject({
    portraits: old.portraits,
    ground: old.ground,
    venues: old.venues,
  });
  next.clubs[0]!.stadiumId = '73';
  next.players[0]!.identity = '890';
  next.matches[0]!.stadiumId = '988';
  expect(carryPictures(original, next, old)).toMatchObject({
    portraits: [],
    ground: { crest: image, stadiumPhoto: undefined },
    venues: [],
  });
});
function pack(items: string[], header = {}, bytes = png) {
  const pictures = items.map((t) => {
    const [kind, id] = t.split('/');
    return { kind, id, size: bytes.length };
  });
  return new Blob([
    JSON.stringify({
      format: 'ovateo.fm-pictures/1',
      game: 'FM27',
      world: 'river',
      club: '899',
      day: '2027-08-08',
      pictures,
      ...header,
    }) + '\n',
    ...items.map(() => bytes),
  ]);
}

it('trennt Vereins-, Stadion- und Personenkennungen von den lokalen IDs', async () => {
  const data = issue();
  const { entries, skipped } = await readPicturePack(
    pack(['player/317', 'crest/899', 'stadium/1287', 'stadium/990', 'stadium/899', 'player/999']),
    data,
  );
  expect(skipped).toBe(2);
  expect(entries.map((e) => e.target)).toMatchObject([
    { kind: 'player', player: 'p0' },
    { kind: 'crest' },
    { kind: 'stadiumPhoto' },
    { kind: 'venue', stadium: 'Feld' },
  ]);
  expect(entries.map((e) => e.file.name)).toEqual(Array(4).fill('bild.png'));
  expect(entries[0]?.file.type).toBe('image/png');
  expect(portraitNames(data)('face_318.png')).toBe('p1');
  expect(portraitNames(data)('p0.png')).toBeUndefined();
  expect(portraitNames(season())('p0.png')).toBe('p0');
});

it('verweigert andere Karrieren, Vereine und beschädigte oder doppelte Bilddaten', async () => {
  for (const header of [{ world: 'other' }, { club: '893' }, { game: 'FM26' }, { day: '2027-08-10' }])
    await expect(readPicturePack(pack(['player/317'], header), issue())).rejects.toThrow('career');
  for (const blob of [
    pack(['player/317', 'player/317']),
    pack(['player/317']).slice(0, -2),
    pack(['player/317'], {}, new Uint8Array(12)),
    new Blob([pack([]), 'x']),
  ])
    await expect(readPicturePack(blob, issue())).rejects.toThrow('format');
});

it('überspringt mehrdeutige Personen und Spielorte ohne Namensabgleich', async () => {
  const data = issue();
  data.players[1]!.identity = '317';
  data.matches.push({ ...data.matches[0]!, id: 'next', stadiumId: '991' });
  expect(portraitNames(data)('317.png')).toBeUndefined();
  const { entries, skipped } = await readPicturePack(pack(['player/317', 'stadium/990']), data);
  expect(skipped).toBe(2);
  expect(entries).toEqual([]);
});
