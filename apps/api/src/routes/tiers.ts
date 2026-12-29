import {
  BENEFIT_MAX,
  BENEFITS_MAX,
  coverCrop,
  DEFAULT_COVER_CROP,
  TIER_IMAGE_PLACEMENTS,
  TRIAL_TEXT_MAX,
} from '@aera/core/page';
import { NAME_MAX, TRIAL_DAYS_MAX } from '@aera/core/onboarding';
import type { creators, DbLike } from '@aera/db';
import { z } from 'zod';
import type { Env } from '../env';
import { editing, requireOwnImage } from '../lib/creators';
import { enableFeature } from '../lib/page';
import { namedPageArgs, page, searchPageQuery } from '../lib/pagination';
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
  trial_text: z
    .string()
    .trim()
    .max(TRIAL_TEXT_MAX)
    .nullable()
    .transform((value) => value || null),
  image_media_id: z.uuid().nullable(),
  image_placement: z.enum(TIER_IMAGE_PLACEMENTS),
  image_crop: coverCrop,
  giftable: z.boolean(),
  status: z.enum(['draft', 'published']),
  prices: tierPrices,
};
const createBody = z.strictObject(fields).partial().required({ name: true });
const updateBody = z.strictObject(fields).partial();
const params = z.object({ tierId: z.uuid() });

async function tierData(
  db: DbLike,
  creatorId: string,
  { image_crop, ...data }: Omit<z.infer<typeof updateBody>, 'prices'>,
  previousImage?: string | null,
) {
  const image = data.image_media_id;
  if (image_crop && !image)
    throw invalidField('image_media_id', 'missing', 'Zum Ausschnitt gehört ein Kartenbild');
  if (image) await requireOwnImage(db, creatorId, 'image_media_id', image);
  const crop = image_crop ?? (image !== undefined && image !== previousImage ? DEFAULT_COVER_CROP : null);
  return {
    ...data,
    ...(crop && { image_x: crop.x, image_y: crop.y, image_zoom: crop.zoom }),
  };
}

async function findTier(db: DbLike, creator: { id: string }, id: string) {
  const tier = await db.tiers.findFirst({ where: { id, creator_id: creator.id }, include: tierInclude });
  if (!tier) throw notFound();
  return tier;
}

/** Fans sehen nur fertige Stufen. */
async function checked(db: DbLike, env: Env, creator: creators, id: string) {
  const tier = await findTier(db, creator, id);
  const missing = tier.status === 'published' && missingInTier(tier, creator.default_currency);
  if (missing) throw invalidField(missing, 'missing', 'Damit die Stufe erscheint, fehlt noch etwas');
  return (await tierViews(db, env, [tier]))[0];
}

export async function tierRoutes(app: App) {
  const { db, env } = app.ctx;

  app.get(
    '/tiers',
    { config: { access: 'user', team: 'any' }, schema: { querystring: searchPageQuery } },
    async (request) => {
      const { where, ...args } = namedPageArgs(request.query);
      const rows = await db.tiers.findMany({
        where: { ...where, creator_id: requireCreator(request).creatorId, status: { not: 'archived' } },
        include: tierInclude,
        ...args,
      });
      const views = new Map((await tierViews(db, env, rows)).map((v) => [v.id, v]));
      return page(rows, request.query.limit, (row) => views.get(row.id));
    },
  );

  app.post('/tiers', { config: { access: 'user' }, schema: { body: createBody } }, async (request, reply) => {
    const { name, prices = [], ...data } = request.body;
    const view = await editing(request, async (tx, creator, auth) => {
      const last = await tx.tiers.aggregate({ where: { creator_id: creator.id }, _max: { rank: true } });
      const { id } = await tx.tiers.create({
        data: {
          ...(await tierData(tx, creator.id, data)),
          name,
          creator_id: creator.id,
          rank: (last._max.rank ?? 0) + 1,
        },
      });
      await setPrices(tx, creator, auth, { type: 'tier', id }, prices);
      await enableFeature(tx, creator.id, 'memberships');
      return checked(tx, env, creator, id);
    });
    return reply.code(201).send(view);
  });

  app.patch(
    '/tiers/:tierId',
    { config: { access: 'user' }, schema: { params, body: updateBody } },
    (request) =>
      editing(request, async (tx, creator, auth) => {
        const { prices, ...data } = request.body;
        const { id, status, image_media_id } = await findTier(tx, creator, request.params.tierId);
        if (status === 'archived') throw new Problem(409, 'tier_archived', 'Diese Stufe gibt es nicht mehr');
        await tx.tiers.update({ where: { id }, data: await tierData(tx, creator.id, data, image_media_id) });
        if (prices) await setPrices(tx, creator, auth, { type: 'tier', id }, prices);
        return checked(tx, env, creator, id);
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
