import { REASON_MAX } from '@aera/core/moderation';
import type { Prisma } from '@aera/db';
import { z } from 'zod';
import { audit } from '../lib/audit';
import { notifyModeration, takeAction } from '../lib/moderation';
import { page, pageArgs, pageQuery } from '../lib/pagination';
import { invalidField, notFound, Problem } from '../lib/problem';
import { requireAuth } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const withMedia = {
  media_assets: {
    include: {
      creators_media_assets_creator_idTocreators: { select: { id: true, name: true } },
      content_scans: { where: { kind: { not: 'manual_sample' } }, orderBy: { created_at: 'asc' } },
    },
  },
} satisfies Prisma.content_scansInclude;
type ScanRow = Prisma.content_scansGetPayload<{ include: typeof withMedia }>;

/** Prüfung der Uploads von Hand (A-2). Die Ergebnisse der Dienste legt der Worker in dieselbe Tabelle. */
export async function adminScanRoutes(app: App) {
  const { db, env, sendModerationEmail } = app.ctx;
  const config = { role: 'moderator' } as const;

  /** Schema `ContentScan`. */
  const view = ({ media_assets: media, ...row }: ScanRow) => {
    const creator = media?.creators_media_assets_creator_idTocreators;
    return {
      id: row.id,
      media_id: row.media_id,
      target_type: row.target_type,
      target_id: row.target_id,
      kind: row.kind,
      result: row.result,
      labels: row.labels,
      preview_url:
        media?.kind === 'image' && media.status === 'ready'
          ? `${env.WEB_ORIGIN}/v1/images/${media.id}/display`
          : null,
      media: media && {
        kind: media.kind,
        purpose: media.purpose,
        file_name: media.file_name,
        status: media.status,
      },
      checks: media?.content_scans.map(({ kind, result }) => ({ kind, result })) ?? [],
      creator_id: creator?.id ?? null,
      creator_name: creator?.name ?? null,
      created_at: row.created_at,
    };
  };

  /** Offene mit der ältesten zuerst, Entschiedene mit der neusten. Was gelöscht oder gesperrt ist, wartet nicht mehr. */
  app.get(
    '/admin/scans',
    {
      config,
      schema: {
        querystring: pageQuery.extend({
          result: z.enum(['pending', 'clean', 'flagged', 'error']).default('pending'),
          kind: z.enum(['virus', 'prohibited_content', 'manual_sample']).optional(),
        }),
      },
    },
    async (request) => {
      const { result, kind, limit } = request.query;
      const pending = result === 'pending';
      const { where, ...args } = pageArgs(request.query, pending ? 'asc' : 'desc');
      const rows = await db.content_scans.findMany({
        where: {
          ...where,
          result,
          kind,
          ...(pending && { media_assets: { status: 'ready', deleted_at: null } }),
        },
        include: withMedia,
        ...args,
      });
      return page(rows, limit, view);
    },
  );

  /** Mehrere auf einmal, so wie sie auf einer Seite zu sehen waren. Schon Entschiedenes bleibt, wie es ist. */
  app.post(
    '/admin/scans/approve',
    { config, schema: { body: z.strictObject({ ids: z.array(z.uuid()).min(1).max(100) }) } },
    async (request) => {
      const { userId: reviewed_by } = requireAuth(request);
      return db.$transaction(async (tx) => {
        const done = await tx.content_scans.updateManyAndReturn({
          where: { id: { in: request.body.ids }, result: 'pending', media_id: { not: null } },
          data: { result: 'clean', reviewed_by, reviewed_at: new Date() },
          select: { id: true, media_id: true },
        });
        for (const scan of done) {
          await audit(tx, request, {
            action: 'scan.approve',
            target_type: 'media',
            target_id: scan.media_id!,
            details: { scan_id: scan.id },
          });
        }
        return { approved: done.length };
      });
    },
  );

  app.post(
    '/admin/scans/:scanId/decision',
    {
      config,
      schema: {
        params: z.object({ scanId: z.uuid() }),
        body: z.strictObject({
          result: z.enum(['clean', 'flagged']),
          reason: z.string().trim().min(1).max(REASON_MAX).optional(),
        }),
      },
    },
    async (request) => {
      const { userId } = requireAuth(request);
      const { scanId: id } = request.params;
      const { result, reason } = request.body;
      if (result === 'flagged' && !reason) {
        throw invalidField('reason', 'required', 'Wer sperrt, muss es begründen');
      }
      const { row, actionId } = await db.$transaction(async (tx) => {
        const { count } = await tx.content_scans.updateMany({
          where: { id, result: 'pending' },
          data: { result, reviewed_by: userId, reviewed_at: new Date() },
        });
        const row = await tx.content_scans.findUnique({ where: { id }, include: withMedia });
        if (!row?.media_assets) throw notFound();
        if (!count) throw new Problem(409, 'scan_closed', 'Über diesen Upload ist schon entschieden');
        const { id: target_id, file_name: title, creator_id } = row.media_assets;
        const entry = { target_type: 'media' as const, target_id };
        if (result === 'clean') {
          await audit(tx, request, {
            ...entry,
            action: 'scan.approve',
            creator_id,
            details: { scan_id: id, title },
          });
          return { row, actionId: null };
        }
        const { row: action } = await takeAction(tx, env, userId, {
          ...entry,
          action: 'block_content',
          reason: reason!,
        });
        await audit(tx, request, {
          ...entry,
          action: 'moderation.block_content',
          creator_id,
          details: { moderation_action_id: action.id, scan_id: id, reason: reason!, title },
        });
        const blocked = await tx.content_scans.findUniqueOrThrow({ where: { id }, include: withMedia });
        return { row: blocked, actionId: action.id };
      });
      if (actionId) await notifyModeration(request, sendModerationEmail, actionId);
      return view(row);
    },
  );
}
