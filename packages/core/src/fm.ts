import { z } from 'zod';

export const builds = [
  '26.1.0+2245540',
  '26.3.0+2286575',
  '26.3.1+2314564',
  '26.3.2+2329565',
  '27.0.0+2486695',
  '27.1.0+2505117',
  '27.1.1+2511875',
  '27.2.0+2531741',
  '27.2.1+2536568',
] as const;
export const sections = [
  'cover',
  'journey',
  'season',
  'matches',
  'squad',
  'profiles',
  'club',
  'transfers',
  'world',
  'honours',
  'archive',
  'paper',
  'lineup',
  'community',
  'board',
  'market',
  'sponsors',
  'fees',
  'wages',
  'budget',
  'pdf',
] as const;
export type Section = (typeof sections)[number];
export const metrics = ['minutes', 'goals', 'assists', 'appearances'] as const;
export type Metric = (typeof metrics)[number];
const text = (max = 140) =>
  z
    .string()
    .trim()
    .max(max)
    .refine((x) => [...x].every((c) => c === '\n' || c === '\t' || c.charCodeAt(0) >= 32));
const label = text().nonempty();
const key = z.string().regex(/^[a-zA-Z0-9._-]{1,64}$/);
const day = z.iso.date();
const count = z.int().min(0).max(1000000);
const amount = z.int().min(-1e13).max(1e13);
export const film = z
  .string()
  .max(500)
  .refine((s) => {
    if (!s) return true;
    try {
      const u = new URL(s);
      if (u.protocol !== 'https:' || u.username || u.password || u.port) return false;
      for (const k of ['t', 'start', 'time_continue']) {
        const values = u.searchParams.getAll(k);
        if (values.length > 1 || values.some((x) => !x || !/^(?:\d+|(?:\d+h)?(?:\d+m)?(?:\d+s)?)$/.test(x)))
          return false;
      }
      const host = u.hostname.replace(/^(?:www|m)\./, '');
      const path = u.pathname.replace(/\/$/, '');
      if (host === 'youtu.be') return /^\/[\w-]+$/.test(path);
      if (host === 'youtube.com')
        return (
          (path === '/watch' && /^[\w-]+$/.test(u.searchParams.get('v') ?? '')) ||
          /^\/(?:shorts|live|embed|clip)\/[\w-]+$/.test(path)
        );
      if (host === 'clips.twitch.tv') return /^\/[\w-]+$/.test(path);
      return host === 'twitch.tv' && /^\/(?:videos\/\d+|[\w-]+\/clip\/[\w-]+)$/.test(path);
    } catch {
      return false;
    }
  });
const unique = (xs: string[]) => new Set(xs).size === xs.length;
const counter = {
  minutes: count.optional(),
  goals: count.optional(),
  assists: count.optional(),
  appearances: count.optional(),
  rating: z.number().min(0).max(10).optional(),
  starts: count.optional(),
};
const player = z.strictObject({
  id: key,
  identity: key.optional(),
  name: label,
  born: day.optional(),
  nation: text().optional(),
  position: text().optional(),
  team: key.optional(),
  club: key.optional(),
  group: text().optional(),
  generated: z.boolean().optional(),
  loan: text().optional(),
  role: text().optional(),
  status: text().optional(),
  height: count.optional(),
  contract: day.optional(),
  value: amount.optional(),
  wage: amount.optional(),
  attributes: z
    .strictObject(
      Object.fromEntries(
        [
          'pace',
          'finishing',
          'passing',
          'dribbling',
          'tackling',
          'stamina',
          'leadership',
          'strength',
          'heading',
          'reflexes',
        ].map((k) => [k, z.int().min(1).max(20).optional()]),
      ),
    )
    .optional(),
  awards: z.array(label).max(24).optional(),
  quote: text(500).optional(),
  clip: film.optional(),
  captain: z.boolean().optional(),
  retired: z.boolean().optional(),
});
const stats = z.strictObject({
  player: key,
  team: key,
  kind: z.enum(['league', 'cup', 'continental', 'international', 'overall', 'non_competitive']),
  ...counter,
});
export const seasonDetails = [
  'expectedGoals',
  'expectedAssists',
  'shots',
  'onTarget',
  'passes',
  'completed',
  'keyPasses',
  'interceptions',
  'tacklesWon',
  'cleanSheets',
  'playerOfMatch',
  'distanceKm',
  'sprints',
  'yellowCards',
  'redCards',
] as const;
const fractional = z.number().min(0).max(1000000).optional();
const seasonStats = stats
  .extend({
    expectedGoals: fractional,
    expectedAssists: fractional,
    distanceKm: fractional,
    shots: count.optional(),
    onTarget: count.optional(),
    passes: count.optional(),
    completed: count.optional(),
    keyPasses: count.optional(),
    interceptions: count.optional(),
    tacklesWon: count.optional(),
    cleanSheets: count.optional(),
    playerOfMatch: count.optional(),
    sprints: count.optional(),
    yellowCards: count.optional(),
    redCards: count.optional(),
  })
  .refine(
    (r) =>
      (r.onTarget == null || r.onTarget <= (r.shots ?? -1)) &&
      (r.completed == null || r.completed <= (r.passes ?? -1)),
  );
