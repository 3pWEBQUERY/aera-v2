import { handleOf } from '@aera/core/page';
import {
  SPLIT_KINDS,
  SPLIT_LIMIT,
  SPLIT_MAX_BPS,
  SPLIT_MIN_BPS,
  SPLIT_ROLE_MAX,
  SPLIT_SCOPES,
} from '@aera/core/splits';
import type { DbLike } from '@aera/db';
import { splitInvitesSince } from '@aera/db/splits';
import { z } from 'zod';
import { audit } from '../lib/audit';
import { editing } from '../lib/creators';
import { page, pageArgs, pageQuery } from '../lib/pagination';
import { paymentLabel, paymentLabelInclude } from '../lib/payments';
import { invalidField, notFound, Problem } from '../lib/problem';
import { rateLimit } from '../lib/rate-limit';
import { splitInclude, splitInvitesFor, splitView } from '../lib/splits';
import { normalizeEmail } from '../lib/users';
import { requireAuth, requireCreator } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const params = z.object({ splitId: z.uuid() });
const body = z
  .strictObject({
    /** E-Mail-Adresse oder Adresse einer Seite. */
    to: z.string().trim().min(1).max(254),
    scope: z.enum(SPLIT_SCOPES),
    post_id: z.uuid().optional(),
    product_id: z.uuid().optional(),
    course_id: z.uuid().optional(),
    kinds: z.array(z.enum(SPLIT_KINDS)).max(SPLIT_KINDS.length).default([]),
    role: z
      .string()
      .trim()
      .max(SPLIT_ROLE_MAX)
      .nullish()
      .transform((text) => text || null),
    share_bps: z.int().min(SPLIT_MIN_BPS).max(SPLIT_MAX_BPS),
  })
  .refine(({ scope, post_id }) => (scope === 'post') === Boolean(post_id), { path: ['post_id'] })
  .refine(({ scope, product_id }) => (scope === 'product') === Boolean(product_id), { path: ['product_id'] })
  .refine(({ scope, course_id }) => (scope === 'course') === Boolean(course_id), { path: ['course_id'] })
  .refine(({ scope, kinds }) => (scope === 'page') === kinds.length > 0, { path: ['kinds'] });
type Input = z.infer<typeof body>;

/** Was zählt, wenn Anteile zusammengerechnet werden: Laufendes und Einladungen, die noch gelten. */
const counting = () => ({
  OR: [{ status: 'active' }, { status: 'invited', invited_at: { gt: splitInvitesSince() } }],
});

/**
 * Umsatz teilen (P-1, P-3). Der Inhaber bietet einen Anteil an, die andere Seite nimmt an. Eine Vereinbarung wird nie
 * geändert, nur beendet und neu angelegt; so weiss jede Seite immer, was gilt.
 */
