import type { Frame } from '@aera/core/fm';
import { distinctions, recordOf, results } from './fm-analysis';

type Spot = { lat: number; lon: number; region?: string; city: string };
type Venue = { key: string; stadium: string; point?: Spot; games: ReturnType<typeof results> };
const locationOf = (f: Frame) => {
  const c = f.data.clubs.find((c) => c.id === f.data.club);
  if (c?.lat == null || c.lon == null) return;
  return {
    lat: c.lat,
    lon: c.lon,
    region: f.places?.home?.region ?? c.country,
    city: f.editorial.ground?.city || f.places?.home?.city || c.name,
  };
};
export function itinerary(legs: Frame[][], focus = '') {
  const stops = legs.map((leg, i) => {
    const last = leg.at(-1)!;
    const point = leg.map(locationOf).findLast((p) => !!p);
    const name = last.data.clubs.find((c) => c.id === last.data.club)?.name ?? '–';
    const titles = distinctions(leg).filter(({ h }) => h.kind === 'title').length;
    const period = [...new Set([leg[0]!.season, last.season])].join(' – ');
    return { point, name, number: i + 1, firstDay: leg[0]!.day, last, titles, period };
  });
  const selected = stops.find((s) => String(s.number) === focus);
  const frames = selected ? legs[selected.number - 1]! : legs.flat();
  const games = results(frames);
  const venues = new Map<string, Venue>();
  for (const game of games) {
    const { m, f, side } = game;
    const place = f.places?.games?.[m.id];
    const venue = f.data.clubs.find((c) => c.stadium && c.stadium === m.stadium && c.name === m.home);
    const club = f.data.clubs.find((c) => c.id === f.data.club);
    const point: Spot | undefined =
      place ??
      (venue?.lat != null && venue.lon != null
        ? { lat: venue.lat, lon: venue.lon, city: venue.name, region: venue.country }
        : side === 0 && m.stadium && m.stadium === club?.stadium
          ? locationOf(f)
          : undefined);
    const stadium = m.stadium?.startsWith('#') && place ? place.stadium : m.stadium || place?.stadium;
    if (!stadium) continue;
    const key = point
      ? JSON.stringify([point.lat, point.lon, stadium])
      : JSON.stringify([stadium, m.homeId ?? m.home]);
    const row = venues.get(key) ?? { key, stadium, point, games: [] };
    row.games.push(game);
    venues.set(key, row);
  }
  const places = [...venues.values()].map((v) => {
    const record = recordOf(v.games);
    return {
      ...v,
      record,
      tone: record.wins > record.losses ? 'win' : record.losses > record.wins ? 'loss' : 'even',
    };
  });
  const markers = (selected ? [selected] : stops).flatMap((s) => (s.point ? [{ ...s, point: s.point }] : []));
  const grounds = places.flatMap((v) => (v.point ? [{ ...v, point: v.point }] : []));
  const countries = new Set([...markers, ...grounds].map((s) => s.point.region).filter(Boolean));
  const honours = distinctions(frames)
    .filter(({ h }) => h.kind === 'title' || h.kind === 'final')
    .reverse();
  return { stops, selected, places, markers, grounds, countries, games, honours };
}
export type Itinerary = ReturnType<typeof itinerary>;
export type XY = { x: number; y: number };
export const stationColours = [
  '#12594e',
  '#283e79',
  '#a74525',
  '#6a467f',
  '#276086',
  '#a53748',
  '#855808',
  '#3b6353',
];
export const stationColour = (n: number) => stationColours[(n - 1) % stationColours.length]!;