const event = z.strictObject({
  player: key,
  minute: count.optional(),
  type: z.enum(['goal', 'assist', 'yellow', 'red', 'in', 'out', 'start', 'captain']),
  note: text().optional(),
});
const match = z.strictObject({
  id: key,
  day,
  competitionId: key.optional(),
  competition: label,
  home: label,
  away: label,
  homeId: key.optional(),
  awayId: key.optional(),
  homeGoals: count.optional(),
  awayGoals: count.optional(),
  stage: text().optional(),
  advancesTo: key.optional(),
  stadium: text().optional(),
  stadiumId: key.optional(),
  report: text(3000).optional(),
  formation: text().optional(),
  video: film.optional(),
  shots: z.tuple([count, count]).optional(),
  onTarget: z.tuple([count, count]).optional(),
  possession: z.tuple([z.int().min(0).max(100), z.int().min(0).max(100)]).optional(),
  corners: z.tuple([count, count]).optional(),
  fouls: z.tuple([count, count]).optional(),
  yellowCards: z.tuple([count, count]).optional(),
  redCards: z.tuple([count, count]).optional(),
  passes: z.tuple([count, count]).optional(),
  completed: z.tuple([count, count]).optional(),
  xg: z.tuple([z.number().nonnegative(), z.number().nonnegative()]).optional(),
  events: z.array(event).max(180).default([]),
  performances: z
    .array(z.strictObject({ player: key, ...counter }))
    .max(60)
    .default([]),
});
const club = z.strictObject({
  id: key,
  identity: key.optional(),
  name: label,
  country: text().optional(),
  stadium: text().optional(),
  stadiumId: key.optional(),
  stadiumCapacity: z.int().min(1).max(500000).optional(),
  seats: z.int().min(1).max(500000).optional(),
  builtYear: z.int().min(1800).max(9999).optional(),
  rebuiltYear: z.int().min(1800).max(9999).optional(),
  pitchMetres: z.tuple([z.number().min(90).max(120), z.number().min(45).max(90)]).optional(),
  staff: text(12000).optional(),
  facilities: text(800).optional(),
  youth: text(700).optional(),
  goals: text(600).optional(),
  lat: z.number().min(-90).max(90).optional(),
  lon: z.number().min(-180).max(180).optional(),
  national: z.boolean().optional(),
});
const table = z.strictObject({
  competitionId: key.optional(),
  competition: label,
  team: key,
  name: label,
  position: count,
  played: count,
  points: z.int(),
  won: count.optional(),
  drawn: count.optional(),
  lost: count.optional(),
  for: count.optional(),
  against: count.optional(),
  stage: text().optional(),
  outcome: text().optional(),
});
const transfer = z.strictObject({
  day,
  player: key,
  from: label,
  to: label,
  loan: z.boolean().optional(),
  fee: amount.optional(),
});
const honour = z.strictObject({
  title: label,
  kind: z.enum(['title', 'final', 'record', 'legend', 'match', 'award']),
  player: key.optional(),
  match: key.optional(),
  story: text(1300).optional(),
  video: film.optional(),
});
export const datasets = [
  'players',
  'stats',
  'history',
  'matches',
  'tables',
  'clubs',
  'transfers',
  'finances',
  'honours',
] as const;
export const snapshot = z
  .strictObject({
    format: z.literal('ovateo.fm/1'),
    game: z.enum(['FM26', 'FM27']),
    build: z.enum(builds),
    schema: key,
    parser: z.enum(['fmsave/0.25.0', 'ovateo/1']),
    world: key,
    day,
    season: label,
    manager: text().optional(),
    club: key,
    team: key,
    league: text().optional(),
    station: key.optional(),
    coverage: z
      .partialRecord(z.enum(datasets), z.enum(['read', 'partial', 'missing', 'excluded', 'editorial']))
      .default({}),
    players: z.array(player).max(1500).default([]),
    stats: z.array(seasonStats).max(12000).default([]),
    history: z
      .array(stats.extend({ year: z.int().min(1800).max(9999) }))
      .max(12000)
      .default([]),
    matches: z.array(match).max(1000).default([]),
    tables: z.array(table).max(1200).default([]),
    clubs: z.array(club).max(128).default([]),
    transfers: z.array(transfer).max(1500).default([]),
    honours: z.array(honour).max(200).default([]),
    finances: z
      .array(
        z.strictObject({
          month: day,
          budget: amount.optional(),
          income: amount.optional(),
          expenses: amount.optional(),
          balance: amount.optional(),
          currency: text(16).optional(),
        }),
      )
      .max(300)
      .default([]),
  })
  .superRefine((x, ctx) => {
    const fail = (message: string) => ctx.addIssue({ code: 'custom', message });
    if (!x.build.startsWith(x.game.slice(2) + '.')) fail('build');
    for (const rows of [x.players, x.clubs, x.matches]) if (!unique(rows.map((r) => r.id))) fail('duplicate');
    const matches = new Map(x.matches.map((m) => [m.id, m]));
    const incoming = new Map<string, number>();
    for (const m of x.matches) {
      if (!m.advancesTo) continue;
      const next = matches.get(m.advancesTo);
      const n = (incoming.get(m.advancesTo) ?? 0) + 1;
      incoming.set(m.advancesTo, n);
      if (
        !next ||
        next.day <= m.day ||
        (next.competitionId ?? next.competition) !== (m.competitionId ?? m.competition) ||
        n > 2
      )
        fail('bracket');
    }
    const ids = new Set(x.players.map((p) => p.id));
    if (
      [
        ...x.stats,
        ...x.history,
        ...x.transfers,
        ...x.matches.flatMap((m) => [...m.performances, ...m.events]),
        ...x.honours,
      ].some((r) => r.player && !ids.has(r.player))
    )
      fail('player');
    if (
      x.matches.some(
        (m) =>
          (m.homeGoals === undefined) !== (m.awayGoals === undefined) ||
          (m.day > x.day && (m.homeGoals !== undefined || m.events.length || m.performances.length)),
      )
    )
      fail('score');
    if (x.history.some((h) => h.year > Number(x.day.slice(0, 4)))) fail('future');
    if (
      x.transfers.some((t) => t.day > x.day) ||
      x.finances.some((t) => t.month > x.day) ||
      x.players.some((p) => p.born && p.born > x.day)
    )
      fail('future');
  });
