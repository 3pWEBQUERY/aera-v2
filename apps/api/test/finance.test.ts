import { randomUUID } from 'node:crypto';
import { applyRefund } from '@aera/db/refunds';
import { createStatements, type StatementTotals } from '@aera/db/statements';
import { afterAll, beforeAll, expect, it } from 'vitest';
import type { BankPayout, Payouts } from '../src/lib/payouts';
import { ago, fixtures, type Fixtures } from './fixtures';
import { code, createHarness, type Harness } from './harness';

let h: Harness;
let f: Fixtures;
let down = false;
let stubborn = false;
let list: BankPayout[] = [];
const intervals: string[] = [];
const payouts: Payouts = {
  createAccount: async () => 'acct_1',
  onboardingUrl: async () => 'https://connect.stripe.com/setup',
  status: async () => ({ active: true, requirements: [] }),
  async balance() {
    if (down) throw new Error('nicht erreichbar');
    return [
      { amount: 4200, currency: 'CHF' },
      { amount: 0, currency: 'EUR' },
    ];
  },
  recent: async () => [...list],
  async setInterval(_id, interval) {
    if (stubborn) throw new Error('abgelehnt');
    intervals.push(interval);
  },
  readNotification: () => null,
};
beforeAll(async () => {
  h = await createHarness({ payouts: () => payouts });
  f = fixtures(h);
});
afterAll(() => h?.close());

const account = (creator_id: string) =>
  h.db.payout_accounts.create({
    data: {
      creator_id,
      stripe_account_id: `acct_${randomUUID()}`,
      account_type: 'express',
      country: 'CH',
      payout_currency: 'CHF',
      payouts_enabled: true,
      verified_at: new Date(),
    },
  });
/** Bezahltes Abo mit Überweisung an den Creator. */
async function payment(
  creator_id: string,
  user_id: string,
  subscription_id: string,
  { paid_at = new Date(), status = 'scheduled', release_at = new Date() } = {},
) {
  const { id } = await h.db.payments.create({
    data: {
      creator_id,
      user_id,
      subscription_id,
      status: 'succeeded',
      method: 'twint',
      currency: 'CHF',
      gross_minor: 800,
      processing_fee_minor: 53,
      platform_fee_minor: 40,
      platform_fee_bps: 500,
      creator_net_minor: 707,
      paid_at,
    },
  });
  await h.db.transfers.create({
    data: {
      creator_id,
      payment_id: id,
      kind: 'sale',
      currency: 'CHF',
      amount_minor: 707,
      status,
      release_at,
    },
  });
  return id;
}

it('trennt verfügbares, ausstehendes und angehaltenes Geld', async () => {
  const c = await f.creator();
  expect(await c.get('/balance')).toEqual({ available: [], pending: [], held: [], next_release_at: null });
  await account(c.id);
  const lea = await f.fan(c, 'Lea');
  const sub = await f.subscribe(c, lea.id, await c.tier('Backstage', 1));
  const soon = new Date(Date.now() + 3600_000);
  await payment(c.id, lea.id, sub, { release_at: new Date(Date.now() + 7200_000) });
  await payment(c.id, lea.id, sub, { release_at: soon });
  await payment(c.id, lea.id, sub, { status: 'held' });
  await payment(c.id, lea.id, sub, { status: 'sent' });
  expect(await c.get('/balance')).toEqual({
    available: [{ amount_minor: 4200, currency: 'CHF' }],
    pending: [{ amount_minor: 1414, currency: 'CHF' }],
    held: [{ amount_minor: 707, currency: 'CHF' }],
    next_release_at: soon.toISOString(),
  });
  // Fälliges, das noch wartet, nennt keinen vergangenen Tag.
  await h.db.transfers.updateMany({ where: { creator_id: c.id }, data: { release_at: new Date(0) } });
  expect((await c.get('/balance')).next_release_at).toBeNull();

  // Ist die ganze Auszahlung angehalten, steht nichts als ausstehend da.
  await h.db.creators.update({ where: { id: c.id }, data: { payouts_held_at: new Date() } });
  down = true;
  expect(await c.get('/balance')).toEqual({
    available: null,
    pending: [],
    held: [{ amount_minor: 2121, currency: 'CHF' }],
    next_release_at: null,
  });
  down = false;
});

