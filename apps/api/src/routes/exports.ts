import { CREATOR_EXPORTS, isCreatorExport, PERIOD_EXPORTS } from '@aera/core/exports';
import type { export_jobs } from '@aera/db';
import { z } from 'zod';
import { page, pageArgs, pageQuery } from '../lib/pagination';
import { invalidField, notFound, Problem } from '../lib/problem';
import { rateLimit } from '../lib/rate-limit';
import { requireAuth, requireCreator } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const DAY_SECONDS = 24 * 3600;
const LINK_SECONDS = 300;
const exportBody = z.strictObject({
  kind: z.enum(CREATOR_EXPORTS),
  period_start: z.iso.date().optional(),
  period_end: z.iso.date().optional(),
});
const exportView = ({ id, kind, status, expires_at, created_at }: export_jobs) => ({
  id,
  kind,
  status,
  expires_at,
  created_at,
});

/** Exporte für Creator (ST-5, ST-6). Der Worker baut die Datei, hier entstehen Auftrag und Link. */
export async function exportRoutes(app: App) {
  const { db, redis, storage, runExport } = app.ctx;

  app.get('/exports', { config: { access: 'user' }, schema: { querystring: pageQuery } }, async (request) => {
    const { where, ...args } = pageArgs(request.query);
    const rows = await db.export_jobs.findMany({
      where: { ...where, requested_by: requireAuth(request).userId },
      ...args,
    });
    return page(rows, request.query.limit, exportView);
  });

  app.post(
    '/exports',
    { config: { access: 'second_factor' }, schema: { body: exportBody } },
    async (request, reply) => {
      const { userId, creatorId: creator_id } = requireCreator(request);
      const { kind, period_start, period_end } = request.body;
      if ((period_start || period_end) && !PERIOD_EXPORTS.includes(kind))
        throw invalidField('period_start', 'not_allowed', 'Dieser Export umfasst immer alles');
      if (period_start && period_end && period_end < period_start)
        throw invalidField('period_end', 'before_start', 'Das Ende liegt vor dem Anfang');
      await rateLimit(redis, `export:creator:${userId}`, 20, DAY_SECONDS);
      const job = await db.$transaction(async (tx) => {
        await tx.$queryRaw`select id from creators where id = ${creator_id}::uuid for update`;
        const open = await tx.export_jobs.count({
          where: { creator_id, kind, status: { in: ['queued', 'running'] } },
        });
        if (open) throw new Problem(409, 'export_running', 'Der Export wird schon vorbereitet');
        return tx.export_jobs.create({
          data: {
            requested_by: userId,
            creator_id,
            kind,
            period_start: period_start && new Date(period_start),
            period_end: period_end && new Date(period_end),
          },
        });
      });
      try {
        await runExport({ id: job.id });
      } catch (err) {
        // Sonst wartet der Creator auf einen Auftrag, den niemand ausführt.
        await db.export_jobs.update({ where: { id: job.id }, data: { status: 'failed' } });
        throw err;
      }
      return reply.code(202).send(exportView(job));
    },
  );

  app.get(
    '/exports/:exportId/download',
    { config: { access: 'second_factor' }, schema: { params: z.object({ exportId: z.uuid() }) } },
    async (request) => {
      const job = await db.export_jobs.findFirst({
        where: {
          id: request.params.exportId,
          requested_by: requireAuth(request).userId,
          status: 'ready',
          expires_at: { gt: new Date() },
        },
        include: { creators: { select: { handle: true } } },
      });
      if (!job?.storage_key || !job.creators || !isCreatorExport(job.kind)) throw notFound();
      const type = job.storage_key.endsWith('.zip') ? 'zip' : 'csv';
      const day = job.created_at.toISOString().slice(0, 10);
      return {
        url: await storage.downloadUrl({
          key: job.storage_key,
          type: type === 'zip' ? 'application/zip' : 'text/csv; charset=utf-8',
          download: `aera-${job.creators.handle}-${FILE_NAMES[job.kind]}-${day}.${type}`,
          expiresIn: LINK_SECONDS,
        }),
        playback_token: null,
        expires_at: new Date(Date.now() + LINK_SECONDS * 1000),
      };
    },
  );
}
const FILE_NAMES = {
  creator_full: 'alles',
  members: 'mitglieder',
  content: 'inhalte',
  revenue: 'zahlungen',
  accounting: 'buchhaltung',
};