export async function splitRoutes(app: App) {
  const { db, env, redis, sendSplitEmail } = app.ctx;

  /** Findet die Person, die den Anteil bekommen soll. Ob zu einer E-Mail-Adresse ein Konto gehört, bleibt geheim. */
  async function recipient(tx: DbLike, creatorId: string, ownEmail: string | null, to: string) {
    if (z.email().safeParse(to).success) {
      const email = normalizeEmail(to);
      if (ownEmail?.toLowerCase() === email)
        throw invalidField('to', 'own_page', 'Das ist deine eigene Adresse');
      return { email, recipient_id: null };
    }
    const handle = handleOf(env.WEB_ORIGIN, to);
    const found = handle && (await tx.creators.findFirst({ where: { handle, status: 'published' } }));
    if (!found) throw invalidField('to', 'not_found', 'Diese Seite gibt es nicht');
    if (found.id === creatorId) throw invalidField('to', 'own_page', 'Das ist die eigene Seite');
    return { email: null, recipient_id: found.id };
  }

  async function requireTarget(tx: DbLike, creator_id: string, { post_id, product_id, course_id }: Input) {
    if (post_id && !(await tx.posts.count({ where: { id: post_id, creator_id, deleted_at: null } })))
      throw invalidField('post_id', 'not_found', 'Diesen Beitrag gibt es nicht');
    const product = { id: product_id, creator_id, status: { not: 'archived' } };
    if (product_id && !(await tx.products.count({ where: product })))
      throw invalidField('product_id', 'not_found', 'Dieses Produkt gibt es nicht');
    const course = { id: course_id, creator_id, status: { not: 'archived' } };
    if (course_id && !(await tx.courses.count({ where: course })))
      throw invalidField('course_id', 'not_found', 'Diesen Kurs gibt es nicht');
  }

  app.get('/splits', { config: { access: 'user' } }, async (request) => {
    const { creatorId: creator_id } = requireCreator(request);
    const rows = await db.splits.findMany({
      where: {
        creator_id,
        OR: [
          { status: { in: ['invited', 'active'] } },
          { status: 'declined', ended_at: { gt: splitInvitesSince() } },
        ],
      },
      include: splitInclude,
      orderBy: { id: 'desc' },
    });
    return { items: await Promise.all(rows.map((row) => splitView(db, env, row, 'given'))) };
  });

  app.post('/splits', { config: { access: 'second_factor' }, schema: { body } }, async (request, reply) => {
    await rateLimit(redis, `split-invite:${requireCreator(request).creatorId}`, 30, 24 * 3600);
    const input = request.body;
    const kinds = SPLIT_KINDS.filter((kind) => input.kinds.includes(kind));
    const row = await editing(request, async (tx, { id: creator_id }, { userId }) => {
      const own = await tx.users.findUniqueOrThrow({ where: { id: userId }, select: { email: true } });
      const who = await recipient(tx, creator_id, own.email, input.to);
      await requireTarget(tx, creator_id, input);
      if ((await tx.splits.count({ where: { creator_id, ...counting() } })) >= SPLIT_LIMIT)
        throw new Problem(409, 'too_many_splits', `Höchstens ${SPLIT_LIMIT} Vereinbarungen auf einmal`);
      const same = await tx.splits.findMany({
        where: {
          creator_id,
          scope: input.scope,
          post_id: input.post_id,
          product_id: input.product_id,
          course_id: input.course_id,
          ...(input.scope === 'page' && { kinds: { hasSome: kinds } }),
          ...counting(),
        },
      });
      if (
        same.some((other) =>
          who.email ? other.email?.toLowerCase() === who.email : other.recipient_id === who.recipient_id,
        )
      )
        throw invalidField('to', 'taken', 'Diese Person hat hier schon einen Anteil');
      // Bei der ganzen Seite zählt jede Einnahmeart für sich.
      const taken = Math.max(
        ...(input.scope === 'page' ? kinds : [null]).map((kind) =>
          same
            .filter((other) => kind === null || other.kinds.includes(kind))
            .reduce((sum, { share_bps }) => sum + share_bps, 0),
        ),
      );
      if (taken + input.share_bps > SPLIT_MAX_BPS)
        throw invalidField(
          'share_bps',
          'too_much',
          `Zusammen höchstens ${SPLIT_MAX_BPS / 100} %, vergeben sind schon ${taken / 100} %`,
        );
      const created = await tx.splits.create({
        data: {
          creator_id,
          ...who,
          scope: input.scope,
          post_id: input.post_id,
          product_id: input.product_id,
          course_id: input.course_id,
          kinds,
          role: input.role,
          share_bps: input.share_bps,
          invited_by: userId,
        },
        include: splitInclude,
      });
      await audit(tx, request, {
        action: 'split.invite',
        actor_kind: 'creator',
        target_type: 'split',
        target_id: created.id,
        creator_id,
        details: { scope: created.scope, share_bps: created.share_bps },
      });
      return created;
    });
    await sendSplitEmail({ id: row.id, event: 'invited' });
    return reply.code(201).send(await splitView(db, env, row, 'given'));
  });

  /** Hält fest, dass eine Seite beendet oder abgelehnt hat, und sagt es der anderen. */
  async function end(id: string, status: 'invited' | 'active', by: 'creator' | 'recipient') {
    const { count } = await db.splits.updateMany({
      where: { id, status },
      data: {
        status: status === 'invited' && by === 'recipient' ? 'declined' : 'ended',
        ended_at: new Date(),
      },
    });
    // Inzwischen beantwortet oder schon beendet: Wer es nochmals versucht, sieht den neuen Stand.
    if (!count) throw notFound();
    if (status === 'active') await sendSplitEmail({ id, event: `ended_by_${by}` });
    else if (by === 'recipient') await sendSplitEmail({ id, event: 'declined' });
  }
  const open = { in: ['invited', 'active'] };

  app.delete(
    '/splits/:splitId',
    { config: { access: 'user' }, schema: { params } },
    async (request, reply) => {
      const { creatorId: creator_id } = requireCreator(request);
      const row = await db.splits.findFirst({
        where: { id: request.params.splitId, creator_id, status: open },
      });
      if (!row) throw notFound();
      await end(row.id, row.status as 'invited' | 'active', 'creator');
      return reply.code(204).send();
    },
  );

  /** Anteile, die diese Person bekommt oder angeboten hat. Auch ohne eigene Seite, damit sie sieht, worum es geht. */
  app.get('/me/splits', { config: { access: 'user' } }, async (request) => {
    const { userId, creatorId } = requireAuth(request);
    const [account, rows] = await Promise.all([
      creatorId ? db.payout_accounts.findUnique({ where: { creator_id: creatorId } }) : null,
      splitInvitesFor(db, userId, creatorId).then((invites) =>
        db.splits.findMany({
          where: { OR: [invites, ...(creatorId ? [{ recipient_id: creatorId, status: 'active' }] : [])] },
          include: splitInclude,
          orderBy: { id: 'desc' },
        }),
      ),
    ]);
    return {
      has_page: creatorId !== null,
      payout_ready: Boolean(account?.payouts_enabled),
      items: await Promise.all(rows.map((row) => splitView(db, env, row, 'received'))),
    };
  });

  app.post(
    '/me/splits/:splitId/accept',
    { config: { access: 'second_factor' }, schema: { params } },
    async (request) => {
      const { userId, creatorId } = requireAuth(request);
      const invites = await splitInvitesFor(db, userId, creatorId);
      const where = { AND: [{ id: request.params.splitId }, invites] };
      if (!(await db.splits.count({ where }))) throw notFound();
      if (!creatorId) throw new Problem(403, 'creator_required', 'Dafür braucht es eine Creator-Seite');
      // Ohne Auszahlungskonto bliebe das Geld liegen.
      const account = await db.payout_accounts.findUnique({ where: { creator_id: creatorId } });
      if (!account?.payouts_enabled)
        throw new Problem(409, 'payout_required', 'Zuerst muss die Auszahlung eingerichtet sein');
      const row = await db.$transaction(async (tx) => {
        const { count } = await tx.splits.updateMany({
          where,
          data: { status: 'active', recipient_id: creatorId, accepted_at: new Date() },
        });
        if (!count) throw notFound();
        await audit(tx, request, {
          action: 'split.accept',
          actor_kind: 'creator',
          target_type: 'split',
          target_id: request.params.splitId,
          creator_id: creatorId,
        });
        return tx.splits.findUniqueOrThrow({
          where: { id: request.params.splitId },
          include: splitInclude,
        });
      });
      await sendSplitEmail({ id: row.id, event: 'accepted' });
      return splitView(db, env, row, 'received');
    },
  );

  /** Einladung ablehnen oder auf den laufenden Anteil verzichten. */
  app.delete(
    '/me/splits/:splitId',
    { config: { access: 'user' }, schema: { params } },
    async (request, reply) => {
      const { userId, creatorId } = requireAuth(request);
      const invites = await splitInvitesFor(db, userId, creatorId);
      const row = await db.splits.findFirst({
        where: {
          id: request.params.splitId,
          OR: [invites, ...(creatorId ? [{ recipient_id: creatorId, status: 'active' }] : [])],
        },
      });
      if (!row) throw notFound();
      await end(row.id, row.status as 'invited' | 'active', 'recipient');
      return reply.code(204).send();
    },
  );

  /** Was andere Seiten abgegeben haben. Wer gekauft hat, geht nur den Verkäufer etwas an und fehlt darum. */
  app.get(
    '/me/split-income',
    { config: { access: 'second_factor' }, schema: { querystring: pageQuery } },
    async (request) => {
      const { creatorId: creator_id } = requireAuth(request);
      if (!creator_id) throw new Problem(403, 'creator_required', 'Dafür braucht es eine Creator-Seite');
      const { where, ...args } = pageArgs(request.query);
      const rows = await db.split_shares.findMany({
        where: { ...where, creator_id },
        include: {
          splits: { select: { role: true } },
          payments: {
            include: {
              ...paymentLabelInclude,
              creators: { select: { name: true } },
              split_shares: { where: { creator_id }, select: { amount_minor: true } },
              transfers: { where: { kind: 'split', creator_id }, orderBy: { id: 'desc' }, take: 1 },
              ledger_transactions: {
                where: { kind: 'split' },
                select: { ledger_entries: { where: { creator_id }, select: { amount_minor: true } } },
              },
            },
          },
        },
        ...args,
      });
      return page(rows, request.query.limit, ({ id, amount_minor, splits: split, payments: payment }) => {
        const sum = (list: { amount_minor: bigint }[]) =>
          list.reduce((total, row) => total + Number(row.amount_minor), 0);
        // Erstattungen kürzen alle Anteile derselben Zahlung gleich stark.
        const all = sum(payment.split_shares);
        const kept = -sum(payment.ledger_transactions.flatMap((booking) => booking.ledger_entries));
        const amount = Number(amount_minor);
        const [transfer] = payment.transfers;
        return {
          id,
          paid_at: payment.paid_at,
          creator_name: payment.creators.name,
          ...paymentLabel(payment),
          role: split?.role ?? null,
          currency: payment.currency,
          amount_minor: amount,
          returned_minor: amount - Math.round((amount * kept) / all),
          transfer_status: transfer?.status ?? null,
        };
      });
    },
  );
}
