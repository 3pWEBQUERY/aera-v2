import { CREATOR_EXPORTS, isCreatorExport, PERIOD_EXPORTS } from '@aera/core/exports';
import type { export_jobs } from '@aera/db';
import { z } from 'zod';
import { page, pageArgs, pageQuery } from '../lib/pagination';
import { invalidField, mfaRequired, notFound, Problem } from '../lib/problem';
import { rateLimit } from '../lib/rate-limit';
import { requireAuth, requireCreator, type Auth } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const DAY_SECONDS = 24 * 3600;
const LINK_SECONDS = 300;
const kind = z.enum(['personal_data', ...CREATOR_EXPORTS]);
const exportBody = z.strictObject({
  kind,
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

/** Exporte für Creator enthalten Angaben über andere und verlangen darum immer den zweiten Faktor. */
const requireSecondFactor = ({ mfaVerified }: Auth) => {
  if (!mfaVerified) throw mfaRequired();
};

/**
 * Exporte für Creator (ST-5, ST-6) und die eigenen Daten eines Kontos (F-7). Der Worker baut die Datei, hier
 * entstehen Auftrag und Link.
 */
export async function exportRoutes(app: App) {
  const { db, redis, storage, runExport } = app.ctx;

  app.get(
    '/exports',
    { config: { access: 'user' }, schema: { querystring: pageQuery.extend({ kind: kind.optional() }) } },
    async (request) => {
      const { where, ...args } = pageArgs(request.query);
      const rows = await db.export_jobs.findMany({
        where: { ...where, requested_by: requireAuth(request).userId, kind: request.query.kind },
        ...args,
      });
      return page(rows, request.query.limit, exportView);
    },
  );

  app.post(
    '/exports',
    { config: { access: 'user' }, schema: { body: exportBody } },
    async (request, reply) => {
      const auth = requireAuth(request);
      const { userId } = auth;
      const { kind, period_start, period_end } = request.body;
      const personal = kind === 'personal_data';
      const creator_id = personal ? null : requireCreator(request).creatorId;
      if (!personal) requireSecondFactor(auth);
      if ((period_start || period_end) && (personal || !PERIOD_EXPORTS.includes(kind)))
        throw invalidField('period_start', 'not_allowed', 'Dieser Export umfasst immer alles');
      if (period_start && period_end && period_end < period_start)
        throw invalidField('period_end', 'before_start', 'Das Ende liegt vor dem Anfang');
      await rateLimit(
        redis,
        `export:${personal ? 'user' : 'creator'}:${userId}`,
        personal ? 5 : 20,
        DAY_SECONDS,
      );
      const job = await db.$transaction(async (tx) => {
        await tx.$queryRaw`select id from users where id = ${userId}::uuid for update`;
        const open = await tx.export_jobs.count({
          where: { requested_by: userId, kind, status: { in: ['queued', 'running'] } },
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
        await runExport(personal ? 'personal_data' : 'creator', { id: job.id });
      } catch (err) {
        // Sonst wartet die Person auf einen Auftrag, den niemand ausführt.
        await db.export_jobs.update({ where: { id: job.id }, data: { status: 'failed' } });
        throw err;
      }
      return reply.code(202).send(exportView(job));
    },
  );

  app.get(
    '/exports/:exportId/download',
    { config: { access: 'user' }, schema: { params: z.object({ exportId: z.uuid() }) } },
    async (request) => {
      const auth = requireAuth(request);
      const job = await db.export_jobs.findFirst({
        where: {
          id: request.params.exportId,
          requested_by: auth.userId,
          status: 'ready',
          expires_at: { gt: new Date() },
        },
        include: { creators: { select: { handle: true } } },
      });
      if (!job?.storage_key) throw notFound();
      const day = job.created_at.toISOString().slice(0, 10);
      let file = { type: 'application/json', download: `aera-daten-${day}.json` };
      if (job.kind !== 'personal_data') {
        requireSecondFactor(auth);
        if (!job.creators || !isCreatorExport(job.kind)) throw notFound();
        const type = job.storage_key.endsWith('.zip') ? 'zip' : 'csv';
        file = {
          type: type === 'zip' ? 'application/zip' : 'text/csv; charset=utf-8',
          download: `aera-${job.creators.handle}-${FILE_NAMES[job.kind]}-${day}.${type}`,
        };
      }
      return {
        url: await storage.downloadUrl({ key: job.storage_key, ...file, expiresIn: LINK_SECONDS }),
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
