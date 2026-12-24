import type { Prisma } from '@aera/db';
import { planCharge } from '@aera/db/plans';
import { z } from 'zod';
import type { Env } from '../env';
import { audit } from '../lib/audit';
import { page, pageArgs, pageQuery } from '../lib/pagination';
import { paymentInclude, paymentView, refundBody, refundPayment, refundView } from '../lib/payments';
import { notFound } from '../lib/problem';
import { requireAuth } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const include = {
  ...paymentInclude,
  creators: { select: { name: true } },
  disputes: { orderBy: { id: 'desc' }, take: 1 },
  refunds: { orderBy: { created_at: 'desc' } },
} satisfies Prisma.paymentsInclude;
type RiskRow = Prisma.paymentsGetPayload<{ include: typeof include }>;

const planInclude = {
  creators: { select: { name: true } },
  ledger_transactions: { include: { ledger_entries: { where: { account: 'gross' } } } },
} satisfies Prisma.plan_paymentsInclude;
type PlanRow = Prisma.plan_paymentsGetPayload<{ include: typeof planInclude }>;

/** Beweise zu einer Rückbuchung reicht man bei Stripe ein; dorthin führt der Link. */
const stripeUrl = (env: Env, chargeId: string | null) =>
  chargeId &&
  `https://dashboard.stripe.com${/^(sk|rk)_test_/.test(env.STRIPE_SECRET_KEY ?? '') ? '/test' : ''}/payments/${chargeId}`;

/** Zahlungen, die Aufmerksamkeit brauchen (A-6). */
export async function adminPaymentRoutes(app: App) {
  const { db, env } = app.ctx;
  const config = { role: 'admin' } as const;

  /** Schema `RiskPayment`. */
  const view = (row: RiskRow) => {
    const [dispute] = row.disputes;
    const { currency } = row;
    return {
      payment: paymentView(row),
      creator_id: row.creator_id,
      creator_name: row.creators.name,
      receipt_number: row.receipt_number,
      stripe_url: stripeUrl(env, row.stripe_charge_id),
      risk_level: row.risk_level,
      dispute: dispute
        ? {
            id: dispute.id,
            status: dispute.status,
            amount: { amount_minor: Number(dispute.amount_minor), currency },
            reason: dispute.reason,
            evidence_due_at: dispute.evidence_due_at,
          }
        : null,
      refunds: row.refunds.map((refund) => refundView(refund, currency)),
    };
  };

  /** Schema `PlanPayment`. Tarife bezahlt der Creator der Plattform, darum stehen sie nicht in `payments`. */
  const planView = (row: PlanRow) => {
    const { source_key, ledger_entries } = row.ledger_transactions;
    const { amount_minor, currency } = ledger_entries[0]!;
    const refunded =
      row.refunded_minor > 0 && (row.refunded_minor < amount_minor ? 'partially_refunded' : 'refunded');
    return {
      id: row.id,
      plan: row.plan_code,
      creator_id: row.creator_id,
      creator_name: row.creators.name,
      amount: { amount_minor: Number(amount_minor), currency },
      refunded_minor: Number(row.refunded_minor),
      status: row.disputed_minor > 0 ? 'disputed' : refunded || 'succeeded',
      paid_at: row.paid_at,
      stripe_url: stripeUrl(env, planCharge(source_key)),
    };
  };

  app.get(
    '/admin/payments',
    {
      config,
      schema: {
        querystring: pageQuery.extend({
          risk_level: z
            .string()
            .transform((v) => v.split(','))
            .pipe(z.array(z.enum(['normal', 'elevated', 'highest'])))
            .optional(),
          has_dispute: z.stringbool().optional(),
          has_refund: z.stringbool().optional(),
          receipt_number: z.string().trim().max(60).optional(),
        }),
      },
    },
    async (request) => {
      const { risk_level, has_dispute, has_refund, receipt_number, limit } = request.query;
      const { where, ...args } = pageArgs(request.query);
      const some = (wanted: boolean | undefined) =>
        wanted === undefined ? undefined : { [wanted ? 'some' : 'none']: {} };
      const over = (wanted: boolean | undefined) =>
        wanted === undefined ? undefined : wanted ? { gt: 0 } : 0;
      const [payments, plans] = await Promise.all([
        db.payments.findMany({
          where: {
            ...where,
            risk_level: risk_level && { in: risk_level },
            disputes: some(has_dispute),
            refunds: some(has_refund),
            receipt_number: receipt_number && { equals: receipt_number, mode: 'insensitive' },
          },
          include,
          ...args,
        }),
        // Tarife haben weder Belegnummer noch eine Einstufung des Risikos.
        risk_level || receipt_number
          ? []
          : db.plan_payments.findMany({
              where: { ...where, disputed_minor: over(has_dispute), refunded_minor: over(has_refund) },
              include: planInclude,
              ...args,
            }),
      ]);
      // Beide Listen laufen über dieselbe Art ID, darum reicht ein Cursor.
      const rows = [
        ...payments.map((row) => ({ id: row.id, show: () => view(row) })),
        ...plans.map((row) => ({ id: row.id, show: () => planView(row) })),
      ].sort((a, b) => (a.id < b.id ? 1 : -1));
      return page<(typeof rows)[number], object>(rows, limit, (row) => row.show());
    },
  );

  app.post(
    '/admin/payments/:paymentId/refund',
    {
      config,
      schema: {
        params: z.object({ paymentId: z.uuid() }),
        headers: z.object({ 'idempotency-key': z.string().min(16).max(128) }),
        body: refundBody,
      },
    },
    async (request, reply) => {
      const { userId } = requireAuth(request);
      const payment = await db.payments.findUnique({
        where: { id: request.params.paymentId },
        include: paymentInclude,
      });
      if (!payment) throw notFound();
      const { refund } = await db.$transaction(async (tx) => {
        const result = await refundPayment(tx, env, {
          payment,
          input: request.body,
          key: request.headers['idempotency-key'],
          userId,
        });
        // Ein zweiter Versuch derselben Anfrage ist keine zweite Handlung.
        if (result.created) {
          await audit(tx, request, {
            action: 'payment.refund',
            target_type: 'payment',
            target_id: payment.id,
            creator_id: payment.creator_id,
            details: {
              title: paymentView(payment).label,
              amount_minor: Number(result.refund.amount_minor),
              currency: payment.currency,
              refund_reason: result.refund.reason,
            },
          });
        }
        return result;
      });
      return reply.code(201).send(refundView(refund, payment.currency));
    },
  );
}
