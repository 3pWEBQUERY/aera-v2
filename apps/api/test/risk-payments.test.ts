import { randomUUID } from 'node:crypto';
import { bookPayment, completeOrder, createOrder, recordPayment } from '@aera/db/purchases';
import { applyDispute, applyRefund } from '@aera/db/refunds';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { code, createHarness, type Harness } from './harness';
import { signInStaff } from './staff';

type Client = Awaited<ReturnType<Harness['signIn']>>;
let h: Harness;
let admin: Client;
let creatorId: string;
beforeAll(async () => {
  h = await createHarness();
  admin = await signInStaff(h, 'admin');
  const owner = await h.signIn('mira@example.com');
  const creator = await h.db.creators.create({
    data: { owner_user_id: owner.user.id, handle: 'mira-geld', name: 'Mira', status: 'published' },
  });
  creatorId = creator.id;
});
afterAll(() => h?.close());

async function sale(riskLevel?: 'normal' | 'elevated' | 'highest') {
  const fan = await h.db.users.create({ data: { email: `${randomUUID()}@example.com` } });
  const paidAt = new Date();
  const order = await createOrder(h.db, {
    creatorId,
    userId: fan.id,
    currency: 'CHF',
    line: { kind: 'tip', amount: 1000 },
    checkoutTokenHash: new Uint8Array(Buffer.from(randomUUID())),
    withdrawalWaiverAt: null,
  });
  await completeOrder(h.db, order.id, paidAt);
  const payment = await recordPayment(h.db, {
    creatorId,
    userId: fan.id,
    for: { orderId: order.id },
    method: 'card',
    currency: 'CHF',
    gross: 1000,
    tax: 0,
    chargeId: `ch_${randomUUID()}`,
    paidAt,
    riskLevel,
  });
  await bookPayment(h.db, payment.id, { processingFee: 59, settlementCurrency: 'CHF', settlementRate: 1 });
  return payment.id;
}
const list = async (query = '') => {
  const { items } = (await admin.request('GET', `/v1/admin/payments?limit=100&${query}`)).json();
  return items as { payment: { id: string }; refunds: object[] }[];
};
const ids = async (query: string) => (await list(query)).map((item) => item.payment.id);

it('trennt Rückbuchungen, Erstattungen und Verdacht vom Rest', async () => {
  const normal = await sale('normal');
  const risky = await sale('highest');
  const disputed = await sale();
  const due = new Date('2027-01-10T12:00:00Z');
  await applyDispute(h.db, disputed, {
    stripeId: 'dp_1',
    amount: 1000,
    reason: 'fraudulent',
    status: 'needs_response',
    withdrawn: true,
    fee: 0,
    evidenceDueAt: due,
  });
  expect(await ids('')).toEqual([disputed, risky, normal]);
  expect(await ids('risk_level=elevated,highest')).toEqual([risky]);
  expect(await ids('has_refund=true')).toEqual([]);
  expect(await list('has_dispute=true')).toMatchObject([
    {
      payment: { id: disputed, status: 'disputed', gross_minor: 1000 },
      creator_name: 'Mira',
      stripe_url: expect.stringMatching(/^https:\/\/dashboard\.stripe\.com\/.*payments\/ch_/),
      dispute: { status: 'needs_response', reason: 'fraudulent', evidence_due_at: due.toISOString() },
    },
  ]);
  const { receipt_number } = await h.db.payments.findUniqueOrThrow({ where: { id: normal } });
  expect(await ids(`receipt_number=${receipt_number!.toLowerCase()}`)).toEqual([normal]);
  const moderator = await signInStaff(h, 'moderator');
  expect(code(await moderator.request('GET', '/v1/admin/payments'))).toEqual([403, 'role_required']);
});

it('erstattet als Plattform, einmal je Schlüssel, und hält es im Protokoll fest', async () => {
  const id = await sale();
  const refund = (body: object, key: string = randomUUID()) =>
    admin.request('POST', `/v1/admin/payments/${id}/refund`, body, { 'idempotency-key': key });
  const key = randomUUID();
  const twice = await Promise.all([
    refund({ reason: 'fraud', amount_minor: 400 }, key),
    refund({ reason: 'fraud', amount_minor: 400 }, key),
  ]);
  expect(twice.map((r) => r.statusCode)).toEqual([201, 201]);
  expect(twice[0]!.json().id).toBe(twice[1]!.json().id);
  expect(code(await refund({ reason: 'fraud', amount_minor: 601 }))).toEqual([422, 'invalid_input']);
  expect(await h.db.audit_log.findMany({ where: { target_id: id } })).toMatchObject([
    {
      action: 'payment.refund',
      creator_id: creatorId,
      details: { amount_minor: 400, refund_reason: 'fraud' },
    },
  ]);
  expect(await h.db.refunds.findFirst({ where: { payment_id: id } })).toMatchObject({
    initiated_by: admin.user.id,
  });
  await applyRefund(h.db, twice[0]!.json().id, { stripeId: 're_1', status: 'failed' });
  // Eine gescheiterte Erstattung bleibt sichtbar, zählt aber nicht als erstattet.
  expect((await list('has_refund=true'))[0]).toMatchObject({
    payment: { refunded_minor: 0, refund_pending_minor: 0 },
    refunds: [{ status: 'failed', amount: { amount_minor: 400 } }],
  });
  expect((await refund({ reason: 'requested' })).json().amount.amount_minor).toBe(1000);
  expect(
    code(
      await admin.request(
        'POST',
        `/v1/admin/payments/${randomUUID()}/refund`,
        { reason: 'fraud' },
        { 'idempotency-key': randomUUID() },
      ),
    ),
  ).toEqual([404, 'not_found']);
});
