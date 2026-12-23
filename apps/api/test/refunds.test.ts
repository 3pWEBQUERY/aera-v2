import { randomUUID } from 'node:crypto';
import { bookPayment, completeOrder, createOrder, recordPayment } from '@aera/db/purchases';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { code, createHarness, type Harness } from './harness';

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
});
afterAll(() => h?.close());

async function seller() {
  const handle = `e${randomUUID().slice(0, 8)}`;
  const client = await h.signIn(`${handle}@example.com`);
  const { id } = await h.db.creators.create({
    data: { owner_user_id: client.user.id, handle, name: 'Mira', status: 'published' },
  });
  return { ...client, id };
}
async function sale(creatorId: string) {
  const fan = await h.db.users.create({ data: { email: `${randomUUID()}@example.com` } });
  const order = await createOrder(h.db, {
    creatorId,
    userId: fan.id,
    currency: 'CHF',
    line: { kind: 'tip', amount: 1000 },
    checkoutTokenHash: new Uint8Array(Buffer.from(randomUUID())),
    withdrawalWaiverAt: null,
  });
  const paidAt = new Date();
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
  });
  await bookPayment(h.db, payment.id, {
    processingFee: 59,
    settlementCurrency: 'CHF',
    settlementRate: 1,
  });
  return payment.id;
}

it('merkt eine Erstattung vor, einmal je Schlüssel und nie über den Betrag hinaus', async () => {
  const c = await seller();
  const id = await sale(c.id);
  const refund = (body: object, key: string = randomUUID(), client = c) =>
    client.request('POST', `/v1/payments/${id}/refund`, body, { 'idempotency-key': key });

  await h.db.mfa_factors.create({
    data: {
      user_id: c.user.id,
      kind: 'totp',
      confirmed_at: new Date(),
      secret_encrypted: new Uint8Array([1]),
    },
  });
  expect(code(await refund({ reason: 'requested' }))).toEqual([403, 'mfa_required']);
  await h.db.sessions.updateMany({ where: { user_id: c.user.id }, data: { mfa_verified_at: new Date() } });

  const key = randomUUID();
  const first = await refund({ reason: 'withdrawal', amount_minor: 400 }, key);
  expect(first.statusCode).toBe(201);
  expect(first.json()).toMatchObject({
    payment_id: id,
    amount: { amount_minor: 400, currency: 'CHF' },
    status: 'pending',
  });
  expect((await refund({ reason: 'withdrawal', amount_minor: 400 }, key)).json().id).toBe(first.json().id);
  expect(code(await refund({ reason: 'requested', amount_minor: 601 }))).toEqual([422, 'invalid_input']);
  expect((await refund({ reason: 'requested' })).json().amount.amount_minor).toBe(600);
  expect(code(await refund({ reason: 'requested' }))).toEqual([409, 'not_refundable']);
  const rows = await h.db.refunds.findMany({ where: { payment_id: id } });
  expect(rows.map((row) => row.initiated_by)).toEqual([c.user.id, c.user.id]);
});

it('erstattet nur eigene Zahlungen', async () => {
  const [a, b] = [await seller(), await seller()];
  const id = await sale(b.id);
  await h.db.sessions.updateMany({ where: { user_id: a.user.id }, data: { mfa_verified_at: new Date() } });
  const response = await a.request(
    'POST',
    `/v1/payments/${id}/refund`,
    { reason: 'requested' },
    { 'idempotency-key': randomUUID() },
  );
  expect([403, 404]).toContain(response.statusCode);
  expect(await h.db.refunds.count({ where: { payment_id: id } })).toBe(0);
});
