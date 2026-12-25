import { randomBytes, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDb, type Db } from '../src/index';
import {
  bookPayment,
  completeOrder,
  createOrder,
  GRACE_MS,
  recordPayment,
  receiptItemName,
  syncSubscription,
  type OrderLine,
  type SubscriptionState,
} from '../src/purchases';
import { switched } from '../src/plans';
import { recordReferral } from '../src/referrals';
import { applyRefund, requestRefund } from '../src/refunds';
import { createTestDatabase } from '../src/testing';

let database: Awaited<ReturnType<typeof createTestDatabase>>;
let db: Db;
beforeAll(async () => {
  database = await createTestDatabase();
  db = createDb(database.url);
}, 60_000);
afterAll(async () => {
  await db?.$disconnect();
  await database?.drop();
});

const DAY = 24 * 3600 * 1000;
const user = () => db.users.create({ data: { email: `${randomUUID()}@example.com` } });
async function creator() {
  const owner = await user();
  return db.creators.create({
    data: {
      owner_user_id: owner.id,
      handle: `c-${randomBytes(5).toString('hex')}`,
      name: 'Mira',
      status: 'published',
    },
  });
}
async function lockedPost(creator_id: string) {
  const post = await db.posts.create({
    data: {
      creator_id,
      type: 'text',
      title: 'Lied',
      slug: randomUUID(),
      status: 'published',
      published_at: new Date(),
    },
  });
  await db.post_access_rules.create({ data: { creator_id, post_id: post.id, kind: 'purchase' } });
  return post;
}
const canRead = async (userId: string, postId: string) => {
  const [row] = await db.$queryRaw<{ ok: boolean }[]>`
    select can_access(${userId}::uuid, 'post', ${postId}::uuid) as ok`;
  return row!.ok;
};
const order = (creatorId: string, userId: string, line: OrderLine) =>
  createOrder(db, {
    creatorId,
    userId,
    currency: 'CHF',
    line,
    checkoutTokenHash: new Uint8Array(randomBytes(32)),
    withdrawalWaiverAt: new Date(),
  });

describe('Bestellung', () => {
  it('schaltet einen Beitrag nach der Zahlung genau einmal frei', async () => {
    const [seller, fan, other] = await Promise.all([creator(), user(), user()]);
    const post = await lockedPost(seller.id);
    const { id } = await order(seller.id, fan.id, { kind: 'post', postId: post.id, amount: 500 });
    expect(await canRead(fan.id, post.id)).toBe(false);

    const paidAt = new Date();
    const results = await Promise.all([
      db.$transaction((tx) => completeOrder(tx, id, paidAt)),
      db.$transaction((tx) => completeOrder(tx, id, paidAt)),
    ]);
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(await canRead(fan.id, post.id)).toBe(true);
    expect(await canRead(other.id, post.id)).toBe(false);
    expect(await db.follows.findFirst({ where: { user_id: fan.id } })).toMatchObject({
      source: 'checkout',
      email_opt_in_at: null,
    });
  });

  it('nimmt auch eine Zahlung nach einem Fehlversuch an', async () => {
    const [seller, fan] = await Promise.all([creator(), user()]);
    const { id } = await order(seller.id, fan.id, { kind: 'tip', amount: 300, message: 'Danke!' });
    await db.orders.update({ where: { id }, data: { status: 'failed' } });
    expect(await completeOrder(db, id, new Date())).toMatchObject({ status: 'paid' });
    // Trinkgeld schaltet nichts frei.
    expect(await db.entitlements.count({ where: { user_id: fan.id } })).toBe(0);
  });
});

