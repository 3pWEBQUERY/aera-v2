import type { Snapshot } from '@aera/core/fm';

export type PictureTarget =
  | { kind: 'player'; player: string; name: string }
  | { kind: 'crest' | 'stadiumPhoto'; name: string }
  | { kind: 'venue'; home: string; stadium: string; name: string };

export type Candidate = { target: PictureTarget; file: File; id: string };

export const venueId = ({ home, stadium }: { home: string; stadium?: string }) =>
  JSON.stringify([home, stadium]);

/** Never equate an FM database ID with a save-local join key. */
function personIndex(data: Snapshot) {
  const ids = new Map<string, Snapshot['players'][number] | null>();
  for (const p of data.players) {
    const id = p.identity ?? (data.parser === 'ovateo/1' ? p.id : undefined);
    if (id) ids.set(id, ids.has(id) ? null : p);
  }
  return ids;
}

export function portraitNames(data: Snapshot) {
  const people = personIndex(data);
  return (filename: string) => {
    const id = filename.replace(/\.[^.]+$/, '');
    const exact = people.get(id);
    const stripped = people.get(id.replace(/^(?:icon)?face_(?:r-)?|^r-/i, ''));
    if (exact === null || stripped === null || (exact && stripped && exact.id !== stripped.id)) return;
    return (exact ?? stripped)?.id;
  };
}

function imageType(bytes: Uint8Array) {
  if ([137, 80, 78, 71, 13, 10, 26, 10].every((b, i) => bytes[i] === b)) return 'png';
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return 'jpeg';
  const head = String.fromCharCode(...bytes);
  if (head.startsWith('RIFF') && head.slice(8, 12) === 'WEBP') return 'webp';
  throw Error('format');
}

const maxHeader = 32768;
const maxPack = 128 * 1024 * 1024;
const numeric = (v: unknown): v is string => typeof v === 'string' && /^[0-9]{1,18}$/.test(v);

/** A short JSON line then opaque image blocks. Never post the bundle, its filename or the record keys. */
export async function readPicturePack(blob: Blob, data: Snapshot) {
  if (blob.size > maxPack + maxHeader) throw Error('format');
  const start = new Uint8Array(await blob.slice(0, maxHeader).arrayBuffer());
  const end = start.indexOf(10);
  if (end < 0) throw Error('format');
  const header = JSON.parse(new TextDecoder().decode(start.subarray(0, end)));
  if (
    header?.format !== 'ovateo.fm-pictures/1' ||
    !numeric(header.club) ||
    !Array.isArray(header.pictures) ||
    header.pictures.length > 186
  )
    throw Error('format');
  const club = data.clubs.find((c) => c.id === data.club);
  if (
    !club ||
    !data.world ||
    data.world === 'unconfirmed' ||
    data.world !== header.world ||
    data.game !== header.game ||
    data.day !== header.day ||
    club.identity !== header.club
  )
    throw Error('career');

  const people = personIndex(data);
  const sites = new Map<string, Map<string, PictureTarget>>();
  const venueIds = new Map<string, Set<string | undefined>>();
  for (const m of data.matches) {
    if (!m.stadium) continue;
    const key = venueId(m);
    const ids = venueIds.get(key) ?? new Set();
    ids.add(m.stadiumId);
    venueIds.set(key, ids);
    if (m.stadiumId) {
      const places = sites.get(m.stadiumId) ?? new Map<string, PictureTarget>();
      places.set(key, { kind: 'venue', home: m.home, stadium: m.stadium, name: m.home + ' · ' + m.stadium });
      sites.set(m.stadiumId, places);
    }
  }
  const entries: Candidate[] = [];
  const seen = new Set<string>();
  let skipped = 0;
  let offset = end + 1;
  for (const item of header.pictures) {
    if (
      !item ||
      !numeric(item.id) ||
      !['crest', 'player', 'stadium'].includes(item.kind) ||
      !Number.isSafeInteger(item.size) ||
      item.size < 12 ||
      item.size > 10 * 1024 * 1024 ||
      offset + item.size > blob.size
    )
      throw Error('format');
    const { id, kind, size } = item;
    const key = kind + ':' + id;
    if (seen.has(key)) throw Error('format');
    seen.add(key);
    const picture = blob.slice(offset, offset + size);
    offset += size;
    const targets: PictureTarget[] = [];
    if (kind === 'player') {
      const person = people.get(id);
      if (person) targets.push({ kind, player: person.id, name: person.name });
    } else if (kind === 'crest' && id === club.identity) {
      targets.push({ kind, name: club.name });
    } else if (kind === 'stadium') {
      if (id === club.stadiumId) {
        targets.push({ kind: 'stadiumPhoto', name: club.stadium || club.name });
      }
      for (const [place, target] of sites.get(id) ?? []) {
        if (venueIds.get(place)?.size !== 1) continue;
        if (id === club.stadiumId && target.kind === 'venue' && target.stadium === club.stadium) continue;
        targets.push(target);
      }
    }
    if (!targets.length) {
      skipped++;
      continue;
    }
    const type = imageType(new Uint8Array(await picture.slice(0, 12).arrayBuffer()));
    const file = new File([picture], 'bild.' + type, { type: 'image/' + type });
    for (const target of targets) entries.push({ target, file, id });
  }
  if (offset !== blob.size) throw Error('format');
  return { entries, skipped };
}
