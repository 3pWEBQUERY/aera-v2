import { ACTION_TARGETS, ACTIONS, REASON_MAX, REPORT_CATEGORIES } from '@aera/core/moderation';
import { isMark } from '@aera/core/page';
import { Prisma } from '@aera/db';
import { z } from 'zod';
import { audit } from '../lib/audit';
import {
  actionView,
  findActions,
  findTarget,
  liftAction,
  notifyModeration,
  takeAction,
  targetView,
} from '../lib/moderation';
import { prepareUpload } from '../lib/media';
import { page, pageArgs, pageQuery } from '../lib/pagination';
import { invalidField, notFound, Problem } from '../lib/problem';
import { hasRole, requireAuth, type Auth } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const reason = z.string().trim().min(1).max(REASON_MAX);
const OPEN = ['open', 'in_review'];
const STATUSES = [...OPEN, 'actioned', 'dismissed'];
const reportParams = z.object({ reportId: z.uuid() });

const reportCursor = z
  .string()
  .transform((v) => Buffer.from(v, 'base64url').toString().split('|'))
  .pipe(z.tuple([z.iso.datetime(), z.uuid()]));

const reporter = { users_reports_reporter_user_idTousers: { select: { email: true } } };
type ReportRow = Prisma.reportsGetPayload<{ include: typeof reporter }>;

/** Auszahlungen anhalten und freigeben gehört zur Rolle Admin (PRD Abschnitt 3). */
function requirePayoutRole(auth: Auth, action: string) {
  if (action === 'hold_payouts' && !hasRole(auth, 'admin')) {
    throw new Problem(403, 'role_required', 'Auszahlungen hält nur ein Admin an');
  }
}

