import { BENEFIT_MAX, BENEFITS_MAX } from '@aera/core/page';
import { NAME_MAX, TRIAL_DAYS_MAX } from '@aera/core/onboarding';
import type { creators, DbLike } from '@aera/db';
import { z } from 'zod';
import { editing } from '../lib/creators';
import { enableFeature } from '../lib/page';
import { page, pageArgs, pageQuery } from '../lib/pagination';
import { setPrices, tierPrices } from '../lib/prices';
import { invalidField, notFound, Problem } from '../lib/problem';
import { missingInTier, tierInclude, tierViews } from '../lib/tiers';
import { requireCreator } from '../plugins/sessions';
import type { App } from '../plugins/validation';

/** Die Reihenfolge (rank) folgt mit dem Studio; bis dahin zählt der Zeitpunkt des Anlegens. */
const fields = {
  name: z.string().trim().min(1).max(NAME_MAX),
  description: z.string().trim().max(500).nullable(),
  benefits: z.array(z.string().trim().min(1).max(BENEFIT_MAX)).max(BENEFITS_MAX),
  member_limit: z.number().int().min(1).max(1_000_000).nullable(),
  trial_days: z.number().int().min(1).max(TRIAL_DAYS_MAX).nullable(),
  giftable: z.boolean(),
  status: z.enum(['draft', 'published']),
  prices: tierPrices,
};
const createBody = z.strictObject(fields).partial().required({ name: true });
const updateBody = z.strictObject(fields).partial();
const params = z.object({ tierId: z.uuid() });

async function findTier(db: DbLike, creator: { id: string }, id: string) {
  const tier = await db.tiers.findFirst({ where: { id, creator_id: creator.id }, include: tierInclude });
  if (!tier) throw notFound();
  return tier;
}

/** Fans sehen nur fertige Stufen. */
async function checked(db: DbLike, creator: creators, id: string) {
  const tier = await findTier(db, creator, id);
  const missing = tier.status === 'published' && missingInTier(tier, creator.default_currency);
  if (missing) throw invalidField(missing, 'missing', 'Damit die Stufe erscheint, fehlt noch etwas');
  return (await tierViews(db, [tier]))[0];
}

export async function tierRoutes(app: App) {
  const { db } = app.ctx;

  app.get(
    '/tiers',
    { config: { access: 'user', team: 'any' }, schema: { querystring: pageQuery } },
    async (request) => {
      const { where, ...args } = pageArgs(request.query);
      const rows = await db.tiers.findMany({
        where: { ...where, creator_id: requireCreator(request).creatorId, status: { not: 'archived' } },
        include: tierInclude,
        ...args,
      });
      const views = new Map((await tierViews(db, rows)).map((v) => [v.id, v]));
      return page(rows, request.query.limit, (row) => views.get(row.id));
    },
  );

  app.post('/tiers', { config: { access: 'user' }, schema: { body: createBody } }, async (request, reply) => {
    const { prices = [], ...data } = request.body;
    const view = await editing(request, async (tx, creator, auth) => {
      const last = await tx.tiers.aggregate({ where: { creator_id: creator.id }, _max: { rank: true } });
      const { id } = await tx.tiers.create({
        data: { ...data, creator_id: creator.id, rank: (last._max.rank ?? 0) + 1 },
      });
      await setPrices(tx, creator, auth, { type: 'tier', id }, prices);
      await enableFeature(tx, creator.id, 'memberships');
      return checked(tx, creator, id);
    });
    return reply.code(201).send(view);
  });

  app.patch(
    '/tiers/:tierId',
    { config: { access: 'user' }, schema: { params, body: updateBody } },
    (request) =>
      editing(request, async (tx, creator, auth) => {
        const { prices, ...data } = request.body;
        const { id, status } = await findTier(tx, creator, request.params.tierId);
        if (status === 'archived') throw new Problem(409, 'tier_archived', 'Diese Stufe gibt es nicht mehr');
        await tx.tiers.update({ where: { id }, data });
        if (prices) await setPrices(tx, creator, auth, { type: 'tier', id }, prices);
        return checked(tx, creator, id);
      }),
  );

  app.delete('/tiers/:tierId', { config: { access: 'user' }, schema: { params } }, async (request, reply) => {
    await editing(request, async (tx, creator) => {
      const { id } = await findTier(tx, creator, request.params.tierId);
      await tx.tiers.update({ where: { id }, data: { status: 'archived' } });
    });
    return reply.code(204).send();
  });
}