export type Snapshot = z.infer<typeof snapshot>;
type Match = Snapshot['matches'][number];

/** Recheck edges after combining saves. Split deep draws into linked sections without omitting early ties. */
export function cupTree(games: Match[]) {
  const byId = new Map(games.map((m) => [m.id, m]));
  const parents = new Map<string, Match[]>();
  const children = new Set<string>();
  for (const m of games) {
    const next = m.advancesTo && byId.get(m.advancesTo);
    if (
      !next ||
      next.day <= m.day ||
      (next.competitionId ?? next.competition) !== (m.competitionId ?? m.competition)
    )
      continue;
    const list = parents.get(next.id) ?? [];
    if (list.length >= 2) continue;
    list.push(m);
    parents.set(next.id, list);
    children.add(m.id);
  }
  const roots = games.filter((m) => parents.has(m.id) && !children.has(m.id));
  const earlier = new Map<string, Match[]>(),
    later = new Map<string, string>();
  // Each edge points to a strictly later day, and each match can feed at most one other match.
  for (const root of roots) {
    const pending = [{ game: root, depth: 1 }];
    while (pending.length) {
      const { game, depth } = pending.pop()!;
      const before = parents.get(game.id);
      if (!before) continue;
      if (depth === 8) {
        earlier.set(game.id, before);
        parents.delete(game.id);
        for (const g of before) {
          later.set(g.id, root.id);
          roots.push(g);
        }
      } else for (const g of before) pending.push({ game: g, depth: depth + 1 });
    }
  }
  return { roots, parents, earlier, later };
}

export type Player = Snapshot['players'][number];
export const readerViews = ['datacenter', 'development', 'practiceManager'] as const;
// Pictures are separately selected, public creator assets. There is deliberately
// no URL, filename or image field in a save packet.
export const facilityFields = [
  'reputationFM',
  'trainingLevel',
  'academyLevel',
  'youthCoaching',
  'recruitment',
] as const;
const level = z.int().min(1).max(10).optional();
const ground = z.strictObject({
  reputationFM: level,
  trainingLevel: level,
  academyLevel: level,
  youthCoaching: level,
  recruitment: level,
  stadiumPhoto: z.uuid().optional(),
  hideStadiumPack: z.boolean().optional(),
  trainingPhoto: z.uuid().optional(),
  crest: z.uuid().optional(),
  city: text(80).optional(),
  capacity: z.int().min(1).max(500000).optional(),
  opened: z.int().min(1800).max(9999).optional(),
  surface: text(80).optional(),
  training: text(420).optional(),
  stationStory: text(1500).optional(),
  residence: text(120).optional(),
  coachAwards: text(300).optional(),
});
export type Ground = z.infer<typeof ground>;
export const portraitFinishes = ['blue', 'bronze', 'silver', 'gold', 'red'] as const;
export const portraitMetrics = [
  'appearances',
  'goals',
  'assists',
  'contributions',
  'minutes',
  'starts',
  'rating',
  ...seasonDetails,
] as const;
export const portraitScopes = [
  'season',
  'league',
  'cup',
  'continental',
  'non_competitive',
  'clubLeague',
] as const;
export const careerMetrics = ['appearances', 'goals', 'assists', 'contributions', 'minutes'] as const;
const background = z.union([z.enum(['none', ...portraitFinishes]), z.uuid()]);
export const maxPortraitRules = 16;
export const maxBackgroundImages = 5;
export const portraitStyle = z
  .strictObject({
    base: background.default('none'),
    hidden: z.boolean().default(false),
    carry: z.boolean().default(true),
    custom: z.array(z.uuid()).max(maxBackgroundImages).refine(unique).default([]),
    rules: z
      .array(
        z
          .strictObject({
            scope: z.enum(portraitScopes),
            metric: z.enum(portraitMetrics),
            minimum: z.number().positive().max(1000000),
            background,
          })
          .refine(
            (r) =>
              (r.scope !== 'clubLeague' || careerMetrics.some((m) => r.metric === m)) &&
              (r.metric !== 'rating' || r.minimum <= 10) &&
              (['rating', 'expectedGoals', 'expectedAssists', 'distanceKm'].includes(r.metric) ||
                Number.isInteger(r.minimum)),
          ),
      )
      .max(maxPortraitRules)
      .default([]),
    overrides: z
      .array(z.strictObject({ player: key, background }))
      .max(1500)
      .refine((rows) => unique(rows.map((r) => r.player)))
      .default([]),
  })
  .refine((s) =>
    [s.base, ...s.rules.map((r) => r.background), ...s.overrides.map((o) => o.background)].every(
      (id) => id === 'none' || portraitFinishes.some((f) => f === id) || s.custom.includes(id),
    ),
  );
