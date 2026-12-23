import { z } from 'zod';
import { Problem } from './problem';

export const pageQuery = z.object({
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

/** Listen laufen über die UUID v7, sonst von neu nach alt; der Cursor ist die letzte ID der Seite. */
export function pageArgs({ cursor, limit }: z.infer<typeof pageQuery>, direction: 'asc' | 'desc' = 'desc') {
  if (cursor === undefined) return { where: {}, take: limit + 1, orderBy: { id: direction } };
  const id = z.uuid().safeParse(Buffer.from(cursor, 'base64url').toString());
  if (!id.success) throw new Problem(400, 'bad_request', 'Cursor ist ungültig');
  return {
    where: { id: { [direction === 'asc' ? 'gt' : 'lt']: id.data } },
    take: limit + 1,
    orderBy: { id: direction },
  };
}

export function page<T extends { id: string }, V>(rows: T[], limit: number, view: (row: T) => V) {
  const last = rows.length > limit ? rows[limit - 1] : undefined;
  return {
    items: rows.slice(0, limit).map(view),
    next_cursor: last ? Buffer.from(last.id).toString('base64url') : null,
  };
}
