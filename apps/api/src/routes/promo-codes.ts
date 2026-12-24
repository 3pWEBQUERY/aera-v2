import {
  PROMO_CODES_MAX,
  PROMO_PARAM,
  PROMO_PERCENT_MAX,
  PROMO_PERCENT_MIN,
  SALE_NAME_MAX,
  promoCode,
} from '@aera/core/promo';
import type { DbLike, Prisma } from '@aera/db';
import { z } from 'zod';
import { editing } from '../lib/creators';
import { used } from '../lib/discount';
import { page, pageArgs, pageQuery } from '../lib/pagination';
import { invalidField, notFound, Problem } from '../lib/problem';
import { siteUrl } from '@aera/db/domains';
import { requireCreator } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const limits = {
  ends_at: z.iso.datetime({ offset: true }).nullable().optional(),
  max_redemptions: z.number().int().min(1).max(1_000_000).nullable().optional(),
};
const id = z.uuid().nullable().optional();
const createBody = z
  .strictObject({
    code: promoCode.optional(),
    /** Ohne Code ist es eine Aktion, die von selbst gilt. Sie braucht dafür einen Namen und ein Ende. */
    name: z.string().trim().min(1).max(SALE_NAME_MAX).optional(),
    percent: z.number().int().min(PROMO_PERCENT_MIN).max(PROMO_PERCENT_MAX),
    months: z.number().int().min(1).max(12).default(1),
    applies_to: z.enum(['all', 'tier', 'post', 'product']).default('all'),
    tier_id: id,
    post_id: id,
    product_id: id,
    starts_at: z.iso.datetime({ offset: true }).optional(),
    ...limits,
  })
  .refine(
    (body) =>
      (['tier', 'post', 'product'] as const).every((kind) => !body[`${kind}_id`] || body.applies_to === kind),
    { path: ['applies_to'], message: 'Das Ziel passt nicht zur Art' },
  )
  .refine((body) => !body.code !== !body.name, { path: ['code'], message: 'Entweder Code oder Name' })
  .refine((body) => body.code || body.ends_at, {
    path: ['ends_at'],
    message: 'Eine Aktion braucht ein Ende',
  });
const updateBody = z.strictObject(limits);
const params = z.object({ promoCodeId: z.uuid() });

const include = {
  tiers: { select: { name: true } },
  posts: { select: { title: true } },
  products: { select: { name: true } },
} satisfies Prisma.promo_codesInclude;
type Row = Prisma.promo_codesGetPayload<{ include: typeof include }>;

/** Einlösungen und Umsatz je Code. Umsatz ist, was Fans ohne Steuer bezahlt und nicht zurückbekommen haben. */
async function results(db: DbLike, creatorId: string, ids: string[]) {
  const where = used({ in: ids });
  const [orders, offers, revenue] = await Promise.all([
    db.orders.groupBy({ by: ['promo_code_id'], where: where.orders, _count: true }),
    db.offers.groupBy({ by: ['promo_code_id'], where: where.offers, _count: true }),
    db.$queryRaw<{ id: string; currency: string; amount: bigint }[]>`
      select coalesce(o.promo_code_id, f.promo_code_id) as id, p.currency,
             sum(p.gross_minor - p.tax_minor - coalesce(r.amount, 0))::bigint as amount
      from payments p
      left join orders o on o.id = p.order_id
      left join offers f on f.redeemed_subscription_id = p.subscription_id and f.kind = 'promo'
      left join lateral (select sum(amount_minor) as amount from refunds
                         where payment_id = p.id and status = 'succeeded') r on true
      where p.creator_id = ${creatorId}::uuid and p.status in ('succeeded', 'partially_refunded')
        and coalesce(o.promo_code_id, f.promo_code_id) = any(${ids}::uuid[])
      group by 1, 2 order by 2`,
  ]);
  const counts = [...orders, ...offers];
  return (id: string) => ({
    redemptions: counts.filter((row) => row.promo_code_id === id).reduce((sum, row) => sum + row._count, 0),
    revenue: revenue
      .filter((row) => row.id === id)
      .map((row) => ({ amount_minor: Number(row.amount), currency: row.currency.trim() })),
  });
}

