import { PASS_HOURS } from '@aera/core/passes';
import { z } from 'zod';
import { editing } from '../lib/creators';
import { fixedPrices, setPrices } from '../lib/prices';
import { invalidField } from '../lib/problem';
import { passInclude, passView } from '../lib/passes';
import { requireCreator } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const params = z.object({ hours: z.coerce.number().pipe(z.literal(PASS_HOURS)) });
const body = z.strictObject({ status: z.enum(['draft', 'published']), prices: fixedPrices });

/** Zeitpässe (E-8): je Dauer einer, ein- und ausgeschaltet mit seinem Preis. */
export async function passRoutes(app: App) {
  const { db } = app.ctx;

  app.get('/passes', { config: { access: 'user' } }, async (request) => {
    const rows = await db.passes.findMany({
      where: { creator_id: requireCreator(request).creatorId },
      include: passInclude,
      orderBy: { hours: 'asc' },
    });
    return { items: rows.map((row) => passView(row)) };
  });

  app.put('/passes/:hours', { config: { access: 'user' }, schema: { params, body } }, (request) =>
    editing(request, async (tx, creator, auth) => {
      const { status, prices } = request.body;
      if (status === 'published' && !prices.some((price) => price.currency === creator.default_currency))
        throw invalidField('prices', 'missing', 'Der Preis fehlt');
      const key = { creator_id: creator.id, hours: request.params.hours };
      const { id } = await tx.passes.upsert({
        where: { creator_id_hours: key },
        create: { ...key, status },
        update: { status },
      });
      await setPrices(tx, creator, auth, { type: 'pass', id }, prices);
      return passView(await tx.passes.findUniqueOrThrow({ where: { id }, include: passInclude }));
    }),
  );
}