it('zeigt Zahlungen mit Abzügen, nach Art und Tag in der Zeitzone des Kontos', async () => {
  const c = await f.creator();
  const lea = await f.fan(c, 'Lea');
  const sub = await f.subscribe(c, lea.id, await c.tier('Backstage', 1));
  // 23:30 UTC am 31. Januar ist in Zürich schon der 1. Februar.
  const id = await payment(c.id, lea.id, sub, { paid_at: new Date('2026-01-31T23:30:00Z') });
  await h.db.refunds.create({
    data: { creator_id: c.id, payment_id: id, amount_minor: 300, reason: 'requested', status: 'succeeded' },
  });
  const order = await h.db.orders.create({
    data: {
      creator_id: c.id,
      user_id: lea.id,
      currency: 'CHF',
      total_minor: 500,
      status: 'paid',
      order_items: { create: { kind: 'tip', amount_minor: 500 } },
    },
  });
  await h.db.payments.create({
    data: {
      creator_id: c.id,
      user_id: lea.id,
      order_id: order.id,
      status: 'processing',
      method: 'card',
      currency: 'CHF',
      gross_minor: 500,
    },
  });
  expect((await c.get('/payments')).items).toMatchObject([
    { kind: 'tip', label: '', creator_net_minor: null, refunded_minor: 0, transfer_status: null },
    {
      kind: 'subscription',
      label: 'Backstage',
      fan_name: 'Lea',
      gross_minor: 800,
      processing_fee_minor: 53,
      platform_fee_minor: 40,
      creator_net_minor: 707,
      refunded_minor: 300,
      transfer_status: 'scheduled',
    },
  ]);
  const found = async (query: string) => (await c.get(`/payments?${query}`)).items.length;
  expect(await found('kind=tip')).toBe(1);
  expect(await found('kind=subscription')).toBe(1);
  expect(await found('from=2026-02-01&to=2026-02-01')).toBe(1);
  expect(await found('to=2026-01-31')).toBe(0);
  expect((await (await f.creator()).get('/payments')).items).toEqual([]);
});

it('zeigt laufende und gebuchte Erstattungen samt dem Anteil des Creators', async () => {
  const c = await f.creator();
  const lea = await f.fan(c, 'Lea');
  const id = await payment(c.id, lea.id, await f.subscribe(c, lea.id, await c.tier('Backstage', 1)));
  const refund = await c.request(
    'POST',
    `/v1/payments/${id}/refund`,
    { reason: 'duplicate', amount_minor: 400 },
    { 'idempotency-key': randomUUID() },
  );
  expect(refund.statusCode).toBe(201);
  const [open] = (await c.get('/payments')).items;
  expect(open).toMatchObject({ refund_pending_minor: 400, refunded_minor: 0, creator_returned_minor: 0 });

  await applyRefund(h.db, refund.json().id, { stripeId: `re_${id}`, status: 'succeeded' });
  const [done] = (await c.get('/payments')).items;
  expect(done).toMatchObject({
    status: 'partially_refunded',
    refund_pending_minor: 0,
    refunded_minor: 400,
    creator_returned_minor: 354,
  });
});

it('zeigt eine abgelehnte Erstattung, bis ein neuer Versuch läuft', async () => {
  const c = await f.creator();
  const lea = await f.fan(c, 'Lea');
  const id = await payment(c.id, lea.id, await f.subscribe(c, lea.id, await c.tier('Backstage', 1)));
  const refund = () =>
    c.request(
      'POST',
      `/v1/payments/${id}/refund`,
      { reason: 'duplicate', amount_minor: 400 },
      { 'idempotency-key': randomUUID() },
    );
  const first = await refund();
  await h.db.refunds.update({ where: { id: first.json().id }, data: { status: 'failed' } });
  expect((await c.get('/payments')).items).toMatchObject([
    { status: 'succeeded', refund_failed_minor: 400, refund_pending_minor: 0, refunded_minor: 0 },
  ]);
  expect((await refund()).statusCode).toBe(201);
  expect((await c.get('/payments')).items).toMatchObject([
    { refund_failed_minor: 0, refund_pending_minor: 400 },
  ]);
});

it('holt Auszahlungen bei Stripe und stellt den Rhythmus um', async () => {
  const c = await f.creator();
  const schedule = () => c.request('PATCH', '/v1/payout-account', { payout_interval: 'daily' });
  expect(code(await schedule())).toEqual([409, 'payout_not_started']);
  await account(c.id);
  expect((await schedule()).json().payout_interval).toBe('daily');
  expect(intervals).toEqual(['daily']);

  const base = { currency: 'CHF', arrivalDate: new Date('2026-03-02'), failure: null };
  list = [
    { ...base, id: 'po_2', amount: 900, status: 'in_transit', createdAt: ago(0) },
    { ...base, id: 'po_1', amount: 700, status: 'paid', createdAt: ago(1) },
  ];
  expect((await c.get('/payouts')).items).toMatchObject([
    { amount: { amount_minor: 900 }, status: 'in_transit', arrival_date: '2026-03-02' },
    { amount: { amount_minor: 700 }, status: 'paid' },
  ]);
  list = [{ ...list[0]!, status: 'failed', failure: 'account_closed' }];
  await h.redis.del(`payout-list:${c.id}`);
  const { items } = await c.get('/payouts');
  expect(items).toHaveLength(2);
  expect(items[0]).toMatchObject({ status: 'failed', failure_reason: 'account_closed' });
});

