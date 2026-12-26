import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import type { Edition, Frame, Snapshot, TeamImage, TeamImages, TeamMatch } from '@aera/core/fm';
import catalog from './team-art.json' with { type: 'json' };

// The private lookup is never included in a client bundle. Only an editor's
// reviewed image IDs are stored on an edition. Files live outside public/.
const resolve = createRequire(import.meta.url).resolve;
const players = new Map(catalog.filter((p) => p.born).map((p) => [p.identity, p]));
const clubs = new Map(catalog.filter((p) => !p.born).map((p) => [p.identity, p]));
const badge = { id: 'wre-monogram-1', name: 'Wrexham', identity: '741' };
const byId = new Map(catalog.map((p) => [p.id, p]));
const clean = (name: string) => name.normalize('NFC').trim().replaceAll('’', "'").toLowerCase();

export function matchTeam(data: Snapshot): TeamMatch[] | undefined {
  if (data.game !== 'FM27') return;
  const found: TeamMatch[] = [];
  const club = data.clubs.find((c) => c.id === data.club);
  if (club?.identity) {
    const art = club.identity === badge.identity ? badge : clubs.get(club.identity);
    if (art && clean(art.name) === clean(club.name)) found.push({ image: art.id });
  }
  const seen = new Set<string>(),
    ambiguous = new Set<string>();
  for (const p of data.players) {
    if (!p.identity || !players.has(p.identity)) continue;
    if (seen.has(p.identity)) ambiguous.add(p.identity);
    seen.add(p.identity);
  }
  for (const p of data.players) {
    if (!p.identity || !p.born || p.generated || ambiguous.has(p.identity)) continue;
    const art = players.get(p.identity);
    if (art && art.born === p.born && clean(art.name) === clean(p.name))
      found.push({ image: art.id, player: p.id });
  }
  return found.length ? found : undefined;
}

export function approvedTeam(data: Snapshot, edition: Edition, roster: boolean, club: boolean) {
  if (!edition.photoSelection?.length || (!roster && !club)) return;
  const chosen = new Set(edition.photoSelection);
  const own = new Set(edition.portraits?.map((p) => p.player));
  const approved = matchTeam(data)?.filter(
    ({ image, player }) =>
      chosen.has(image) && (player ? roster && !own.has(player) : club && !edition.ground?.crest),
  );
  return approved?.length ? approved : undefined;
}

const cache = new Map<string, TeamImage>();
function picture(id: string): TeamImage | undefined {
  if (id === badge.id) return { name: badge.name, src: '/fm-reader/badges/wre.svg', credit: 'Ovateo' };
  const item = byId.get(id);
  if (!item) return;
  const cached = cache.get(id);
  if (cached) return cached;
  const { name, file, credit, link, license, year } = item;
  const bytes = readFileSync(resolve('@aera/core/fm-team/' + item.id + '.webp'));
  const image = {
    name,
    credit,
    year,
    rights: { file, license, link },
    src: 'data:image/webp;base64,' + bytes.toString('base64'),
  };
  cache.set(id, image);
  return image;
}

// Deliver each small thumbnail only once across the permitted issues. Even the
// picture credits must not identify a player filtered out of a history slice.
export function teamImages(frames: (Frame | undefined)[]): TeamImages | undefined {
  const images = new Map<string, TeamImage>();
  for (const f of frames) {
    for (const { image } of f?.teamMatches ?? []) {
      if (images.has(image)) continue;
      const entry = picture(image);
      if (entry) images.set(image, entry);
    }
  }
  return images.size ? Object.fromEntries(images) : undefined;
}
