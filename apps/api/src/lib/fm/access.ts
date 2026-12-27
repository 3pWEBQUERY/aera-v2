import {
  sections,
  resolvePortraits,
  scopeRules,
  type Frame,
  type Rule,
  type Section,
  type Snapshot,
  type Edition,
  type Book,
  type Offer,
} from '@aera/core/fm';
import { locateGrounds } from './locations';
import { approvedTeam } from './team-art';
import { illustrateStadiums } from '@aera/core/fm-stadiums';
import type { DbLike, fm_books, fm_snapshots } from '@aera/db';
import { notFound, Problem } from '../problem';
import { paidOffersVisible } from '../creators';

export const conflict = (code: string) => new Problem(409, 'fm_' + code, 'Vereinsheft');
export const published = () => ({ release_at: { lte: new Date() }, withdrawn_at: null });
export const date = (d: Date) => d.toISOString().slice(0, 10);
// Keep the current packet and as much contiguous history as fits, including records predating the size column.
export function windowIds(rows: { id: string; packet_bytes: number | null }[]) {
  let size = 0;
  const ids: string[] = [];
  for (const row of rows.slice(-48).reverse()) {
    size += row.packet_bytes ?? 4194304;
    if (ids.length && size > 6 * 1024 * 1024) break;
    ids.unshift(row.id);
  }
  return ids;
}
export const byDate = [{ game_day: 'asc' }, { episode: 'asc' }, { id: 'asc' }] as const;
export const bookView = (b: fm_books, handle: string): Book => ({
  id: b.id,
  title: b.title,
  slug: b.slug,
  description: b.description,
  featured: b.featured,
  cover: b.cover,
  color: b.color,
  guest_lineup: b.guest_lineup,
  founders: b.founders,
  founder_limit: b.founder_limit,
  archived: b.archived,
  mode: b.mode as Book['mode'],
  handle,
});
export const frame = (s: fm_snapshots): Frame => ({
  id: s.id,
  lineage: s.lineage,
  episode: s.episode,
  revision: s.revision,
  season: s.season,
  day: date(s.game_day),
  imported_at: s.imported_at.toISOString(),
  release_at: s.release_at?.toISOString() ?? null,
  scheduled_at: s.scheduled_at?.toISOString(),
  schedule_error: s.schedule_error ?? undefined,
  withdrawn_at: s.withdrawn_at?.toISOString() ?? null,
  editorial: s.editorial as Edition,
  data: s.content as Snapshot,
});
export async function active(db: DbLike) {
  return (await db.feature_flags.findUnique({ where: { key: 'football' } }))?.enabled === true;
}
export async function publicBook(db: DbLike, book_id: string, buyer?: string) {
  const row = await db.fm_books.findFirst({
    where: {
      id: book_id,
      fm_studios: {
        enabled: true,
        creators: { status: buyer ? { in: ['published', 'deleted'] } : 'published' },
      },
      fm_snapshots: { some: published() },
    },
    include: {
      fm_studios: {
        select: {
          creators: { select: { id: true, name: true, handle: true, default_currency: true, status: true } },
        },
      },
    },
  });
  if (!row) throw notFound();
  if (row.fm_studios.creators.status === 'deleted') {
    if (!buyer || !row.archived) throw notFound();
    const items = await retainedProducts(db, row.creator_id, buyer);
    if (!(await db.fm_rules.count({ where: { book_id, product_id: { in: items } } }))) throw notFound();
  }
  return row;
}
export async function retainedProducts(db: DbLike, creator_id: string, user_id: string) {
  const now = new Date();
  const grants = await db.entitlements.findMany({
    where: {
      creator_id,
      user_id,
      source_type: 'order',
      resource_type: 'product',
      revoked_at: null,
      starts_at: { lte: now },
      OR: [{ ends_at: null }, { ends_at: { gt: now } }],
    },
    select: { resource_id: true },
  });
  return grants.map((x) => x.resource_id);
}
export async function rights(db: DbLike, creator_id: string, user_id?: string, preview?: string) {
  if (preview)
    return { member: preview === 'member', follow: preview !== 'guest', grants: new Set<string>(), preview };
  const now = new Date();
  const [follow, grants] = user_id
    ? await Promise.all([
        db.follows.count({ where: { user_id, creator_id, unfollowed_at: null } }),
        db.entitlements.findMany({
          where: {
            user_id,
            creator_id,
            revoked_at: null,
            starts_at: { lte: now },
            OR: [{ ends_at: null }, { ends_at: { gt: now } }],
          },
          select: { resource_type: true, resource_id: true },
        }),
      ])
    : ([0, []] as const);
  return {
    member: grants.some((g) => g.resource_type === 'tier'),
    follow: !!follow,
    grants: new Set(grants.map((g) => g.resource_type + ':' + g.resource_id)),
    preview,
  };
}
export type Rights = Awaited<ReturnType<typeof rights>> & { retained?: Set<string> };
export function allowed(r: Rule, a: Rights) {
  return (
    r.audience === 'public' ||
    (r.audience === 'follow' && (a.follow || a.member)) ||
    (r.audience === 'member' && a.member) ||
    (r.tier_id && (a.grants.has('tier:' + r.tier_id) || a.preview === 'member')) ||
    a.grants.has('product:' + r.product_id) ||
    a.grants.has('pass:' + r.pass_id)
  );
}
export function gates(rules: Rule[], a: Rights, s: { season: string; episode: number }) {
  const pick = scopeRules(rules, s);
  return (section: Rule['section']) => {
    const group = pick(section);
    if (a.retained) {
      if (group.some((r) => r.product_id && a.retained!.has(r.product_id))) return [];
      // The ordinary default-open policy must never apply to a closed page.
      return group.length
        ? group
        : [
            {
              section,
              season: '',
              episode: 0,
              audience: 'offer' as const,
              tier_id: null,
              pass_id: null,
              product_id: null,
              terms: '',
            },
          ];
    }
    return group.some((r) => allowed(r, a)) ? [] : group;
  };
}
export function filterFrame(s: fm_snapshots, rules: Rule[], a: Rights) {
  const f = frame(s),
    d = f.data,
    e = f.editorial;
  const gate = gates(rules, a, s);
  const permitted = sections.filter((k) => e.sections.includes(k) && !gate(k).length);
  const has = (s: Section) => permitted.includes(s);
  const players = has('squad') || has('profiles');
  const empty = permitted.length === 0;
  if (empty) return null;
  // Build a fresh response, never place the private record in a page payload.
  const data: Snapshot = {
    ...d,
    world: 'public',
    coverage: {},
    manager: has('cover') || has('journey') ? d.manager : undefined,
    league: has('season') || has('cover') ? d.league : undefined,
    clubs:
      has('club') || has('world') || has('journey') || has('cover')
        ? d.clubs
            .filter((c) => has('world') || c.id === d.club)
            .map((c) =>
              has('club')
                ? { ...c, identity: undefined, stadiumId: undefined }
                : {
                    id: c.id,
                    name: c.name,
                    lat: has('journey') ? c.lat : undefined,
                    lon: has('journey') ? c.lon : undefined,
                  },
            )
        : [],
    players: players
      ? d.players.map((p) =>
          has('profiles')
            ? {
                ...p,
                identity: undefined,
                value: has('fees') ? p.value : undefined,
                wage: has('wages') ? p.wage : undefined,
              }
            : {
                id: p.id,
                name: p.name,
                team: p.team,
                position: p.position,
                group: p.group,
                role: p.role,
                status: p.status,
                loan: p.loan,
              },
        )
      : [],
    stats: players ? d.stats : [],
    history: has('profiles') ? (d.history ?? []) : [],
    tables: has('season') ? d.tables : [],
    matches: has('matches') ? d.matches.map((m) => ({ ...m, stadiumId: undefined })) : [],
    honours: has('honours') ? d.honours : [],
    transfers: has('transfers')
      ? d.transfers.map((t) => ({ ...t, fee: has('fees') ? t.fee : undefined }))
      : [],
    finances: has('budget') ? d.finances : [],
  };
  for (const k of Object.keys(d.coverage) as (keyof Snapshot['coverage'])[])
    if (data[k].length) data.coverage[k] = d.coverage[k];
  const pictures = has('club') && !a.retained;
  const portraits =
    players && !a.retained && e.portraitStyle ? resolvePortraits(data, e.portraitStyle) : undefined;
  const backgrounds =
    portraits &&
    [...portraits]
      .filter(([, choice]) => choice.background !== 'none')
      .map(([id, choice]) => [id, choice.background]);
  const venues = pictures && has('matches') ? e.venues : undefined;
  const illustrated =
    pictures && d.game === 'FM27' && !e.ground?.hideStadiumPack
      ? illustrateStadiums(d, data, venues)
      : { venues };
  return {
    ...f,
    data,
    places: has('journey') ? locateGrounds(d, data, has('club')) : undefined,
    stadiumPhotos: illustrated.stadiumPhotos,
    teamMatches: approvedTeam(d, e, players && !a.retained, pictures),
    portraitBackgrounds: backgrounds?.length ? Object.fromEntries(backgrounds) : undefined,
    editorial: {
      ...e,
      portraitStyle: undefined,
      photoSelection: undefined,
      ground: pictures ? e.ground : undefined,
      venues: illustrated.venues,
      afterword: has('journey') ? e.afterword : undefined,
      portraits: players && !a.retained ? e.portraits : undefined,
      favourites: players && has('journey') ? e.favourites : undefined,
      question: undefined,
      paperQuotes: undefined,
      paperPeriod: has('paper') ? e.paperPeriod : undefined,
      cover: has('cover') ? e.cover : undefined,
      thumbnail: has('archive') && e.video ? e.thumbnail : undefined,
      sections: permitted,
      headline: has('cover') ? e.headline : '',
      story: has('cover') ? e.story : '',
      source: has('archive') ? e.source : '',
      video: has('archive') ? e.video : '',
      paper: has('paper') ? e.paper : '',
      correction: has('archive') ? e.correction : '',
    },
  };
}
export async function offers(db: DbLike, creator_id: string, ids: string[]): Promise<Offer[]> {
  if (!ids.length || !(await paidOffersVisible(db, creator_id))) return [];
  const rows = await db.prices.findMany({
    where: {
      creator_id,
      valid_until: null,
      valid_from: { lte: new Date() },
      OR: [
        { tier_id: { in: ids }, tiers: { status: 'published' } },
        { product_id: { in: ids }, products: { status: 'published', deleted_at: null } },
        { pass_id: { in: ids }, passes: { status: 'published' } },
      ],
    },
    include: { tiers: true, products: true, passes: true },
  });
  return rows.map((p) => ({
    id: (p.tier_id ?? p.product_id ?? p.pass_id)!,
    kind: p.tier_id ? 'tier' : p.product_id ? 'product' : 'pass',
    name: p.tiers?.name ?? p.products?.name ?? p.passes?.hours + ' h',
    amount: Number(p.amount_minor),
    currency: p.currency,
    price_id: p.id,
    interval: p.billing_interval,
  }));
}
