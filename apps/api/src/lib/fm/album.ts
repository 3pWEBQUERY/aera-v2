import { z } from 'zod';
import type { Album, AlbumLink, Rule } from '@aera/core/fm';
import type { DbLike } from '@aera/db';
import { notFound } from '../problem';
import { conflict, gates, publicBook, rights } from './access';

export const albumQuery = z.strictObject({ book: z.uuid(), stand: z.uuid() });
export const albumChange = albumQuery.extend({
  // Precondition only. A stale page must never write into a newly signed-in account.
  owner: z.uuid(),
  collect: z.boolean(),
  players: z
    .array(z.string().regex(/^[a-zA-Z0-9._-]{1,64}$/))
    .min(1)
    .max(1500),
});
type Scope = z.infer<typeof albumQuery>;
type Change = z.infer<typeof albumChange>;

export async function album(db: DbLike, user_id: string, request: Scope | Change): Promise<Album> {
  const { book: book_id, stand } = request;
  if ('owner' in request && request.owner !== user_id) throw notFound();
  const book = await publicBook(db, book_id);
  // Never accept a club, season or player list as proof of access. Recheck the
  // released edition and the reader's spoiler limit on every read and write.
  const [issue] = await db.$queryRaw<
    {
      club: string;
      season: string;
      lineage: string;
      episode: number;
      roster: string[];
      blocked: boolean;
    }[]
  >`
    select f.content->>'club' as club, f.season, f.lineage, f.episode, coalesce(r.blocked,false) as blocked,
      array(select p->>'id' from jsonb_array_elements(f.content->'players') as p) as roster
    from fm_snapshots f left join fm_readers r on r.book_id=f.book_id and r.user_id=${user_id}::uuid
    where f.id=${stand}::uuid and f.book_id=${book_id}::uuid
      and f.release_at<=now() and f.withdrawn_at is null
      and (r.episode is null or r.episode>=f.episode) and f.editorial->'sections' ? 'squad'`;
  if (!issue?.club) throw notFound();
  const rules = await db.fm_rules.findMany({ where: { book_id } });
  if (gates(rules as Rule[], await rights(db, book.creator_id, user_id), issue)('squad').length)
    throw notFound();
  const where = { user_id, book_id, club: issue.club, season: issue.season };
  const editable = !issue.blocked && !book.archived;
  const visible = new Set(issue.roster);
  if ('players' in request) {
    if (!editable) throw conflict('paused');
    const players = Array.from(new Set(request.players)).sort();
    if (players.some((id) => !visible.has(id))) throw notFound();
    // Per-card, idempotent operations keep parallel collections on other devices intact.
    if (request.collect) {
      await db.fm_stickers.createMany({
        data: players.map((player) => ({ ...where, player, lineage: issue.lineage })),
        skipDuplicates: true,
      });
    } else {
      await db.fm_stickers.deleteMany({ where: { ...where, player: { in: players } } });
    }
  }
  const stored = await db.fm_stickers.findMany({
    where,
    select: { player: true },
    orderBy: { player: 'asc' },
  });
  return {
    owner: user_id,
    editable,
    players: stored.flatMap(({ player }) => (visible.has(player) ? [player] : [])),
  };
}

// An album is independent of reading progress. Only list editions the fan can
// still open, even if a membership expired or a creator replaced an edition.
export async function albumLinks(db: DbLike, user: string): Promise<AlbumLink[]> {
  const rows = await db.$queryRaw<(AlbumLink & { creator: string; book: string })[]>`
    select b.id as book, b.creator_id as creator, c.handle, b.slug, b.title, f.lineage as stand, f.episode,
      f.season, to_char(f.game_day, 'YYYY-MM-DD') as day
    from (select distinct book_id, lineage, season, club from fm_stickers where user_id=${user}::uuid) a
    join fm_books b on b.id=a.book_id
    join fm_studios s on s.creator_id=b.creator_id and s.enabled
    join creators c on c.id=s.creator_id and c.status='published'
    join fm_snapshots f on f.book_id=b.id and f.lineage=a.lineage and f.season=a.season
      and f.withdrawn_at is null and f.release_at<=now()
    left join fm_readers r on r.book_id=b.id and r.user_id=${user}::uuid
    where (r.episode is null or r.episode>=f.episode) and f.editorial->'sections' ? 'squad'
      and f.content->>'club'=a.club
    order by f.game_day desc, f.episode desc, b.title, f.lineage`;
  if (!rows.length) return [];
  const rules = await db.fm_rules.findMany({
    where: { book_id: { in: [...new Set(rows.map((row) => row.book))] } },
  });
  const access = new Map(
    await Promise.all(
      [...new Set(rows.map((row) => row.creator))].map(
        async (id) => [id, await rights(db, id, user)] as const,
      ),
    ),
  );
  return rows.flatMap(({ book, creator, ...link }) =>
    gates(rules.filter((r) => r.book_id === book) as Rule[], access.get(creator)!, link)('squad').length
      ? []
      : [link],
  );
}