/** Rabatte für alle, die den Code kennen, und Aktionen ohne Code für alle (E-10). Prozentsatz und Ziel stehen fest; anders braucht es einen neuen. */
export async function promoCodeRoutes(app: App) {
  const { db, env } = app.ctx;

  /** Schema `PromoCode`. */
  async function views(tx: DbLike, creatorId: string, rows: Row[]) {
    const creator = await tx.creators.findUniqueOrThrow({ where: { id: creatorId } });
    const site = await siteUrl(tx, env.WEB_ORIGIN, creator);
    const of = await results(
      tx,
      creatorId,
      rows.map((row) => row.id),
    );
    const now = new Date();
    return new Map(
      rows.map((row) => {
        const { redemptions, revenue } = of(row.id);
        const url = new URL(site);
        if (row.code) url.searchParams.set(PROMO_PARAM, row.code);
        return [
          row.id,
          {
            id: row.id,
            code: row.code,
            name: row.name,
            percent: row.percent_off / 100,
            months: row.duration_months,
            applies_to: row.applies_to,
            tier_id: row.tier_id,
            post_id: row.post_id,
            product_id: row.product_id,
            target_label: row.tiers?.name ?? row.posts?.title ?? row.products?.name ?? null,
            starts_at: row.starts_at,
            ends_at: row.ends_at,
            max_redemptions: row.max_redemptions,
            status:
              row.ends_at && row.ends_at <= now
                ? 'ended'
                : row.max_redemptions !== null && redemptions >= row.max_redemptions
                  ? 'used_up'
                  : row.starts_at > now
                    ? 'scheduled'
                    : 'active',
            redemptions,
            revenue,
            url: url.href,
          },
        ];
      }),
    );
  }

  app.get(
    '/promo-codes',
    { config: { access: 'user' }, schema: { querystring: pageQuery } },
    async (request) => {
      const { creatorId } = requireCreator(request);
      const { where, ...args } = pageArgs(request.query);
      const rows = await db.promo_codes.findMany({
        where: { ...where, creator_id: creatorId, archived_at: null },
        include,
        ...args,
      });
      const shown = await views(db, creatorId, rows);
      return page(rows, request.query.limit, (row) => shown.get(row.id));
    },
  );

  async function requireTarget(tx: DbLike, creator_id: string, body: z.infer<typeof createBody>) {
    const { tier_id, post_id, product_id } = body;
    const found = await Promise.all([
      !tier_id || tx.tiers.count({ where: { id: tier_id, creator_id, status: { not: 'archived' } } }),
      !post_id || tx.posts.count({ where: { id: post_id, creator_id, deleted_at: null } }),
      !product_id || tx.products.count({ where: { id: product_id, creator_id, deleted_at: null } }),
    ]);
    const missing = (['tier_id', 'post_id', 'product_id'] as const).find((_, i) => !found[i]);
    if (missing) throw invalidField(missing, 'not_found', 'Dieses Angebot gibt es nicht');
  }
  const requireOrder = (starts: Date, ends: Date | null | undefined) => {
    if (ends && ends <= starts) throw invalidField('ends_at', 'too_early', 'Das Ende liegt vor dem Anfang');
  };

  app.post(
    '/promo-codes',
    { config: { access: 'user' }, schema: { body: createBody } },
    async (request, reply) => {
      const { percent, months, ends_at, starts_at, ...data } = request.body;
      const view = await editing(request, async (tx, { id: creator_id }) => {
        await requireTarget(tx, creator_id, request.body);
        const active = { creator_id, archived_at: null };
        if (data.code && (await tx.promo_codes.count({ where: { ...active, code: data.code } })))
          throw new Problem(409, 'promo_code_taken', 'Diesen Code gibt es schon');
        if ((await tx.promo_codes.count({ where: active })) >= PROMO_CODES_MAX)
          throw new Problem(409, 'too_many_promo_codes', `Höchstens ${PROMO_CODES_MAX} Codes auf einmal`);
        const starts = starts_at ? new Date(starts_at) : new Date();
        const ends = ends_at ? new Date(ends_at) : null;
        requireOrder(starts, ends);
        const row = await tx.promo_codes.create({
          data: {
            ...data,
            creator_id,
            percent_off: percent * 100,
            duration_months: months,
            starts_at: starts,
            ends_at: ends,
          },
          include,
        });
        return (await views(tx, creator_id, [row])).get(row.id);
      });
      return reply.code(201).send(view);
    },
  );

  app.patch(
    '/promo-codes/:promoCodeId',
    { config: { access: 'user' }, schema: { params, body: updateBody } },
    (request) =>
      editing(request, async (tx, { id: creator_id }) => {
        const { ends_at, max_redemptions } = request.body;
        const where = { id: request.params.promoCodeId, creator_id, archived_at: null };
        const known = await tx.promo_codes.findFirst({ where });
        if (!known) throw notFound();
        const ends = typeof ends_at === 'string' ? new Date(ends_at) : ends_at;
        if (ends === null && !known.code)
          throw invalidField('ends_at', 'required', 'Eine Aktion braucht ein Ende');
        requireOrder(known.starts_at, ends);
        const row = await tx.promo_codes.update({
          where: { id: known.id },
          data: { ends_at: ends, max_redemptions },
          include,
        });
        return (await views(tx, creator_id, [row])).get(row.id);
      }),
  );

  /** Bereits eingelöste Rabatte laufen weiter. */
  app.delete(
    '/promo-codes/:promoCodeId',
    { config: { access: 'user' }, schema: { params } },
    async (request, reply) => {
      const { count } = await db.promo_codes.updateMany({
        where: {
          id: request.params.promoCodeId,
          creator_id: requireCreator(request).creatorId,
          archived_at: null,
        },
        data: { archived_at: new Date() },
      });
      if (!count) throw notFound();
      return reply.code(204).send();
    },
  );
}