it('gibt die Auszahlung frei, auch wenn Stripe den Rhythmus nicht annimmt', async () => {
  const c = await f.creator();
  await account(c.id);
  await h.db.payout_accounts.update({
    where: { creator_id: c.id },
    data: { payouts_enabled: false, verified_at: null },
  });
  stubborn = true;
  expect(await c.get('/payout-account')).toMatchObject({ status: 'active', payout_interval: 'daily' });
  stubborn = false;
});

it('rechnet jeden abgelaufenen Monat einmal ab, je Währung und nur für den Creator selbst', async () => {
  const c = await f.creator();
  const lea = await f.fan(c, 'Lea');
  const id = await payment(c.id, lea.id, await f.subscribe(c, lea.id, await c.tier('Backstage', 1)));
  const book = (
    kind: string,
    at: string,
    entries: Record<string, number>,
    currency = 'CHF',
    of: Record<string, string> = {},
  ) =>
    h.db.ledger_transactions.create({
      data: {
        kind,
        payment_id: id,
        source_key: randomUUID(),
        ledger_entries: {
          create: Object.entries(entries).map(([account, amount_minor]) => ({
            creator_id: of[account] ?? c.id,
            account,
            currency,
            amount_minor,
            created_at: new Date(at),
          })),
        },
      },
    });
  const sale = { gross: 800, processing_fee: -53, platform_fee: -40, creator_balance: -707 };
  // 23:30 UTC am 31. Januar ist in der Schweiz schon Februar.
  await book('payment', '2026-01-31T23:30:00Z', sale);
  await book('payment', '2026-02-10T12:00:00Z', sale);
  await book('payment', '2026-02-10T12:00:00Z', sale, 'EUR');
  await book('refund', '2026-02-12T12:00:00Z', {
    gross: -400,
    platform_fee: 20,
    creator_balance: 353,
    platform_cost: 27,
  });
  await book('transfer', '2026-02-20T12:00:00Z', { creator_balance: 707, creator_transferred: -707 });
  // Der Anteil steht beim Werbenden, die Gebühr beim Geworbenen. Dessen Abrechnung ändert das nicht.
  const referred = await f.creator();
  await book('referral_share', '2026-02-21T12:00:00Z', { referral_share: -8, platform_fee: 8 }, 'CHF', {
    platform_fee: referred.id,
  });
  await book('transfer', '2026-02-22T12:00:00Z', { referral_share: 8, creator_transferred: -8 });
  await book('payment', '2026-03-01T12:00:00Z', sale);

  // Kurz nach Mitternacht könnte noch eine Buchung unterwegs sein.
  await createStatements(h.db, new Date('2026-02-28T23:30:00Z'));
  expect((await c.get('/statements')).items).toEqual([]);
  await createStatements(h.db, new Date('2026-03-01T03:00:00Z'));
  await createStatements(h.db, new Date('2026-03-02T03:00:00Z'));
  const { items } = await c.get('/statements');
  expect(items.map((s: { period_start: string; currency: string }) => [s.period_start, s.currency])).toEqual(
    expect.arrayContaining([
      ['2026-02-01', 'CHF'],
      ['2026-02-01', 'EUR'],
    ]),
  );
  expect(items).toHaveLength(2);
  const chf = items.find((s: { currency: string }) => s.currency === 'CHF');
  expect(chf.totals).toEqual({
    sales: [{ kind: 'subscription', count: 2, gross_minor: 1600 }],
    gross_minor: 1600,
    processing_fee_minor: 106,
    platform_fee_minor: 80,
    tax_minor: 0,
    net_minor: 1414,
    returned_gross_minor: 400,
    returned_net_minor: 353,
    shared_minor: 0,
    received_minor: 0,
    referral_minor: 8,
    transferred_minor: 715,
  } satisfies StatementTotals);

  const pdf = await c.request('GET', `/v1/statements/${chf.id}/pdf`);
  expect(pdf.headers['content-type']).toBe('application/pdf');
  expect(pdf.headers['content-disposition']).toContain('ovateo-abrechnung-2026-02-CHF.pdf');
  expect(pdf.rawPayload.subarray(0, 5).toString()).toBe('%PDF-');
  if (process.env.STATEMENT_FILE) {
    const { writeFile } = await import('node:fs/promises');
    await writeFile(process.env.STATEMENT_FILE, pdf.rawPayload);
  }
  expect((await referred.get('/statements')).items).toEqual([]);
  const other = await f.creator();
  expect((await other.request('GET', `/v1/statements/${chf.id}/pdf`)).statusCode).toBe(404);
  await createStatements(h.db, new Date('2026-04-02T03:00:00Z'));
  expect((await c.get('/statements')).items[0].period_start).toBe('2026-03-01');
});