export function mapLayout(plan: Itinerary, width: number, height: number, zoom: number, offset: XY) {
  const points = [...plan.markers, ...plan.grounds].map((s) => s.point);
  if (!points.length) return;
  const lats = points.map((p) => p.lat),
    lons = points.map((p) => p.lon);
  const west = Math.min(...lons),
    east = Math.max(...lons),
    north = Math.max(...lats),
    south = Math.min(...lats);
  const lat = (north + south) / 2,
    lon = (west + east) / 2;
  const cosine = Math.max(0.22, Math.cos((lat * Math.PI) / 180));
  const scale =
    Math.min(
      (width - Math.min(width * 0.38, 170)) / Math.max(2.8, (east - west) * cosine),
      (height - 146) / Math.max(2.6, north - south),
    ) * zoom;
  const sx = scale * cosine,
    sy = scale;
  const tx = width / 2 - lon * sx + offset.x,
    ty = height / 2 + lat * sy + offset.y;
  const position = (p: Spot) => ({ x: tx + p.lon * sx, y: ty - p.lat * sy });
  const km =
    [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000]
      .filter((n) => (n * scale) / 111 < Math.min(width / 4, 105))
      .at(-1) ?? 1;
  const occupied: { x: number; y: number; r: number }[] = [];
  // Give return visits and neighbouring venues their own targets and connect them to their true position.
  function locate(p: Spot, r: number) {
    const origin = position(p);
    for (let i = 0; i < 97; i++) {
      const dist = i ? Math.ceil(i / 12) * 15 : 0,
        angle = (i * Math.PI) / 6;
      const x = origin.x + Math.cos(angle) * dist,
        y = origin.y + Math.sin(angle) * dist;
      if (occupied.every((o) => Math.hypot(x - o.x, y - o.y) >= o.r + r + 3)) {
        occupied.push({ x, y, r });
        return { x, y, origin };
      }
    }
    return { ...origin, origin };
  }
  const stations = plan.markers.map((s) => ({ ...s, ...locate(s.point, 17) }));
  const grounds = plan.grounds.map((v) => ({ ...v, ...locate(v.point, 11) }));
  const boxes = occupied.map(({ x, y, r }) => ({ left: x - r, top: y - r, right: x + r, bottom: y + r }));
  function label({ x, y }: XY, text: string, station: boolean) {
    const w = text.length * (station ? 8.5 : 7.1) + 12,
      h = station ? 25 : 20;
    const dist = station ? 22 : 14;
    const sign = x > width * 0.55 ? -1 : 1;
    for (const [dx, dy] of [
      [0, -1],
      [sign, 0],
      [-sign, 0],
      [0, 1],
      [sign, 1],
      [-sign, -1],
      [sign, -1],
      [-sign, 1],
    ] as const) {
      const cx = x + dx * (dist + w / 2),
        cy = y + dy * (dist + h / 2);
      const left = cx - w / 2,
        top = cy - h / 2,
        right = cx + w / 2,
        bottom = cy + h / 2;
      if (
        left < 5 ||
        right > width - 5 ||
        top < 6 ||
        bottom > height - 32 ||
        (right > width - 60 && top < 112) ||
        boxes.some((b) => b.right > left && b.left < right && b.top < bottom && b.bottom > top)
      )
        continue;
      boxes.push({ left, top, right, bottom });
      return { x: cx - x, y: cy - y };
    }
  }
  const pins = stations.map((s) => ({ ...s, label: label(s, s.point.city, true) }));
  const dots = grounds.map((v) => ({ ...v, label: label(v, v.point.city, false) }));
  return { tx, ty, sx, sy, km, bar: (km * scale) / 111, pins, dots };
}
export function flight(a: XY, b: XY) {
  const dx = b.x - a.x,
    dy = b.y - a.y;
  const bend = Math.min(0.2, 80 / Math.max(1, Math.hypot(dx, dy)));
  const x = (a.x + b.x) / 2,
    y = (a.y + b.y) / 2;
  const mid = { x: x + (dy * bend) / 2, y: y - (dx * bend) / 2 };
  return (
    'M' +
    a.x +
    ' ' +
    a.y +
    ' Q' +
    (mid.x - dx / 4) +
    ' ' +
    (mid.y - dy / 4) +
    ' ' +
    mid.x +
    ' ' +
    mid.y +
    ' Q' +
    (mid.x + dx / 4) +
    ' ' +
    (mid.y + dy / 4) +
    ' ' +
    b.x +
    ' ' +
    b.y
  );
}
