import { REASON_MAX } from '@aera/core/moderation';
import { creatorUrl } from '@aera/core/page';
import type { DbLike, Prisma } from '@aera/db';
import { z } from 'zod';
import type { Env } from '../env';
import { audit } from '../lib/audit';
import { isMinor } from '../lib/birth-date';
import { creatorImageViews } from '../lib/creators';
import { money } from '../lib/fan-views';
import { actionView, findActions } from '../lib/moderation';
import { guardianStatus } from '../lib/onboarding';
import { page, pageArgs, pageQuery } from '../lib/pagination';
import { invalidField, notFound, Problem } from '../lib/problem';
import { hasRole, requireAuth } from '../plugins/sessions';
import type { App } from '../plugins/validation';
import { identityStatus } from './payouts';

const params = z.object({ creatorId: z.uuid() });
const include = {
  payout_accounts: true,
  users_creators_owner_user_idTousers: { select: { birth_date: true } },
} satisfies Prisma.creatorsInclude;
type Row = Prisma.creatorsGetPayload<{ include: typeof include }>;

/** Anteile, die schon verdient sind, aber noch nicht überwiesen. */
const waitingTransfer = {
  kind: { in: ['sale', 'split'] },
  status: 'scheduled',
} satisfies Prisma.transfersWhereInput;
/** Zu sichten gibt es etwas, sobald die Seite online ist oder Geld wartet. */
const toReview: Prisma.creatorsWhereInput = {
  review_status: 'pending',
  OR: [{ status: 'published' }, { status: 'draft', transfers: { some: waitingTransfer } }],
};

/** Schema `AdminCreator`, je Kennung. */
async function creatorViews(db: DbLike, env: Env, rows: Row[]) {
  const creator_id = { in: rows.map((row) => row.id) };
  const [sums, plans, images] = await Promise.all([
    db.transfers.groupBy({
      by: ['creator_id', 'currency'],
      where: { ...waitingTransfer, creator_id },
      _sum: { amount_minor: true },
      orderBy: { currency: 'asc' },
    }),
    db.creator_plans.findMany({ where: { creator_id, ended_at: null } }),
    creatorImageViews(db, env, rows),
  ]);
  return new Map(
    rows.map((row) => [
      row.id,
      {
        id: row.id,
        handle: row.handle,
        name: row.name,
        ...images(row),
        status: row.status,
        review_status: row.review_status,
        identity_status: identityStatus(row.payout_accounts),
        payouts_held: row.payouts_held_at !== null,
        waiting: sums
          .filter((sum) => sum.creator_id === row.id)
          .map((sum) => money(sum._sum.amount_minor ?? 0, sum.currency)),
        is_minor: isMinor(row.users_creators_owner_user_idTousers.birth_date),
        plan: plans.find((plan) => plan.creator_id === row.id)?.plan_code ?? 'standard',
        created_at: row.created_at,
      },
    ]),
  );
}

