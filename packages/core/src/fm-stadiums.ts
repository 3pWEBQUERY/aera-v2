import entries from './fm-stadiums.json' with { type: 'json' };
import type { Edition, Frame, Snapshot } from './fm';

export type StadiumPhoto = {
  id: string;
  slug: string;
  stadium: string;
  teams: Partial<Record<string, string>>;
  credit: string;
  file: string;
  license: string;
  link: string;
};
export const stadiumPack: readonly StadiumPhoto[] = entries;
const byGround = new Map(stadiumPack.map((item) => [item.id, item]));
const bySlug = new Map(stadiumPack.map((item) => [item.slug, item]));
export const photoBySlug = (slug?: string) => (slug ? bySlug.get(slug) : undefined);
export const stadiumSrc = (item: StadiumPhoto) => '/fm-reader/stadia/' + item.slug + '.jpg';
export function photoSource(item: StadiumPhoto) {
  return 'https://commons.wikimedia.org/wiki/File:' + encodeURIComponent(item.file.replaceAll(' ', '_'));
}

// Grounds and clubs have independent IDs. Never match a name, a capacity or a team ID alone.
export function homePhoto(data: Snapshot) {
  const club = data.clubs.find((c) => c.id === data.club);
  if (data.game !== 'FM27' || !club?.identity || !club.stadiumId) return;
  const photo = byGround.get(club.stadiumId);
  if (photo && Object.hasOwn(photo.teams, club.identity)) return photo;
}
export function gamePhoto(data: Snapshot, match: Snapshot['matches'][number]) {
  if (data.game !== 'FM27' || !match.stadiumId) return;
  const photo = byGround.get(match.stadiumId);
  if (!photo) return;
  if (match.homeId === data.team) return homePhoto(data) === photo ? photo : undefined;
  if (Object.values(photo.teams).includes(match.home)) return photo;
}

/** Resolve while the private keys are still available. Never change stored labels or editorial media. */
export function illustrateStadiums(
  raw: Snapshot,
  visible: Snapshot,
  venues: Edition['venues'],
): Pick<Frame, 'stadiumPhotos'> & Pick<Edition, 'venues'> {
  const home = homePhoto(raw);
  const label = (current: string | undefined, photo: StadiumPhoto) =>
    !current || current === '#' + photo.id ? photo.stadium : current;
  if (home) {
    visible.clubs = visible.clubs.map((club) =>
      club.id === visible.club ? { ...club, stadium: label(club.stadium, home) } : club,
    );
  }
  const games = new Map<string, string>();
  const names = new Map<string, string>();
  const key = (home: string, stadium: string) => JSON.stringify([home, stadium]);
  // filterFrame keeps the fixture order intact whenever the matches section is granted.
  visible.matches = visible.matches.map((match, i) => {
    const source = raw.matches[i];
    const photo = source && source.id === match.id && gamePhoto(raw, source);
    if (!photo) return match;
    games.set(match.id, photo.slug);
    const stadium = label(match.stadium, photo);
    if (match.stadium && stadium !== match.stadium) names.set(key(match.home, match.stadium), stadium);
    return { ...match, stadium };
  });
  return {
    stadiumPhotos:
      home || games.size
        ? { home: home?.slug, games: games.size ? Object.fromEntries(games) : undefined }
        : undefined,
    venues: venues?.map((v) => ({ ...v, stadium: names.get(key(v.home, v.stadium)) ?? v.stadium })),
  };
}