describe('Buchung', () => {
  async function pay(creatorId: string, line: OrderLine, paidAt = new Date()) {
    const fan = await user();
    const { id } = await order(creatorId, fan.id, line);
    return recordPayment(db, {
      creatorId,
      userId: fan.id,
      for: { orderId: id },
      method: 'card',
      currency: 'CHF',
      gross: line.amount,
      tax: 0,
      chargeId: `ch_${randomUUID()}`,
      paidAt,
    });
  }
  const book = (id: string, processingFee: number) =>
    db.$transaction((tx) =>
      bookPayment(tx, id, { processingFee, settlementCurrency: 'CHF', settlementRate: 1 }),
    );

  it('gibt dem Werbenden seinen Anteil und holt ihn bei einer Erstattung zurück', async () => {
    const [seller, sponsor] = [await creator(), await creator()];
    const link = await db.referral_links.create({
      data: { creator_id: sponsor.id, code: randomBytes(4).toString('hex') },
    });
    await recordReferral(db, link.code, seller.id, 2000);
    const post = await lockedPost(seller.id);
    const payment = await pay(seller.id, { kind: 'post', postId: post.id, amount: 1000 });
    await book(payment.id, 59);
    const share = async () => {
      const { _sum } = await db.ledger_entries.aggregate({
        where: { creator_id: sponsor.id, account: 'referral_share' },
        _sum: { amount_minor: true },
      });
      return 0 - Number(_sum.amount_minor);
    };
    // 20 % der Gebühr von 50 Rappen; der Creator selbst erhält gleich viel wie ohne Werbung.
    expect(await share()).toBe(10);
    expect(await db.payments.findUnique({ where: { id: payment.id } })).toMatchObject({
      creator_net_minor: 891n,
    });
    const refund = await db.$transaction((tx) =>
      requestRefund(tx, { paymentId: payment.id, reason: 'requested' }),
    );
    await db.$transaction((tx) =>
      applyRefund(tx, refund.id, { stripeId: 're_werbung', status: 'succeeded' }),
    );
    expect(await share()).toBe(0);
  });

  it('verteilt die Zahlung und ergibt im Kontobuch null', async () => {
    const seller = await creator();
    const post = await lockedPost(seller.id);
    const payment = await pay(seller.id, { kind: 'post', postId: post.id, amount: 1000 });
    expect(payment.receipt_number).toMatch(/^\d{4}-\d{6}$/);
    expect(await Promise.all([book(payment.id, 59), book(payment.id, 59)])).toEqual(
      expect.arrayContaining([true, false]),
    );
    expect(await db.payments.findUnique({ where: { id: payment.id } })).toMatchObject({
      platform_fee_bps: 500,
      platform_fee_minor: 50n,
      creator_net_minor: 891n,
    });
    const entries = await db.ledger_entries.findMany({ where: { creator_id: seller.id } });
    expect(Object.fromEntries(entries.map((e) => [e.account, Number(e.amount_minor)]))).toEqual({
      gross: 1000,
      processing_fee: -59,
      platform_fee: -50,
      creator_balance: -891,
    });
    const [transfer, ...more] = await db.transfers.findMany({ where: { payment_id: payment.id } });
    expect(more).toEqual([]);
    expect(transfer).toMatchObject({ status: 'scheduled', amount_minor: 891n });
    // Neue Creator erhalten das Geld eine Woche später (AN-9).
    expect(transfer!.release_at!.getTime() - payment.paid_at!.getTime()).toBe(7 * DAY);
  });

  it('nimmt auf Trinkgeld keine Gebühr und zahlt nach 90 Tagen ohne Verzögerung', async () => {
    const seller = await creator();
    await pay(seller.id, { kind: 'tip', amount: 300 }, new Date(Date.now() - 91 * DAY));
    const payment = await pay(seller.id, { kind: 'tip', amount: 500 });
    await book(payment.id, 45);
    expect(await db.transfers.findFirst({ where: { payment_id: payment.id } })).toMatchObject({
      amount_minor: 455n,
      release_at: payment.paid_at,
    });
  });

  it('rechnet mit dem Tarif Pro und einer eigenen Regel für den Creator', async () => {
    const seller = await creator();
    await db.creator_plans.create({
      data: {
        creator_id: seller.id,
        plan_code: 'pro',
        status: 'active',
        stripe_subscription_id: `sub_${randomUUID()}`,
      },
    });
    const post = await lockedPost(seller.id);
    const line = { kind: 'post' as const, postId: post.id, amount: 1000 };
    const first = await pay(seller.id, line);
    await book(first.id, 59);
    await db.fee_rules.create({
      data: { creator_id: seller.id, plan_code: 'pro', item_kind: 'post', fee_bps: 100 },
    });
    const second = await pay(seller.id, line);
    await book(second.id, 59);
    const rows = await db.payments.findMany({
      where: { creator_id: seller.id },
      orderBy: { created_at: 'asc' },
    });
    expect(rows.map((r) => r.platform_fee_minor)).toEqual([20n, 10n]);
  });

  it('behält die Gebühr auch nach zwei Wechseln und rechnet ab der Wechselzeit zum neuen Tarif', async () => {
    const seller = await creator();
    const post = await lockedPost(seller.id);
    const line = { kind: 'post' as const, postId: post.id, amount: 1000 };
    const pro = await db.creator_plans.create({
      data: {
        creator_id: seller.id,
        plan_code: 'pro',
        status: 'active',
        stripe_subscription_id: `sub_${randomUUID()}`,
      },
    });
    const where = { id: pro.id };
    const first = new Date(Date.now() + 1000);
    const second = new Date(first.getTime() + 1000);
    const before = await pay(seller.id, line, new Date(first.getTime() - 1));
    const premium = await db.creator_plans.update({ where, data: switched(pro, 'premium', first) });
    const middle = await pay(seller.id, line, first);
    await db.creator_plans.update({ where, data: switched(premium, 'business', second) });
    const after = await pay(seller.id, line, second);
    for (const [payment, fee] of [
      [before, 20n],
      [middle, 10n],
      [after, 0n],
    ] as const) {
      await book(payment.id, 59);
      expect(await db.payments.findUniqueOrThrow({ where: { id: payment.id } })).toMatchObject({
        platform_fee_minor: fee,
      });
    }
  });

  it('nimmt den Tarif zur Zeit der Zahlung, nicht der Abrechnung', async () => {
    const seller = await creator();
    const post = await lockedPost(seller.id);
    const at = (days: number) => new Date(Date.now() - days * DAY);
    await db.creator_plans.create({
      data: {
        creator_id: seller.id,
        plan_code: 'pro',
        status: 'canceled',
        stripe_subscription_id: `sub_${randomUUID()}`,
        started_at: at(20),
        ended_at: at(10),
      },
    });
    const fees: number[] = [];
    for (const days of [15, 5]) {
      const line = { kind: 'post' as const, postId: post.id, amount: 1000 };
      const payment = await pay(seller.id, line, at(days));
      await db.fee_rules.updateMany({ data: { valid_from: at(100) } });
      await book(payment.id, 59);
      const { platform_fee_minor } = await db.payments.findUniqueOrThrow({ where: { id: payment.id } });
      fees.push(Number(platform_fee_minor));
    }
    expect(fees).toEqual([20, 50]);
  });
});