/** Admin-Bereich: Meldungen, Massnahmen und Protokoll (A-3, A-4, A-5, A-10). */
export async function adminRoutes(app: App) {
  const { db, env, sendModerationEmail } = app.ctx;
  const moderator = { role: 'moderator' } as const;

  /** Schemas `AdminReport`. */
  const reportView = async (row: ReportRow) => ({
    id: row.id,
    target_type: row.target_type,
    target_id: row.target_id,
    target: targetView(await findTarget(db, env, row.target_type, row.target_id)),
    creator_id: row.creator_id,
    category: row.category,
    description: row.description,
    copyright_claim: row.copyright_claim,
    reporter_email: row.reporter_email ?? row.users_reports_reporter_user_idTousers?.email ?? null,
    status: row.status,
    assigned_to: row.assigned_to,
    due_at: row.due_at,
    resolved_at: row.resolved_at,
    created_at: row.created_at,
  });

  /** Offene nach Frist, die dringendste zuerst; Erledigte mit der neusten Frist zuerst. */
  app.get(
    '/admin/reports',
    {
      config: moderator,
      schema: {
        querystring: pageQuery.extend({
          status: z
            .string()
            .transform((v) => v.split(','))
            .pipe(z.array(z.enum(STATUSES)))
            .optional(),
          category: z.enum(REPORT_CATEGORIES).optional(),
        }),
      },
    },
    async (request) => {
      const { status, category, cursor, limit } = request.query;
      const closed = status?.every((s) => !OPEN.includes(s)) ?? false;
      const [order, after] = closed ? (['desc', 'lt'] as const) : (['asc', 'gt'] as const);
      let from: Prisma.reportsWhereInput = {};
      if (cursor) {
        const parsed = reportCursor.safeParse(cursor);
        if (!parsed.success) throw new Problem(400, 'bad_request', 'Cursor ist ungültig');
        const [due_at, id] = parsed.data;
        from = { OR: [{ due_at: { [after]: due_at } }, { due_at, id: { [after]: id } }] };
      }
      const rows = await db.reports.findMany({
        where: { ...from, category, ...(status && { status: { in: status } }) },
        include: reporter,
        orderBy: [{ due_at: order }, { id: order }],
        take: limit + 1,
      });
      const last = rows.length > limit ? rows[limit - 1] : undefined;
      return {
        items: await Promise.all(rows.slice(0, limit).map(reportView)),
        next_cursor: last
          ? Buffer.from(`${last.due_at.toISOString()}|${last.id}`).toString('base64url')
          : null,
      };
    },
  );

  /** Alles für den Entscheid auf einmal: der gemeldete Inhalt ganz, frühere Massnahmen und was möglich ist. */
  app.get(
    '/admin/reports/:reportId',
    { config: moderator, schema: { params: reportParams } },
    async (request) => {
      const auth = requireAuth(request);
      const report = await db.reports.findUnique({
        where: { id: request.params.reportId },
        include: reporter,
      });
      if (!report) throw notFound();
      const { target_type, target_id } = report;
      const target = await findTarget(db, env, target_type, target_id);
      const [post, comment, others] = await Promise.all([
        target_type === 'post'
          ? db.posts.findFirst({
              where: { id: target_id, deleted_at: null },
              include: {
                post_blocks: { orderBy: { position: 'asc' } },
                post_media: {
                  orderBy: { position: 'asc' },
                  include: { media_assets: true },
                },
              },
            })
          : null,
        target_type === 'comment'
          ? db.comments.findUnique({
              where: { id: target_id },
              include: { comment_media: { orderBy: { position: 'asc' }, include: { media_assets: true } } },
            })
          : null,
        db.reports.count({ where: { id: { not: report.id }, target_type, target_id } }),
      ]);
      const product =
        target_type === 'product'
          ? await db.products.findUnique({
              where: { id: target_id },
              include: { product_files: { orderBy: { position: 'asc' }, include: { media_assets: true } } },
            })
          : null;
      // Vom Gespräch sieht die Moderation nur diese eine Nachricht.
      const message =
        target_type === 'message'
          ? await db.messages.findUnique({
              where: { id: target_id },
              include: {
                message_attachments: { orderBy: { position: 'asc' }, include: { media_assets: true } },
              },
            })
          : null;
      const thread =
        target_type === 'forum_thread'
          ? await db.forum_threads.findUnique({
              where: { id: target_id },
              include: {
                forum_thread_media: { orderBy: { position: 'asc' }, include: { media_assets: true } },
              },
            })
          : null;
      const answer =
        target_type === 'forum_comment'
          ? await db.forum_comments.findUnique({
              where: { id: target_id },
              include: {
                forum_comment_media: { orderBy: { position: 'asc' }, include: { media_assets: true } },
              },
            })
          : null;
      const text = post
        ? post.post_blocks
            .filter((block) => !isMark(block))
            .map((block) => (block.content as { text?: string }).text ?? '')
            .join('\n\n')
        : (comment?.body ??
          answer?.search_text ??
          (thread && [thread.search_text, thread.link_url].filter(Boolean).join('\n\n')) ??
          message?.body ??
          product?.description ??
          (target_type === 'creator' ? target?.creator?.bio : null));

      // Vom Inhalt über die Seite zum Konto dahinter.
      const possible: [type: string, id: string, action: keyof typeof ACTION_TARGETS][] = [];
      if (target) {
        if (target_type !== 'creator') possible.push([target_type, target_id, 'block_content']);
        if (target.creator && target.user_id === target.creator.owner_user_id) {
          possible.push(['creator', target.creator.id, 'suspend_account']);
          if (hasRole(auth, 'admin')) possible.push(['creator', target.creator.id, 'hold_payouts']);
        }
        possible.push(['user', target.user_id, 'suspend_account']);
      }
      const ids = [...new Set(possible.map(([, id]) => id))];
      const actions = await findActions(db, {
        where: { target_id: { in: ids } },
        orderBy: { id: 'desc' },
        take: 50,
      });
      return {
        report: await reportView(report),
        text: text || null,
        media: (
          post?.post_media ??
          product?.product_files ??
          message?.message_attachments ??
          thread?.forum_thread_media ??
          answer?.forum_comment_media ??
          comment?.comment_media ??
          []
        ).map((m) => {
          const file = m.media_assets;
          const title = ('title' in m && m.title) || file.file_name;
          return { id: file.id, kind: file.kind, title, status: file.status };
        }),
        other_reports: others,
        actions: await Promise.all(actions.map((row) => actionView(db, env, row))),
        options: possible.map(([type, id, action]) => ({
          target_type: type,
          target_id: id,
          action,
          active: actions.some(
            (a) =>
              a.target_type === type &&
              a.target_id === id &&
              a.action === action &&
              !a.other_moderation_actions,
          ),
        })),
      };
    },
  );

  app.patch(
    '/admin/reports/:reportId',
    {
      config: moderator,
      schema: {
        params: reportParams,
        body: z.strictObject({
          status: z.enum(['in_review', 'dismissed']).optional(),
          assigned_to: z.uuid().nullable().optional(),
          note: z.string().trim().max(REASON_MAX).optional(),
        }),
      },
    },
    async (request) => {
      const { reportId: id } = request.params;
      const { status, assigned_to, note } = request.body;
      await db.$transaction(async (tx) => {
        const [report] = await tx.$queryRaw<{ status: string; creator_id: string | null }[]>`
          select status, creator_id from reports where id = ${id}::uuid for update`;
        if (!report) throw notFound();
        if (!OPEN.includes(report.status)) {
          throw new Problem(409, 'report_closed', 'Über diese Meldung ist schon entschieden');
        }
        if (assigned_to && !(await tx.platform_roles.count({ where: { user_id: assigned_to } }))) {
          throw invalidField('assigned_to', 'not_found', 'Diese Person gehört nicht zum Team');
        }
        await tx.reports.update({
          where: { id },
          data: { status, assigned_to, resolved_at: status === 'dismissed' ? new Date() : undefined },
        });
        await audit(tx, request, {
          action: status === 'dismissed' ? 'report.dismiss' : 'report.update',
          target_type: 'report',
          target_id: id,
          creator_id: report.creator_id,
          details: {
            ...(status && { status }),
            ...(assigned_to !== undefined && { assigned_to }),
            ...(note && { note }),
          },
        });
      });
      return reportView(await db.reports.findUniqueOrThrow({ where: { id }, include: reporter }));
    },
  );

  app.get(
    '/admin/moderation-actions',
    { config: moderator, schema: { querystring: pageQuery.extend({ target_id: z.uuid().optional() }) } },
    async (request) => {
      const { target_id, limit } = request.query;
      const { where, ...args } = pageArgs(request.query);
      const rows = await findActions(db, { where: { ...where, target_id }, ...args });
      const { items, next_cursor } = page(rows, limit, (row) => actionView(db, env, row));
      return { items: await Promise.all(items), next_cursor };
    },
  );

  app.post(
    '/admin/moderation-actions',
    {
      config: moderator,
      schema: {
        body: z.strictObject({
          report_id: z.uuid().optional(),
          target_type: z.enum([...new Set(Object.values(ACTION_TARGETS).flat())]),
          target_id: z.uuid(),
          action: z.enum(ACTIONS),
          reason,
        }),
      },
    },
    async (request, reply) => {
      const auth = requireAuth(request);
      const { report_id, target_type, target_id, action } = request.body;
      requirePayoutRole(auth, action);
      const row = await db.$transaction(async (tx) => {
        const now = new Date();
        if (report_id) {
          const { count } = await tx.reports.updateMany({
            where: { id: report_id, status: { in: OPEN } },
            data: { status: 'actioned', resolved_at: now, assigned_to: auth.userId },
          });
          if (!count) throw new Problem(409, 'report_closed', 'Über diese Meldung ist schon entschieden');
        }
        const { row, target } = await takeAction(tx, env, auth.userId, request.body);
        // Wer dasselbe gemeldet hat, wartet auf denselben Entscheid.
        const same =
          action === 'hold_payouts'
            ? []
            : await tx.reports.updateManyAndReturn({
                where: { target_type, target_id, status: { in: OPEN } },
                data: { status: 'actioned', resolved_at: now, assigned_to: auth.userId },
                select: { id: true },
              });
        await audit(tx, request, {
          action: `moderation.${action}`,
          target_type,
          target_id,
          creator_id: target.creator?.id,
          details: {
            moderation_action_id: row.id,
            reason: row.reason,
            title: target.title,
            report_ids: [...(report_id ? [report_id] : []), ...same.map((r) => r.id)],
          },
        });
        return row;
      });
      await notifyModeration(request, sendModerationEmail, row.id);
      return reply.code(201).send(await actionView(db, env, row));
    },
  );

  app.post(
    '/admin/moderation-actions/:actionId/lift',
    {
      config: moderator,
      schema: { params: z.object({ actionId: z.uuid() }), body: z.strictObject({ reason }) },
    },
    async (request) => {
      const auth = requireAuth(request);
      const { actionId } = request.params;
      const known = await db.moderation_actions.findUnique({ where: { id: actionId } });
      if (!known || known.action === 'lift') throw notFound();
      requirePayoutRole(auth, known.action);
      const { row, lift } = await db.$transaction(async (tx) => {
        const done = await liftAction(tx, env, auth.userId, actionId, request.body.reason);
        await audit(tx, request, {
          action: 'moderation.lift',
          target_type: known.target_type,
          target_id: known.target_id,
          creator_id: known.creator_id,
          details: {
            moderation_action_id: actionId,
            lifted: known.action,
            reason: request.body.reason,
            title: done.target?.title ?? null,
          },
        });
        return done;
      });
      // Traf die Sperre den Upload vor dem Aufbereiten, geht es jetzt damit weiter.
      if (known.target_type === 'media') {
        const media = await db.media_assets.findUnique({ where: { id: known.target_id } });
        if (media?.status === 'processing') await prepareUpload(app.ctx, media);
      }
      await notifyModeration(request, sendModerationEmail, lift.id);
      return actionView(db, env, row);
    },
  );

  app.get(
    '/admin/audit-log',
    {
      config: { role: 'admin' },
      schema: {
        querystring: pageQuery.extend({
          actor_user_id: z.uuid().optional(),
          target_id: z.string().max(100).optional(),
          action: z.string().max(100).optional(),
        }),
      },
    },
    async (request) => {
      const { actor_user_id, target_id, action, limit } = request.query;
      const { where, ...args } = pageArgs(request.query);
      const rows = await db.audit_log.findMany({
        where: { ...where, actor_user_id, target_id, action },
        ...args,
      });
      const people = await db.users.findMany({
        where: { id: { in: rows.flatMap((row) => row.actor_user_id ?? []) } },
        select: { id: true, display_name: true, email: true },
      });
      return page(rows, limit, (row) => {
        const actor = people.find((user) => user.id === row.actor_user_id);
        return {
          id: row.id,
          actor_user_id: row.actor_user_id,
          actor_name: actor ? (actor.display_name ?? actor.email) : null,
          actor_kind: row.actor_kind,
          action: row.action,
          target_type: row.target_type,
          target_id: row.target_id,
          details: row.details,
          created_at: row.created_at,
        };
      });
    },
  );
}
