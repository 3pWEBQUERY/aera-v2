import { Prisma, type DbLike } from '@aera/db';
import type { z } from 'zod';
import type { packageQuery, SponsoringPackage, PackageResult } from '@aera/core/ecosystem';

// Für Katalog und geteilte Pläne gelten dieselben Freigaben. Erst nach der Prüfung
// der Verkaufsvoraussetzungen sortieren und paginieren, damit Seiten vollständig bleiben.
export async function findPackages(db: DbLike, query: z.infer<typeof packageQuery>): Promise<PackageResult> {
  const { sql } = Prisma;
  const filters: Prisma.Sql[] = [];
  let by = sql`p.amount_minor, r.delivery_days`;
  let offset = 0;
  if ('plan' in query) {
    const pairs = query.plan.map(({ id, currency }) => sql`(${id}::uuid, ${currency})`);
    filters.push(sql`(r.id,p.currency) in (${Prisma.join(pairs)})`);
  } else {
    const { currency, field, max_minor, days, q, page, order } = query;
    filters.push(sql`p.currency=${currency}`);
    if (field) filters.push(sql`${field}=any(c.creator_types)`);
    if (max_minor) filters.push(sql`p.amount_minor<=${max_minor}`);
    if (days) filters.push(sql`r.delivery_days<=${days}`);
    if (q) {
      const term = q.replace(/^@/, '');
      filters.push(
        sql`strpos(lower(concat_ws(' ', c.handle, c.name,r.title,r.description)),lower(${term}))>0`,
      );
    }
    if (order === 'time') by = sql`r.delivery_days, p.amount_minor`;
    offset = (page - 1) * 18;
  }
  const rows = await db.$queryRaw<SponsoringPackage[]>(sql`
    select r.id, r.title, r.description,r.delivery_days,c.name,c.handle,c.creator_types as fields,
      p.currency, p.amount_minor::int as amount_minor
    from creator_ecosystems e
    join creators c on c.id=e.creator_id and c.status='published'
    join users u on u.id=c.owner_user_id
    join creator_features f on f.creator_id=c.id and f.feature='inbox' and f.enabled
    join payout_accounts a on a.creator_id=c.id and a.payouts_enabled
    join request_types r on r.creator_id=c.id and r.id=any(e.package_ids) and r.status='published'
    join request_type_prices p on p.creator_id=c.id and p.request_type_id=r.id
    where e.listed and u.status='active' and (u.birth_date is null or u.birth_date <= (now() at time zone 'UTC')::date - interval '18 years')
      and not exists(select 1 from deletion_requests d where d.user_id=u.id and d.status='scheduled')
      and ${Prisma.join(filters, ' and ')}
    order by ${by},r.id limit 20 offset ${offset}`);
  if ('plan' in query) {
    const lookup = new Map(rows.map((row) => [row.id, row]));
    return { items: query.plan.flatMap((p) => lookup.get(p.id) ?? []), more: false };
  }
  return { items: rows.slice(0, 18), more: rows.length > 18 && offset < 9999 * 18 };
}