describe('Mitgliedschaft', () => {
  const START = new Date(Date.now() - DAY);
  const END = new Date(Date.now() + 29 * DAY);

  async function join() {
    const [seller, fan] = await Promise.all([creator(), user()]);
    const tier = await db.tiers.create({
      data: { creator_id: seller.id, name: 'Backstage', rank: 1, status: 'published' },
    });
    const price = await db.prices.create({
      data: {
        creator_id: seller.id,
        tier_id: tier.id,
        currency: 'CHF',
        billing_interval: 'year',
        amount_minor: 12_000,
      },
    });
    const { id } = await db.subscriptions.create({
      data: {
        creator_id: seller.id,
        user_id: fan.id,
        tier_id: tier.id,
        price_id: price.id,
        currency: 'CHF',
        status: 'incomplete',
      },
    });
    const state: SubscriptionState = {
      stripeId: `sub_${randomUUID()}`,
      status: 'active',
      periodStart: START,
      periodEnd: END,
      cancelAtPeriodEnd: false,
      canceledAt: null,
      endedAt: null,
    };
    const sync = (change: Partial<SubscriptionState> = {}) =>
      db.$transaction((tx) => syncSubscription(tx, id, Object.assign(state, change)));
    const access = () => db.entitlements.findMany({ where: { source_id: id, revoked_at: null } });
    const events = async () =>
      (await db.subscription_events.findMany({ where: { subscription_id: id }, orderBy: { id: 'asc' } })).map(
        (e) => [e.type, Number(e.mrr_delta_minor)],
      );
    return { fan, tier, sync, access, events };
  }

  it('öffnet den Zugang bis zum Ende der Zeit plus Karenz und zählt den Umsatz im Monat', async () => {
    const m = await join();
    await m.sync();
    await m.sync();
    const rows = await m.access();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ resource_id: m.tier.id, user_id: m.fan.id });
    expect(rows[0]!.ends_at).toEqual(new Date(END.getTime() + GRACE_MS));
    expect(await m.events()).toEqual([['started', 1000]]);
  });

  it('lässt den Zugang nach einer gescheiterten Abbuchung sieben Tage stehen', async () => {
    const m = await join();
    await m.sync();
    const next = new Date(END.getTime() + 30 * DAY);
    await m.sync({ status: 'past_due', periodStart: END, periodEnd: next });
    expect((await m.access())[0]!.ends_at).toEqual(new Date(END.getTime() + GRACE_MS));
    await m.sync({ status: 'active' });
    expect((await m.access())[0]!.ends_at).toEqual(new Date(next.getTime() + GRACE_MS));
    expect((await m.events()).map(([type]) => type)).toEqual([
      'started',
      'payment_failed',
      'payment_recovered',
    ]);
  });

  it('endet bei einer Kündigung mit der bezahlten Zeit', async () => {
    const m = await join();
    await m.sync();
    await m.sync({ cancelAtPeriodEnd: true });
    expect((await m.access())[0]!.ends_at).toEqual(END);
    await m.sync({ status: 'canceled', canceledAt: new Date(), endedAt: new Date() });
    expect(await m.access()).toEqual([]);
    expect(await m.events()).toEqual([
      ['started', 1000],
      ['cancel_scheduled', 0],
      ['canceled', -1000],
    ]);
  });
});

it('übersetzt nur die Zusätze zum gespeicherten Namen auf dem Beleg', () => {
  const gift = { gifts: { months: 3 }, passes: null };
  expect(receiptItemName('it', 'Geschenk: Alte Stufe, 3 Monate', gift)).toBe('Regalo: Alte Stufe, 3 mesi');
  expect(receiptItemName('nl', 'Cadeau\u00a0: L’art, 3 mois', gift)).toBe('Cadeau: L’art, 3 maanden');
  expect(receiptItemName('fr', 'Regalo: Foto', { gifts: { months: null }, passes: null })).toBe(
    'Cadeau\u00a0: Foto',
  );
  expect(receiptItemName('es', 'Geschenk: Titel', undefined)).toBe('Geschenk: Titel');
  expect(receiptItemName('es', 'Ursprünglicher Titel', gift)).toBe('Ursprünglicher Titel');
  expect(receiptItemName('pt', 'Zeitpass für 24 Stunden', { gifts: null, passes: { hours: 24 } })).toBe(
    'Passe de 24 horas',
  );
});
