import { randomUUID } from 'node:crypto';
import { bookPlanDispute, bookPlanPayment, bookPlanRefund } from '@aera/db/plans';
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

it('zeigt Zahlungen für Tarife in derselben Liste, ohne sie dem Creator anzurechnen', async () => {
  const older = await sale();
  const stripe_subscription_id = `sub_${randomUUID()}`;
  const switchedAt = new Date('2026-12-24T20:55:10.400Z');
  await h.db.creator_plans.create({
    data: {
      creator_id: creatorId,
      plan_code: 'business',
      previous_plan_code: 'pro',
      plan_since: switchedAt,
      status: 'active',
      stripe_subscription_id,
    },
  });
  // Stripe schneidet die Bruchteile der Sekunde ab; bezahlt ist trotzdem der neue Tarif.
  const paidAt = new Date('2026-12-24T20:55:10Z');
  const charge = { id: `py_${randomUUID()}`, amount: 14900, currency: 'CHF', paidAt };
  await bookPlanPayment(h.db, stripe_subscription_id, charge);
  await bookPlanPayment(h.db, stripe_subscription_id, charge);
  const newer = await sale();

  type Item = { plan?: string; id?: string; payment?: { id: string } };
  const items = async (query = '') =>
    (await admin.request('GET', `/v1/admin/payments?limit=100&${query}`)).json().items as Item[];
  const plans = async (query = '') => (await items(query)).filter((item) => item.plan);
  const [paid, ...more] = await plans();
  expect(more).toEqual([]);
  expect(paid).toEqual({
    id: expect.any(String),
    plan: 'business',
    creator_id: creatorId,
    creator_name: 'Mira',
    amount: { amount_minor: 14900, currency: 'CHF' },
    refunded_minor: 0,
    status: 'succeeded',
    paid_at: paidAt.toISOString(),
    stripe_url: expect.stringMatching(new RegExp(`payments/${charge.id}$`)),
  });
  expect((await items()).slice(0, 3).map((item) => item.id ?? item.payment!.id)).toEqual([
    newer,
    paid!.id,
    older,
  ]);
  // Seite für Seite kommt jede Zahlung genau einmal.
  const seen: string[] = [];
  let cursor = '';
  do {
    const page = (await admin.request('GET', `/v1/admin/payments?limit=1${cursor}`)).json();
    seen.push(...page.items.map((item: Item) => item.id ?? item.payment!.id));
    cursor = page.next_cursor ? `&cursor=${page.next_cursor}` : '';
  } while (cursor);
  expect(seen).toEqual((await items()).map((item) => item.id ?? item.payment!.id));

  for (const query of ['has_refund=true', 'has_dispute=true', 'risk_level=highest', 'receipt_number=X'])
    expect(await plans(query)).toEqual([]);
  const refund = { stripeId: `re_${randomUUID()}`, charge: charge.id, amount: 900 };
  await bookPlanRefund(h.db, { ...refund, status: 'succeeded' });
  await bookPlanRefund(h.db, { ...refund, status: 'succeeded' });
  expect(await plans('has_refund=true')).toMatchObject([
    { refunded_minor: 900, status: 'partially_refunded' },
  ]);
  await bookPlanRefund(h.db, { ...refund, status: 'failed' });
  expect(await plans()).toMatchObject([{ refunded_minor: 0, status: 'succeeded' }]);
  const dispute = { stripeId: `dp_${randomUUID()}`, charge: charge.id, amount: 14900 };
  await bookPlanDispute(h.db, { ...dispute, status: 'needs_response', withdrawn: true });
  expect(await plans('has_dispute=true')).toMatchObject([{ status: 'disputed' }]);
  await bookPlanDispute(h.db, { ...dispute, status: 'won', withdrawn: false });
  expect(await plans('has_dispute=false')).toMatchObject([{ status: 'succeeded' }]);

  expect(await h.db.ledger_entries.count({ where: { creator_id: creatorId, amount_minor: 14900 } })).toBe(0);
  expect(await h.db.payments.count({ where: { gross_minor: 14900 } })).toBe(0);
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
