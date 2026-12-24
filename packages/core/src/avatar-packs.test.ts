import { randomUUID } from 'node:crypto';
import { existsSync, readdirSync } from 'node:fs';
import { expect, it } from 'vitest';
import {
  AVATAR_PACKS,
  AVATARS_PER_PACK,
  isAvatarPack,
  packAvatarIndex,
  packAvatarPath,
  pickAvatar,
} from './avatar-packs';

const folder = new URL('../../../apps/web/public', import.meta.url).pathname;

it('hat zu jeder Nummer jedes Pakets ein Bild und keines zu viel', () => {
  for (const pack of AVATAR_PACKS) {
    for (let i = 0; i < AVATARS_PER_PACK; i++)
      expect(existsSync(folder + packAvatarPath(pack, i))).toBe(true);
    expect(readdirSync(`${folder}/avatare/${pack}`)).toHaveLength(AVATARS_PER_PACK);
  }
});

it('gibt einer Person immer dasselbe Bild und verteilt alle Bilder', () => {
  const id = '0193f7a0-1c2d-7e3f-8a4b-5c6d7e8f9012';
  expect(packAvatarIndex(id)).toBe(packAvatarIndex(id));
  const counts = new Array<number>(AVATARS_PER_PACK).fill(0);
  for (let i = 0; i < 6400; i++) counts[packAvatarIndex(randomUUID())]!++;
  expect(Math.min(...counts)).toBeGreaterThan(100);
  expect(Math.max(...counts)).toBeLessThan(320);
});

it('kennt nur seine eigenen Pakete', () => {
  expect(isAvatarPack('glow')).toBe(true);
  expect([isAvatarPack('anderes'), isAvatarPack(null)]).toEqual([false, false]);
});

it('wechselt bei eigenen Paketen nur so viele Gesichter wie nötig', () => {
  const images = Array.from({ length: 20 }, () => ({ id: randomUUID() }));
  const people = Array.from({ length: 2000 }, () => randomUUID());
  const faces = (list: typeof images) => people.map((id) => pickAvatar(id, list)!.id);
  const before = faces(images);
  expect(faces([...images].reverse())).toEqual(before);
  expect(new Set(before).size).toBe(20);

  // Ein Bild weniger: Nur wer es hatte, bekommt ein anderes.
  const gone = images[3]!.id;
  const less = faces(images.filter((image) => image.id !== gone));
  expect(less.every((id, i) => (before[i] === gone ? id !== gone : id === before[i]))).toBe(true);
  // Eines mehr: Wer wechselt, bekommt das neue.
  const extra = { id: randomUUID() };
  const more = faces([...images, extra]);
  expect(more.every((id, i) => id === before[i] || id === extra.id)).toBe(true);
  expect(more.filter((id) => id === extra.id).length).toBeLessThan(300);
  expect(pickAvatar(people[0]!, [])).toBeNull();
});
