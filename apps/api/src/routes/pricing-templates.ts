import { TEMPLATE_NAME_MAX, TEMPLATES_MAX } from '@aera/core/page';
import type { DbLike, pricing_templates } from '@aera/db';
import { z } from 'zod';
import { editing } from '../lib/creators';
import { page, pageArgs, pageQuery } from '../lib/pagination';
import { invalidField, notFound, Problem } from '../lib/problem';
import { requireTiers, templateSettings, tierIds } from '../lib/sales';
import { requireCreator } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const body = templateSettings.extend({ name: z.string().trim().min(1).max(TEMPLATE_NAME_MAX) });
const params = z.object({ templateId: z.uuid() });

const templateView = (row: pricing_templates) => ({
  id: row.id,
  name: row.name,
  ...templateSettings.parse(row.settings),
});

async function requireFreeName(db: DbLike, creator_id: string, name: string, id?: string) {
  const taken = await db.pricing_templates.count({
    where: { creator_id, name: { equals: name, mode: 'insensitive' }, id: { not: id } },
  });
  if (taken) throw new Problem(409, 'template_name_taken', 'Eine Vorlage mit diesem Namen gibt es schon');
}

/** Vorlagen für Zugang und Preis (V-6). Beiträge übernehmen eine Kopie; Änderungen wirken nicht zurück. */
export async function pricingTemplateRoutes(app: App) {
  const { db } = app.ctx;

  app.get(
    '/pricing-templates',
    { config: { access: 'user', team: ['editorial'] }, schema: { querystring: pageQuery } },
    async (request) => {
      const { where, ...args } = pageArgs(request.query);
      const rows = await db.pricing_templates.findMany({
        where: { ...where, creator_id: requireCreator(request).creatorId },
        ...args,
      });
      return page(rows, request.query.limit, templateView);
    },
  );

  app.post(
    '/pricing-templates',
    { config: { access: 'user', team: ['editorial'] }, schema: { body } },
    async (request, reply) => {
      const { name, ...data } = request.body;
      const row = await editing(request, async (tx, creator) => {
        await requireTiers(tx, creator, tierIds(data.access));
        await requireFreeName(tx, creator.id, name);
        if ((await tx.pricing_templates.count({ where: { creator_id: creator.id } })) >= TEMPLATES_MAX) {
          throw invalidField('name', 'too_many', `Höchstens ${TEMPLATES_MAX} Vorlagen`);
        }
        return tx.pricing_templates.create({ data: { creator_id: creator.id, name, settings: data } });
      });
      return reply.code(201).send(templateView(row));
    },
  );

  app.put(
    '/pricing-templates/:templateId',
    { config: { access: 'user', team: ['editorial'] }, schema: { params, body } },
    (request) =>
      editing(request, async (tx, creator) => {
        const { templateId: id } = request.params;
        const { name, ...data } = request.body;
        if (!(await tx.pricing_templates.count({ where: { id, creator_id: creator.id } }))) throw notFound();
        await requireTiers(tx, creator, tierIds(data.access));
        await requireFreeName(tx, creator.id, name, id);
        return templateView(
          await tx.pricing_templates.update({
            where: { id },
            data: { name, settings: data, updated_at: new Date() },
          }),
        );
      }),
  );

  app.delete(
    '/pricing-templates/:templateId',
    { config: { access: 'user', team: ['editorial'] }, schema: { params } },
    async (request, reply) => {
      await editing(request, async (tx, creator) => {
        const { count } = await tx.pricing_templates.deleteMany({
          where: { id: request.params.templateId, creator_id: creator.id },
        });
        if (!count) throw notFound();
      });
      return reply.code(204).send();
    },
  );
}
