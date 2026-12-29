import { opensLater } from '@aera/core/page';
import { POST_SORTS } from '@aera/core/post-display';
import type { creators, DbLike, Prisma } from '@aera/db';
import { z } from 'zod';
import { commentCounts } from './comments';
import { postInclude, readable, type PostRow, type Viewer } from './posts';
import { Problem } from './problem';
import { pageQuery } from './pagination';

const postTypes = ['text', 'image', 'video', 'audio', 'file', 'poll', 'link'] as const;
export const archiveQuery = pageQuery.extend({
  archive: z.literal('1').optional(),
  sort: z.enum([...POST_SORTS, 'comments']).default('newest'),
  types: z
    .string()
    .max(60)
    .transform((s) => s.split(','))
    .pipe(z.array(z.enum(postTypes)).max(postTypes.length))
    .optional(),
  access: z.union([z.enum(['public', 'follower', 'purchase']), z.uuid()]).optional(),
  accessible: z.literal('1').optional(),
  year: z
    .string()
    .regex(/^[1-9]\d{3}$/)
    .optional(),
  status: z.enum(['played', 'progress', 'unplayed']).optional(),
});
type Query = z.infer<typeof archiveQuery>;

type Counts = Record<string, number>;
const counts = () => ({
  total: 0,
  types: {} as Counts,
  years: {} as Counts,
  access: {} as Counts,
  status: {} as Counts,
});
const count = (group: Counts, key: string) => {
  group[key] = (group[key] ?? 0) + 1;
};

export const emptyArchive = () => ({
  total: 0,
  facets: counts(),
  items: [],
  next_cursor: null,
  popular: [],
  time_zone: 'UTC',
});

/** Der Fortschritt gehört zur Mediendatei, nicht zwingend zu einer post_id. */
function playback(
  media: string[],
  progress: Map<string, { position_ms: bigint; completed_at: Date | null }>,
) {
  if (!media.length) return;
  if (media.every((id) => progress.get(id)?.completed_at)) return 'played';
  if (media.some((id) => progress.get(id)?.completed_at || (progress.get(id)?.position_ms ?? 0n) > 0n))
    return 'progress';
  return 'unplayed';
}

/** Auch bestehende Links aus der klassischen Beitragsliste bleiben gültig. */
function offset({ cursor, sort }: Query, rows: { id: string }[]) {
  if (!cursor) return 0;
  const value = Buffer.from(cursor, 'base64url').toString();
  const page = /^a:(newest|oldest|popular|comments):(\d{1,9})$/.exec(value);
  if (page) return page[1] === sort ? Number(page[2]) : 0;
  const popular = /^p:(\d{1,6})$/.exec(value);
  if (popular) return sort === 'popular' ? Number(popular[1]) : 0;
  const legacy = z.tuple([z.iso.datetime(), z.uuid()]).safeParse(value.split('|'));
  if (!legacy.success) throw new Problem(400, 'bad_request', 'Cursor ist ungültig');
  if (sort !== 'oldest' && sort !== 'newest') return 0;
  return rows.findIndex((r) => r.id === legacy.data[1]) + 1;
}

/** Das Archiv zählt und sortiert nur sichtbare Einträge. Vollständige Inhalte
 * lädt es erst für die gewünschte Seite und die kleine Auswahl in der Seitenspalte. */
