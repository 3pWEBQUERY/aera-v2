import type { creator_statements } from '@aera/db';
import type { StatementTotals } from '@aera/db/statements';
import { z } from 'zod';
import { page, pageArgs, pageQuery } from '../lib/pagination';
import { notFound } from '../lib/problem';
import { renderStatement } from '../lib/statement';
import { requestPageLocale } from '../lib/users';
import { requireCreator } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const fileLabel = {
  de: 'abrechnung',
  en: 'statement',
  es: 'liquidacion',
  fr: 'releve',
  it: 'rendiconto',
  nl: 'maandoverzicht',
  pt: 'extrato',
};

const periodStart = (row: creator_statements) => row.period_start.toISOString().slice(0, 10);

/** Monatsabrechnungen (ST-5). Der Cron legt sie nach jedem Monat an, das PDF entsteht beim Abrufen. */
export async function statementRoutes(app: App) {
  const { db, env } = app.ctx;
  const config = { access: 'second_factor', team: ['finance'] } as const;

  app.get('/statements', { config, schema: { querystring: pageQuery } }, async (request) => {
    const { creatorId: creator_id } = requireCreator(request);
    const { where, ...args } = pageArgs(request.query);
    const rows = await db.creator_statements.findMany({ where: { ...where, creator_id }, ...args });
    return page(rows, request.query.limit, (row) => ({
      id: row.id,
      period_start: periodStart(row),
      currency: row.currency,
      totals: row.totals,
    }));
  });

  app.get(
    '/statements/:statementId/pdf',
    { config, schema: { params: z.object({ statementId: z.uuid() }) } },
    async (request, reply) => {
      const { creatorId: creator_id } = requireCreator(request);
      const row = await db.creator_statements.findFirst({
        where: { id: request.params.statementId, creator_id },
        include: { creators: true },
      });
      if (!row) throw notFound();
      const start = periodStart(row);
      const locale = requestPageLocale(request);
      const pdf = await renderStatement({
        locale,
        issuer: { name: env.LEGAL_NAME ?? 'Ovateo', address: env.LEGAL_ADDRESS ?? null },
        creator: row.creators.name,
        periodStart: start,
        currency: row.currency,
        totals: row.totals as unknown as StatementTotals,
      });
      return reply
        .type('application/pdf')
        .header(
          'content-disposition',
          `attachment; filename="ovateo-${fileLabel[locale]}-${start.slice(0, 7)}-${row.currency}.pdf"`,
        )
        .header('cache-control', 'private, no-store')
        .send(pdf);
    },
  );
}