export type PortraitStyle = z.infer<typeof portraitStyle>;
export type PortraitRule = PortraitStyle['rules'][number];
export { resolvePortraits, type PortraitResult } from './fm-portraits';
export const edition = z.strictObject({
  portraitStyle: portraitStyle.optional(),
  ground: ground.optional(),
  /** Only the exact images reviewed by the editor, never future catalogue additions. */
  photoSelection: z.array(key).max(121).refine(unique).optional(),
  afterword: text(3000).optional(),
  venues: z
    .array(z.strictObject({ stadium: text(), home: label, image: z.uuid() }))
    .max(64)
    .refine((rows) => unique(rows.map((v) => JSON.stringify([v.stadium, v.home]))))
    .optional(),
  portraits: z
    .array(z.strictObject({ player: key, image: z.uuid() }))
    .max(120)
    .refine((rows) => unique(rows.map((r) => r.player)))
    .optional(),
  favourites: z.array(key).max(8).refine(unique).optional(),
  views: z.array(z.enum(readerViews)).max(readerViews.length).refine(unique).optional(),
  question: z.uuid().optional(),
  cover: z.uuid().nullable().optional(),
  thumbnail: z.uuid().nullable().optional(),
  paperQuotes: z.array(z.uuid()).max(12).refine(unique).optional(),
  paperPeriod: z.enum(['month', 'season']).optional(),
  headline: text(170).default(''),
  teaser: text(320).default(''),
  story: text(14000).default(''),
  video: film.default(''),
  paper: text(32000).default(''),
  sections: z
    .array(z.enum(sections))
    .default(sections.filter((k) => !['fees', 'wages', 'budget'].includes(k))),
  intermediate: z.boolean().default(false),
  source: text(500).default(''),
  correction: text(500).default(''),
});
export type Edition = z.infer<typeof edition>;