export async function postArchive<T extends { id: string }>(
  db: DbLike,
  creator: creators,
  viewer: Viewer,
  base: Prisma.postsWhereInput,
  showTiers: boolean,
  filters: Prisma.postsWhereInput[],
  query: Query,
  show: (rows: PostRow[]) => Promise<T[]>,
) {
  const { sort, types, year, status, access, accessible, limit } = query;
  const [rows, owner, tiers, matches] = await Promise.all([
    db.posts.findMany({
      where: base,
      select: {
        id: true,
        type: true,
        published_at: true,
        created_at: true,
        pinned_at: true,
        locked_visibility: true,
        comments_enabled: true,
        post_access_rules: true,
        _count: { select: { reactions: true } },
        post_media: {
          where: { media_assets: { kind: { in: ['audio', 'video'] }, status: 'ready', deleted_at: null } },
          select: { media_id: true },
        },
      },
      orderBy: [{ published_at: 'desc' }, { id: 'desc' }],
    }),
    db.users.findUniqueOrThrow({ where: { id: creator.owner_user_id }, select: { time_zone: true } }),
    showTiers
      ? db.tiers.findMany({ where: { creator_id: creator.id, status: 'published' }, select: { id: true } })
      : [],
    filters.length ? db.posts.findMany({ where: { ...base, AND: filters }, select: { id: true } }) : null,
  ]);
  const rights = await readable(db, creator, rows, viewer);
  const visible = rows.filter((r) => r.locked_visibility !== 'hidden' || rights.has(r.id));
  const media = visible.flatMap((r) => (rights.has(r.id) ? r.post_media.map((m) => m.media_id) : []));
  const [heard, comments] = await Promise.all([
    viewer.kind === 'user' && viewer.userId && media.length
      ? db.content_progress.findMany({
          where: { user_id: viewer.userId, media_id: { in: media } },
          select: { media_id: true, completed_at: true, position_ms: true },
        })
      : [],
    commentCounts(
      db,
      visible.filter((r) => r.comments_enabled && rights.has(r.id)).map((r) => r.id),
    ),
  ]);
  const progress = new Map(heard.map((m) => [m.media_id, m]));
  const found = matches && new Set(matches.map((r) => r.id));
  const levels = new Set(tiers.map((r) => r.id));
  const calendar = new Intl.DateTimeFormat('en', { timeZone: owner.time_zone, year: 'numeric' });
  const facets = counts();
  const selected = visible.filter((r) => {
    if (found && !found.has(r.id)) return false;
    const allowed = rights.has(r.id);
    const date = calendar.format(r.published_at ?? r.created_at);
    const state = allowed
      ? playback(
          r.post_media.map((m) => m.media_id),
          progress,
        )
      : undefined;
    const rules = new Set(
      r.post_access_rules
        .filter((rule) => !opensLater(rule))
        .flatMap((rule) =>
          rule.kind !== 'tier' ? [rule.kind] : rule.tier_id && levels.has(rule.tier_id) ? [rule.tier_id] : [],
        ),
    );
    facets.total++;
    count(facets.types, r.type);
    count(facets.years, date);
    if (state) count(facets.status, state);
    for (const key of rules) count(facets.access, key);
    return (
      (!accessible || allowed) &&
      (!access || rules.has(access)) &&
      (!status || status === state) &&
      (!year || year === date) &&
      (!types || types.some((type) => type === r.type))
    );
  });

  // Gleiche Rangfolge wie bei den Empfehlungen unter einem Beitrag.
  type Entry = (typeof rows)[number];
  const likes = (r: Entry) => (rights.has(r.id) ? r._count.reactions : 0);
  const discussed = (r: Entry) => comments.get(r.id) ?? 0;
  const popularFirst = (a: Entry, b: Entry) => likes(b) - likes(a) || discussed(b) - discussed(a);
  const popular = visible.sort(popularFirst).slice(0, 5);
  if (sort === 'oldest') selected.reverse();
  if (sort === 'popular') selected.sort(popularFirst);
  if (sort === 'comments') selected.sort((a, b) => discussed(b) - discussed(a) || likes(b) - likes(a));
  if (sort === 'newest' && !found && !types && !year && !access && !accessible && !status)
    selected.sort((a, b) => Number(Boolean(b.pinned_at)) - Number(Boolean(a.pinned_at)));

  const start = offset(query, selected);
  const page = selected.slice(start, start + limit);
  const ids = [...new Set([...page, ...popular].map((r) => r.id))];
  const views = ids.length
    ? await show(
        await db.posts.findMany({
          where: { ...base, id: { in: ids } },
          include: postInclude,
        }),
      )
    : [];
  const byId = new Map(views.map((item) => [item.id, item]));
  const ordered = (list: typeof rows) => list.flatMap((r) => byId.get(r.id) ?? []);
  return {
    items: ordered(page),
    popular: ordered(popular),
    facets,
    time_zone: owner.time_zone,
    total: selected.length,
    next_cursor:
      start + limit < selected.length
        ? Buffer.from(`a:${sort}:${start + limit}`).toString('base64url')
        : null,
  };
}