/** Sichtung der Seiten vor der ersten Auszahlung (A-1). Die Identität prüft Stripe. */
export async function adminCreatorRoutes(app: App) {
  const { db, env, sendReviewEmail } = app.ctx;
  const config = { role: 'moderator' } as const;

  const view = async (tx: DbLike, id: string) => {
    const row = await tx.creators.findUniqueOrThrow({ where: { id }, include });
    return (await creatorViews(tx, env, [row])).get(id)!;
  };

  app.get(
    '/admin/creators',
    {
      config,
      schema: {
        querystring: pageQuery.extend({
          review_status: z.enum(['pending', 'approved', 'rejected']).optional(),
          query: z.string().trim().max(100).optional(),
        }),
      },
    },
    async (request) => {
      const { review_status, query, limit } = request.query;
      const queue = review_status === 'pending';
      // Wer zuerst da war, kommt zuerst dran.
      const { where, ...args } = pageArgs(request.query, queue ? 'asc' : 'desc');
      const rows = await db.creators.findMany({
        where: {
          AND: [
            where,
            { status: { not: 'deleted' } },
            queue ? toReview : { review_status },
            query
              ? {
                  OR: [
                    { name: { contains: query, mode: 'insensitive' } },
                    { handle: { contains: query, mode: 'insensitive' } },
                  ],
                }
              : {},
          ],
        },
        ...args,
        include,
      });
      const items = await creatorViews(db, env, rows);
      return page(rows, limit, (row) => items.get(row.id)!);
    },
  );

  app.get('/admin/creators/:creatorId', { config, schema: { params } }, async (request) => {
    const { creatorId: id } = request.params;
    const creator = await db.creators.findFirst({
      where: { id, status: { not: 'deleted' } },
      include: { ...include, users_creators_reviewed_byTousers: true },
    });
    if (!creator) throw notFound();
    const visible = { creator_id: id, deleted_at: null };
    const published = { ...visible, status: 'published' };
    const url = creatorUrl(env.WEB_ORIGIN, creator.handle);
    const { users_creators_owner_user_idTousers: owner, users_creators_reviewed_byTousers: reviewer } =
      creator;
    const [views, guardian, latest, posts, tiers, products, open_reports, actions, sent] = await Promise.all([
      creatorViews(db, env, [creator]),
      guardianStatus(db, id, owner.birth_date),
      db.posts.findMany({ where: published, orderBy: { published_at: 'desc' }, take: 10 }),
      db.posts.count({ where: published }),
      db.tiers.count({ where: { creator_id: id, status: 'published' } }),
      db.products.count({ where: published }),
      db.reports.count({ where: { creator_id: id, status: { in: ['open', 'in_review'] } } }),
      findActions(db, { where: { creator_id: id }, orderBy: { id: 'desc' }, take: 20 }),
      hasRole(requireAuth(request), 'admin')
        ? db.transfers.groupBy({
            by: ['currency'],
            where: { creator_id: id, status: 'sent', stripe_transfer_id: { not: null } },
            _sum: { amount_minor: true, reversed_minor: true },
            orderBy: { currency: 'asc' },
          })
        : null,
    ]);
    return {
      creator: views.get(id),
      sent_transfers: sent?.map((row) =>
        money((row._sum.amount_minor ?? 0n) - (row._sum.reversed_minor ?? 0n), row.currency),
      ),
      owner_user_id: creator.owner_user_id,
      own: creator.owner_user_id === requireAuth(request).userId,
      url,
      bio: creator.bio,
      published_at: creator.published_at,
      guardian_consent_status: guardian,
      country: creator.payout_accounts?.country ?? null,
      requirements_due: ((creator.payout_accounts?.requirements_due ?? []) as string[]).length,
      verified_at: creator.payout_accounts?.verified_at ?? null,
      reviewed_at: creator.reviewed_at,
      reviewed_by_name: reviewer && (reviewer.display_name ?? reviewer.email),
      review_reason: creator.review_reason,
      counts: { posts, tiers, products, open_reports },
      posts: latest.map((post) => ({
        id: post.id,
        title: post.title,
        url: `${url}/beitrag/${post.slug}`,
        published_at: post.published_at,
      })),
      actions: await Promise.all(actions.map((row) => actionView(db, env, row))),
    };
  });

  app.post(
    '/admin/creators/:creatorId/review',
    {
      config,
      schema: {
        params,
        body: z.strictObject({
          decision: z.enum(['approved', 'rejected']),
          reason: z.string().trim().max(REASON_MAX).optional(),
        }),
      },
    },
    async (request) => {
      const auth = requireAuth(request);
      const { creatorId: id } = request.params;
      const { decision, reason } = request.body;
      if (decision === 'rejected' && !reason) {
        throw invalidField('reason', 'missing', 'Eine Ablehnung braucht eine Begründung');
      }
      const result = await db.$transaction(async (tx) => {
        await tx.$queryRaw`select id from creators where id = ${id}::uuid for update`;
        const creator = await tx.creators.findFirst({ where: { id, status: { not: 'deleted' } } });
        if (!creator) throw notFound();
        const own = creator.owner_user_id === auth.userId;
        if (own && (decision !== 'approved' || !hasRole(auth, 'admin'))) {
          throw new Problem(409, 'own_review', 'Über die eigene Seite entscheidet jemand anderes');
        }
        if (!creator.published_at) {
          throw new Problem(409, 'not_published', 'Diese Seite war noch nie online');
        }
        if (creator.review_status === decision) {
          throw new Problem(409, 'review_unchanged', 'So ist schon entschieden');
        }
        await tx.creators.update({
          where: { id },
          data: {
            review_status: decision,
            review_reason: reason || null,
            reviewed_by: auth.userId,
            reviewed_at: new Date(),
            review_notified_at: null,
          },
        });
        await audit(tx, request, {
          action: `creator.${decision === 'approved' ? 'approve' : 'reject'}`,
          target_type: 'creator',
          target_id: id,
          creator_id: id,
          details: {
            title: creator.name,
            previous: creator.review_status,
            ...(own && { self_approval: true }),
            ...(reason && { reason }),
          },
        });
        return view(tx, id);
      });
      try {
        await sendReviewEmail({ id });
      } catch (err) {
        request.log.error({ err, creator: id }, 'Benachrichtigung über die Sichtung nicht eingereiht');
      }
      return result;
    },
  );
}