/** A save-local row may be reused for a different player or ground. */
export function carryPictures(before: Snapshot, after: Snapshot, old: Edition) {
  const original = before.clubs.find((c) => c.id === before.club);
  const club = after.clubs.find((c) => c.id === after.club);
  const sameClub = before.club === after.club && original?.identity === club?.identity;
  const sameGround =
    original?.stadiumId || club?.stadiumId
      ? original?.stadiumId === club?.stadiumId
      : original?.stadium === club?.stadium;
  const roster = new Map(after.players.map((p) => [p.id, p]));
  const retained = new Set<string>();
  for (const p of before.players) {
    const next = roster.get(p.id);
    if (next && next.identity === p.identity && next.born === p.born && (p.identity || p.name === next.name))
      retained.add(p.id);
  }
  return {
    ground:
      sameClub && old.ground
        ? {
            ...old.ground,
            stadiumPhoto: sameGround ? old.ground.stadiumPhoto : undefined,
          }
        : undefined,
    portraits: old.portraits?.filter((p) => retained.has(p.player)),
    portraitStyle: old.portraitStyle && {
      ...old.portraitStyle,
      overrides: old.portraitStyle.overrides.filter((o) => retained.has(o.player)),
    },
    favourites: old.favourites?.filter((id) => retained.has(id)),
    venues: old.venues?.filter((v) => {
      const belongs = (m: Match) => m.stadium === v.stadium && m.home === v.home;
      const from = before.matches.filter(belongs);
      const to = after.matches.filter(belongs);
      return from.length && to.length && new Set([...from, ...to].map((m) => m.stadiumId)).size === 1;
    }),
  };
}
// Presentation controls only. The normal per-section rules still decide which data may be read.
export function viewEnabled(edition: Edition, view: (typeof readerViews)[number]) {
  if (edition.views && !edition.views.includes(view)) return false;
  const has = (k: Section) => edition.sections.includes(k);
  if (view === 'development') return has('profiles');
  return has('squad') && (view !== 'practiceManager' || has('community'));
}
export const bookInput = z.strictObject({
  title: label,
  slug: z.string().regex(/^[a-z0-9][a-z0-9-]{1,58}$/),
  description: text(800).default(''),
  color: z
    .string()
    .regex(/^#[a-f\d]{6}$/i)
    .default('#174e41'),
  cover: z.uuid().nullable().default(null),
  featured: z.boolean().default(false),
  mode: z.enum(['career', 'simulation']).default('career'),
  guest_lineup: z.boolean().default(false),
  founders: z.boolean().default(false),
  founder_limit: z.int().min(1).max(10000).default(20),
});
export type Book = z.infer<typeof bookInput> & { id: string; archived: boolean; handle: string };
export const accessRule = z.strictObject({
  section: z.enum(['book', ...sections]),
  season: text().default(''),
  episode: count.default(0),
  audience: z.enum(['public', 'follow', 'member', 'offer']),
  tier_id: z.uuid().nullable().default(null),
  product_id: z.uuid().nullable().default(null),
  pass_id: z.uuid().nullable().default(null),
  terms: text(800).default(''),
});
export type Rule = z.infer<typeof accessRule>;
export const positionUnits = ['GK', 'D', 'M', 'F'] as const;
type Unit = (typeof positionUnits)[number];
export function positionUnit(p: Player): Unit | undefined {
  const pos = p.position?.toUpperCase().trim();
  if (!pos) return;
  if (/^(GK|TW|TOR|GOL|GOALKEEPER)/.test(pos)) return 'GK';
  if (/^(ST|CF|FW|ANG|SC|ATT|MS|LF|RF)/.test(pos)) return 'F';
  if (/^(DM|AM|M|OM|ZM|LM|RM)/.test(pos)) return 'M';
  if (/^(D|V|IV|AV|LV|RV|WB|CB|LB|RB)/.test(pos)) return 'D';
}
const metricWeights = z.strictObject({ minutes: count, goals: count, assists: count, appearances: count });
export const roundInput = z.strictObject({
  kind: z.enum(['scouts', 'manager', 'quiz', 'board', 'sponsor']),
  title: label,
  deadline: z.iso.datetime({ offset: true }),
  zone: text(80)
    .refine((timeZone) => {
      try {
        new Intl.DateTimeFormat('de', { timeZone });
        return true;
      } catch {
        return false;
      }
    })
    .default('UTC'),
  players: z.array(key).max(1500).refine(unique).default([]),
  metric: z.enum(metrics).default('minutes'),
  target: day.optional(),
  team: key.optional(),
  choices: z.array(label).max(12).refine(unique).default([]),
  answer: count.optional(),
  quorum: count.default(1),
  tie: z.enum(['creator', 'reject', 'repeat']).default('creator'),
  secret: z.boolean().default(true),
  binding: z.boolean().default(false),
  members: z.boolean().default(false),
  terms: text(1700).default(''),
  captain: z.int().min(1).max(5).default(2),
  changes: count.default(0),
  positionWeights: z
    .strictObject({ GK: metricWeights, D: metricWeights, M: metricWeights, F: metricWeights })
    .optional(),
  weights: metricWeights.default({ minutes: 0, goals: 5, assists: 3, appearances: 1 }),
  slots: z.int().min(1).max(1000).default(1),
  limit: z.int().min(1).max(100).default(1),
  days: z.int().min(1).max(3650).default(90),
  start: z.iso.datetime({ offset: true }).optional(),
  allocation: z.enum(['direct', 'application']).default('direct'),
  guaranteed: z.boolean().default(false),
  product: z.uuid().optional(),
  tier: z.uuid().optional(),
  proposal: z.uuid().optional(),
});
export type Rules = z.infer<typeof roundInput>;
export const contribution = z.strictObject({
  text: text(1600).default(''),
  name: text(48).default(''),
  consent: z.boolean().default(false),
  quoted: z.boolean().default(false),
  publishTeam: z.boolean().optional(),
  paperConsent: z.boolean().optional(),
  showMembership: z.boolean().optional(),
  player: key.optional(),
  players: z.array(key).max(20).refine(unique).default([]),
  captain: key.optional(),
  formation: z.enum(['4-3-3', '4-4-2', '3-5-2', '4-2-3-1']).optional(),
  best: z.boolean().default(false),
  position: text(60).optional(),
  role: text(80).optional(),
  estimate: amount.min(0).optional(),
  video: film.optional(),
  choice: count.optional(),
});
export type Entry = z.infer<typeof contribution> & { used?: number };
export type TeamImage = {
  name: string;
  src: string;
  credit: string;
  year?: number;
  rights?: { file: string; license: string; link: string };
};
export type TeamImages = Record<string, TeamImage>;
export type TeamMatch = { image: string; player?: string };
export type GroundPoint = { lat: number; lon: number; city: string; region: string; stadium: string };
export type Frame = {
  /** Resolved from the visible snapshot. Rules and unused uploads stay in Studio. */
  portraitBackgrounds?: Record<string, string>;
  places?: { home?: GroundPoint; games?: Record<string, GroundPoint> };
  teamMatches?: TeamMatch[];
  id: string;
  lineage: string;
  episode: number;
  revision: number;
  season: string;
  day: string;
  imported_at: string;
  release_at: string | null;
  scheduled_at?: string;
  schedule_error?: string;
  withdrawn_at: string | null;
  editorial: Edition;
  data: Snapshot;
  /** Public photo slugs only. The database keys stay in the Studio. */
  stadiumPhotos?: { home?: string; games?: Record<string, string> };
};
export const entityTypes = ['player', 'team', 'club', 'competition', 'matches'] as const;
export type EntityType = (typeof entityTypes)[number];

// Use exactly the identifiers present in this packet. A missing entity is never matched by name.
export function entityNames(s: Snapshot, kind: EntityType) {
  const rows = new Map<string, string>();
  const add = (id: string | undefined, name?: string) => {
    if (id && (name || !rows.has(id))) rows.set(id, name || '#' + id);
  };
  switch (kind) {
    case 'player':
      for (const p of s.players) add(p.id, p.name);
      break;
    case 'club':
      add(s.club);
      for (const c of s.clubs) add(c.id, c.name);
      for (const p of s.players) add(p.club);
      break;
    case 'team':
      add(s.team);
      for (const p of s.players) add(p.team);
      for (const row of [...s.stats, ...s.history]) add(row.team);
      for (const m of s.matches) {
        add(m.homeId, m.home);
        add(m.awayId, m.away);
      }
      for (const table of s.tables) add(table.team, table.name);
      break;
    case 'competition':
      for (const row of [...s.tables, ...s.matches]) add(row.competitionId, row.competition);
      break;
    case 'matches':
      for (const m of s.matches) add(m.id, m.day + ' · ' + m.home + ' – ' + m.away);
      break;
  }
  return rows;
}
function changedReferences(before: Snapshot | undefined, after: Snapshot) {
  if (!before) return [];
  const conflicts: { value: string; from: string; to: string }[] = [];
  for (const kind of entityTypes) {
    if (kind === 'player') continue;
    const old = entityNames(before, kind);
    for (const [id, label] of entityNames(after, kind)) {
      const original = old.get(id);
      if (original && original !== label && original !== '#' + id && label !== '#' + id)
        conflicts.push({ value: kind + ':' + id, from: original, to: label });
    }
  }
  return conflicts;
}

export function changes(before: Snapshot | undefined, after: Snapshot) {
  const prior = new Map(before?.players.map((p) => [p.id, p]));
  return {
    added: after.players.filter((p) => !prior.has(p.id)).length,
    missing: before?.players.filter((p) => !after.players.some((n) => n.id === p.id)).length ?? 0,
    references: changedReferences(before, after),
    conflicts: after.players
      .filter((p) => {
        const old = prior.get(p.id);
        return (
          old &&
          ((old.identity && p.identity && old.identity !== p.identity) ||
            (old.born && p.born && old.born !== p.born) ||
            old.name !== p.name)
        );
      })
      .map((p) => p.id),
    matches: after.matches.filter((m) => !before?.matches.some((n) => n.id === m.id)).length,
    backdated: !!before && after.day <= before.day,
  };
}
export function remap(data: Snapshot, from: string, to: string, kind: EntityType = 'player') {
  const ids = entityNames(data, kind);
  if (!ids.has(from) || ids.has(to)) throw Error('identity');
  const cp = structuredClone(data);
  if (kind !== 'player') {
    if (kind === 'team') {
      if (cp.team === from) cp.team = to;
      for (const p of [...cp.players, ...cp.stats, ...cp.history, ...cp.tables])
        if (p.team === from) p.team = to;
      for (const m of cp.matches) {
        if (m.homeId === from) m.homeId = to;
        if (m.awayId === from) m.awayId = to;
      }
    } else if (kind === 'club') {
      if (cp.club === from) cp.club = to;
      for (const c of cp.clubs) if (c.id === from) c.id = to;
      for (const p of cp.players) if (p.club === from) p.club = to;
    } else if (kind === 'competition') {
      for (const r of [...cp.tables, ...cp.matches]) if (r.competitionId === from) r.competitionId = to;
    } else {
      for (const m of cp.matches) {
        if (m.id === from) m.id = to;
        if (m.advancesTo === from) m.advancesTo = to;
      }
      for (const h of cp.honours) if (h.match === from) h.match = to;
    }
    return snapshot.parse(cp);
  }
  for (const p of cp.players) if (p.id === from) p.id = to;
  for (const row of [
    ...cp.stats,
    ...cp.history,
    ...cp.transfers,
    ...cp.honours,
    ...cp.matches.flatMap((m) => [...m.events, ...m.performances]),
  ])
    if (row.player === from) row.player = to;
  return snapshot.parse(cp);
}
export function leagueDelta(
  a: Snapshot,
  b: Snapshot,
  team: string,
  id: string,
  metric: Metric,
  target: string,
) {
  if (
    a.season !== b.season ||
    a.world !== b.world ||
    a.day > b.day ||
    a.team !== team ||
    b.team !== team ||
    a.club !== b.club ||
    a.league !== b.league
  )
    throw Error('context');
  if (b.day !== target) throw Error('target');
  const get = (x: Snapshot) => {
    const p = x.players.find((p) => p.id === id);
    if (!p || p.team !== team) throw Error('team');
    const rows = x.stats.filter((s) => s.player === id && s.team === team && s.kind === 'league');
    const n = rows[0]?.[metric];
    if (rows.length !== 1 || n === undefined) throw Error('missing');
    return n;
  };
  const delta = get(b) - get(a);
  if (delta < 0) throw Error('counter');
  return delta;
}
// A formation can be missing or free text in a source. Only draw a full outfield ten.
export function pitchShape(value?: string) {
  return value &&
    /^[1-9](?:-[1-9]){1,5}$/.test(value) &&
    value.split('-').reduce((n, x) => n + Number(x), 0) === 10
    ? value
    : undefined;
}

export function managerIntervals(frames: Frame[], id: string) {
  const rows: { start: Frame; end: Frame; minutes?: number; goals?: number; assists?: number }[] = [];
  let previous: Frame | undefined;
  for (const f of frames) {
    const d = f.data;
    if (!d.manager || !d.players.some((p) => p.id === id && p.team === d.team)) {
      previous = undefined;
      continue;
    }
    const a = previous?.data;
    if (
      previous &&
      a &&
      a.manager === d.manager &&
      a.station === d.station &&
      a.season === d.season &&
      a.club === d.club &&
      a.team === d.team &&
      a.league === d.league &&
      a.world === d.world
    ) {
      const delta = (k: Metric) => {
        try {
          return leagueDelta(a, d, d.team, id, k, d.day);
        } catch {
          return undefined;
        }
      };
      rows.push({
        start: previous,
        end: f,
        minutes: delta('minutes'),
        goals: delta('goals'),
        assists: delta('assists'),
      });
    }
    previous = f;
  }
  return rows;
}
export function evaluate(r: Rules, a: Snapshot, b: Snapshot, answers: Entry[]) {
  const scores = r.players
    .map((id) => {
      const delta = (m: Metric) => leagueDelta(a, b, r.team ?? a.team, id, m, r.target!);
      // Resolve the position at the start of the round, before any transfer or role change.
      const player = r.positionWeights && a.players.find((p) => p.id === id);
      const category = player && positionUnit(player);
      const weights = (category && r.positionWeights?.[category]) || r.weights;
      const score =
        r.kind === 'manager'
          ? metrics.reduce((n, k) => n + (weights[k] ? delta(k) * weights[k] : 0), 0)
          : delta(r.metric);
      return { id, score, votes: answers.filter((e) => e.player === id).length };
    })
    .sort((x, y) => y.score - x.score);
  const winners = scores.filter((s) => s.score === scores[0]?.score);
  const correct = winners.reduce((n, w) => n + w.votes, 0);
  return {
    scores,
    winners: winners.map((w) => w.id),
    correct,
    total: answers.length,
    percent: answers.length ? (correct * 100) / answers.length : null,
    lead: scores.length > 1 ? scores[0]!.score - scores[1]!.score : null,
  };
}
export function points(scores: { id: string; score: number }[], entry: Entry, bonus: number) {
  return entry.players.reduce(
    (sum, id) => sum + (scores.find((s) => s.id === id)?.score ?? 0) * (entry.captain === id ? bonus : 1),
    0,
  );
}
export function ballot(r: Rules, answers: Entry[]) {
  const counts = r.choices.map((_, i) => answers.filter((e) => e.choice === i).length);
  const winners = counts.flatMap((n, i) => (n === Math.max(...counts) ? [i] : []));
  return {
    counts,
    total: answers.length,
    quorum: answers.length >= r.quorum,
    winners: answers.length >= r.quorum && winners.length === 1 ? winners : [],
    tie: winners.length > 1 ? r.tie : null,
  };
}
export function milestoneIndex(frames: Frame[], only?: string) {
  const result = new Map<string, { kind: string; frame: string; day: string }[]>();
  const previous = new Map<string, Player>();
  for (const f of frames) {
    const stats = new Map<string, Snapshot['stats']>();
    for (const row of f.data.stats) {
      if (only && row.player !== only) continue;
      const rows = stats.get(row.player) ?? [];
      rows.push(row);
      stats.set(row.player, rows);
    }
    const titles = new Set(f.data.honours.filter((h) => h.kind === 'title').map((h) => h.player));
    for (const p of f.data.players) {
      if (only && p.id !== only) continue;
      const prior = previous.get(p.id);
      const all = stats.get(p.id) ?? [];
      const rows = all.filter((s) => s.team === f.data.team && s.kind === 'league');
      const events = [
        rows.some((s) => (s.appearances ?? 0) > 0) && 'debut',
        rows.some((s) => (s.goals ?? 0) > 0) && 'goal',
        all.some((s) => s.kind === 'international' && (s.appearances ?? 0) > 0) && 'international',
        p.captain && 'captain',
        p.retired && 'retired',
        p.awards?.length && 'award',
        p.contract && p.contract !== prior?.contract && 'contract',
        prior?.club && p.club && p.club !== prior.club && 'transfer',
        titles.has(p.id) && 'title',
      ];
      previous.set(p.id, p);
      const list = result.get(p.id) ?? [];
      for (const kind of events)
        if (kind && !list.some((e) => e.kind === kind)) list.push({ kind, frame: f.id, day: f.day });
      result.set(p.id, list);
    }
  }
  return result;
}
export function milestones(frames: Frame[], id: string) {
  return milestoneIndex(frames, id).get(id) ?? [];
}
export type Offer = {
  kind: 'tier' | 'product' | 'pass';
  id: string;
  price_id: string;
  currency: string;
  interval: string;
  amount: number;
  name: string;
};
export type PublicEntry = {
  id: string;
  card?: {
    title: string;
    kind: string;
    season: string;
    stand: string;
    video?: string;
    corrected?: boolean;
    points?: number;
    outcome?: string;
  };
  decisions?: {
    target?: string;
    player?: string;
    status: string;
    stand: string;
    note: string;
    video: string;
  }[];
  book_id?: string;
  area?: string;
  kind: string;
  body: Entry;
  state: string;
  parent_id: string | null;
  snapshot_id: string;
  round_id: string | null;
  created_at: string;
  mine: boolean;
  approval: boolean;
  founder?: boolean;
  foundingMember?: boolean;
};
export type Result = Partial<ReturnType<typeof evaluate> & Omit<ReturnType<typeof ballot>, 'winners'>> & {
  choice?: number;
  outcome?: string;
  video?: string;
  corrected?: boolean;
  votes?: number[];
};
export type Round = {
  id: string;
  live?: number[];
  rules: Rules;
  snapshot_id: string;
  created_at: string;
  resolved_id: string | null;
  published_at: string | null;
  result: Result | null;
  mine?: PublicEntry;
  eligible?: boolean;
  occupied?: Record<string, number>;
  ranking?: {
    name: string;
    points: number;
    mine: boolean;
    participant: number;
    rank?: number;
    winner?: boolean;
    team?: { players: string[]; captain?: string };
  }[];
  error?: string;
  participants?: number;
};
// Only the already-authorised public ranking and the reader's own points
// participate. Never use a display name as identity or infer a hidden score.
export function seasonStandings(rounds: Round[], frames: Pick<Frame, 'id' | 'season'>[]) {
  const seasons = new Map(frames.map((f) => [f.id, f.season]));
  const groups = new Map<
    string,
    {
      season: string;
      kind: 'scouts' | 'manager';
      scores: Map<number, { name: string; mine: boolean; points: number; rounds: string[] }>;
    }
  >();
  for (const r of rounds) {
    const season = seasons.get(r.snapshot_id),
      kind = r.rules.kind;
    if (
      !season ||
      !r.published_at ||
      !r.resolved_id ||
      !seasons.has(r.resolved_id) ||
      !r.result ||
      !r.ranking?.length ||
      (kind !== 'scouts' && kind !== 'manager')
    )
      continue;
    const key = JSON.stringify([season, kind]);
    const group = groups.get(key) ?? { season, kind, scores: new Map() };
    for (const x of r.ranking) {
      const current = group.scores.get(x.participant) ?? {
        name: x.name,
        mine: x.mine,
        points: 0,
        rounds: [],
      };
      current.points += x.points;
      current.rounds.push(r.id);
      group.scores.set(x.participant, current);
    }
    groups.set(key, group);
  }
  return [...groups].map(([key, { season, kind, scores }]) => {
    let rank = 0;
    const rows = [...scores]
      .sort((a, b) => b[1].points - a[1].points)
      .map(([id, row], i, list) => {
        if (!i || list[i - 1]![1].points !== row.points) rank = i + 1;
        return { ...row, id, rank };
      });
    return { key, season, kind, rows };
  });
}
export type Seat = {
  id: string;
  book_id?: string;
  round_id: string;
  player: string;
  status: string;
  until_at: string;
  created_at: string;
};
export type Reader = { episode: number; favorite: boolean; saved: string[]; topics: string[] };
export type Challenge = {
  id: string;
  status: string;
  host_id: string;
  guest_id: string;
  rules: {
    title: string;
    season: string;
    day: string;
    metric: 'points' | 'goals' | 'won';
    terms: string;
    game: 'FM26' | 'FM27';
  };
  results?: { url: string; name: string; score: number | null }[];
};
export type Issue = {
  id: string;
  lineage: string;
  episode: number;
  day: string;
  season: string;
  intermediate: boolean;
};
export type LineupValue = { player: Pick<Player, 'id' | 'position' | 'name'>; day: string; rating: number };
export type LineupPool = {
  players: { current: LineupValue; best: LineupValue }[];
  teams: { id: string; day: string; name: string; players: string[] }[];
};
export type Magazine = {
  teamImages?: TeamImages;
  portraitProof?: { count: number; active: boolean };
  retained?: boolean;
  quotations?: { text: string; name?: string; lineage: string; episode: number; section: Section }[];
  sources?: Issue[];
  comparison?: Frame;
  lineupPool?: LineupPool;
  question?: {
    id: string;
    title: string;
    path: string;
    forumId: string;
    canWrite: boolean;
    needsName: boolean;
    round: {
      starts_at: string;
      ends_at: string;
      state: import('./forum').RoundState;
      prices: { currency: string; amount_minor: number }[];
      answer_days: number;
      question_count: number;
      answered_count: number;
      paid_open_count: number | null;
    };
  };
  book: Book;
  creator: { id: string; handle: string; name: string; currency: string };
  frames: Frame[];
  earlier?: Frame[];
  historyLimited?: boolean;
  index: Issue[];
  /** The next accessible issue only. No future editorial or game data. */
  nextLineage?: string;
  archive: (Issue & {
    headline: string;
    correction: string;
    video: string;
    thumbnail?: string | null;
    revision: number;
  })[];
  locked: (Rule & { teaser: string; issue: number })[];
  offers: Offer[];
  rounds: Round[];
  entries: PublicEntry[];
  seats: Seat[];
  reader: Reader | null;
  challenges: Challenge[];
  shared?: Entry;
};
export type Overlay = { color: string; position: string; duration: number };
export type Signal = {
  poll?: string;
  kind: string;
  title: string;
  text: string;
  day?: string;
  quote?: string;
  name?: string;
};
export type PressMaterial = {
  rows: { id: string; episode: number; day: string }[];
  names: [string, string][];
  moves: Snapshot['transfers'];
  awards: string[];
  games: Pick<
    Snapshot['matches'][number],
    'id' | 'day' | 'home' | 'away' | 'homeGoals' | 'awayGoals' | 'competition' | 'report'
  >[];
};
export type Studio = {
  teamImages?: TeamImages;
  questions?: { id: string; title: string }[];
  index: {
    id: string;
    day: string;
    episode: number;
    season: string;
    revision: number;
    withdrawn: boolean;
    published?: boolean;
  }[];
  enabled: boolean;
  active: boolean;
  books: Book[];
  frames: Frame[];
  rules: Rule[];
  rounds: Round[];
  entries: PublicEntry[];
  seats: Seat[];
  challenges: Challenge[];
  paused: boolean;
  overlay: Overlay;
  queue: number;
  reports: Record<string, string | number | null>[];
};
export type Album = { owner: string; editable: boolean; players: string[] };
export type AlbumLink = Pick<Book, 'title' | 'handle' | 'slug'> & {
  stand: string;
  episode: number;
  season: string;
  day: string;
};
export type Library = {
  albums?: AlbumLink[];
  before?: string;
  retained?: { handle: string; slug: string; title: string; section: string }[];
  books: (Book & Reader)[];
  personal: Snapshot | null;
  notices: {
    id: string;
    book_id: string;
    kind: string;
    created_at: string;
    issues?: { stand: string; episode: number; headline: string }[];
  }[];
  entries: PublicEntry[];
  seats: Seat[];
};

export function scopeRules(rules: Rule[], s: { season: string; episode: number }) {
  const relevant = rules.filter(
    (r) => (!r.season || r.season === s.season) && (!r.episode || r.episode === s.episode),
  );
  return (section: Rule['section']) => {
    const matching = relevant.filter((r) => r.section === section || r.section === 'book');
    if (!matching.length) return [];
    // Most specific scope overrides its parent. Independent grants at that scope are alternatives.
    const specificity = (r: Rule) =>
      Number(!!r.episode) * 4 + Number(!!r.season) * 2 + Number(r.section !== 'book');
    const top = Math.max(...matching.map(specificity));
    const group = matching.filter((r) => specificity(r) === top);
    return group;
  };
}
