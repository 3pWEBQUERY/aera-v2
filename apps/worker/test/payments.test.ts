import { randomUUID } from 'node:crypto';
import { hashToken } from '@aera/core/tokens';
import { createDb, type Db } from '@aera/db';
import { createOrder } from '@aera/db/purchases';
import { createTestDatabase } from '@aera/db/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Mail } from '../src/mailer';
import type { Charge, MembershipState, Payments, SavedMethod } from '../src/payments';
import { sendReceiptEmail } from '../src/receipt-email';
import { bookOpenPayments, sendTransfers } from '../src/settlement';
import { processStripeEvent, stuckEvents } from '../src/stripe-event';

const DAY = 24 * 3600_000;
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

/** Nachbildung von Stripe: Was hier steht, liest der Worker. */
const stripe = {
  checkouts: new Map<string, Awaited<ReturnType<Payments['checkout']>>>(),
  memberships: new Map<string, MembershipState>(),
  invoices: new Map<string, Awaited<ReturnType<Payments['invoice']>>>(),
  charges: new Map<string, Charge>(),
  moved: [] as [string, string][],
  transfers: [] as Parameters<Payments['transfer']>[0][],
};
const payments: Payments = {
  checkout: async (id) => stripe.checkouts.get(id)!,
  membership: async (id) => stripe.memberships.get(id)!,
  invoice: async (id) => stripe.invoices.get(id)!,
  charge: async (id) => stripe.charges.get(id)!,
  useMethod: async (...move) => void stripe.moved.push(move),
  transfer: async (input) => `tr_${stripe.transfers.push(input)}`,
};
let receipts: string[] = [];
const deps = {
  db: undefined as unknown as Db,
  payments: payments as Payments | null,
  sendReceipt: async ({ id }: { id: string }) => receipts.push(id),
};
beforeEach(() => {
  deps.db = db;
  receipts = [];
  stripe.moved = [];
  stripe.transfers = [];
});

let count = 0;
const next = (prefix: string) => `${prefix}_${++count}`;
async function event(type: string, id: string) {
  const row = await db.webhook_events.create({
    data: { provider: 'stripe', event_id: next('evt'), type, payload: { data: { object: { id } } } },
  });
  await processStripeEvent(deps, { id: row.id });
  return row.id;
}
const charge = (data: Partial<Charge> = {}): Charge => ({
  id: next('ch'),
  method: 'card',
  currency: 'CHF',
  amount: 1000,
  riskLevel: 'normal',
  paidAt: new Date(),
  costs: { processingFee: 59, settlementCurrency: 'CHF', settlementRate: 1 },
  ...data,
});

async function shop() {
  const user = (data: object = {}) =>
    db.users.create({ data: { email: `${next('p')}@example.com`, ...data } });
  const owner = await user();
  const creator = await db.creators.create({
    data: {
      owner_user_id: owner.id,
      handle: `shop-${++count}`,
      name: 'Mira Vale',
      status: 'published',
      review_status: 'approved',
    },
  });
  await db.payout_accounts.create({
    data: {
      creator_id: creator.id,
      stripe_account_id: `acct_${creator.handle}`,
      account_type: 'express',
      country: 'CH',
      payout_currency: 'CHF',
      payouts_enabled: true,
    },
  });
  const post = await db.posts.create({
    data: {
      creator_id: creator.id,
      type: 'text',
      title: 'Hinter den Kulissen',
      slug: 'kulissen',
      status: 'published',
      published_at: new Date(),
    },
  });
  const tier = await db.tiers.create({
    data: { creator_id: creator.id, name: 'Backstage', rank: 1, status: 'published' },
  });
  const price = await db.prices.create({
    data: {
      creator_id: creator.id,
      tier_id: tier.id,
      currency: 'CHF',
      billing_interval: 'month',
      amount_minor: 1000,
    },
  });
  return { creator, post, tier, price, user };
}
type Shop = Awaited<ReturnType<typeof shop>>;

async function order(s: Shop, userId: string) {
  const row = await createOrder(db, {
    creatorId: s.creator.id,
    userId,
    currency: 'CHF',
    line: { kind: 'post', postId: s.post.id, amount: 1000 },
    checkoutTokenHash: hashToken(randomUUID()),
    withdrawalWaiverAt: new Date(),
  });
  const session = next('cs');
  const state = {
    reference: { order_id: row.id },
    status: 'complete' as const,
    charge: charge() as Charge | null,
    subscription: null,
  };
  stripe.checkouts.set(session, state);
  return { id: row.id, session, state };
}
const twint = (): SavedMethod => ({
  stripeId: next('pm'),
  type: 'twint',
  wallet: null,
  brand: null,
  last4: null,
  expMonth: null,
  expYear: null,
});
async function membership(s: Shop, userId: string, method: SavedMethod | null = null) {
  await db.stripe_customers.createMany({
    data: { user_id: userId, currency: 'CHF', stripe_customer_id: `cus_${userId}` },
    skipDuplicates: true,
  });
  const row = await db.subscriptions.create({
    data: {
      creator_id: s.creator.id,
      user_id: userId,
      tier_id: s.tier.id,
      price_id: s.price.id,
      currency: 'CHF',
      status: 'incomplete',
    },
  });
  const stripeId = next('sub');
  const state = {
    stripeId,
    status: 'active' as MembershipState['state']['status'],
    periodStart: new Date(),
    periodEnd: new Date(Date.now() + 30 * DAY),
    cancelAtPeriodEnd: false,
    canceledAt: null as Date | null,
    endedAt: null as Date | null,
  };
  stripe.memberships.set(stripeId, { id: row.id, state, method });
  const invoice = next('in');
  stripe.invoices.set(invoice, { subscription: stripeId, charge: charge() });
  return {
    id: row.id,
    stripeId,
    state,
    invoice,
    read: () => db.subscriptions.findUniqueOrThrow({ where: { id: row.id } }),
  };
}
const balance = async (creator_id: string) => {
  const rows = await db.ledger_entries.groupBy({
    by: ['account'],
    where: { creator_id },
    _sum: { amount_minor: true },
  });
  return Object.fromEntries(rows.map((r) => [r.account, Number(r._sum.amount_minor)]));
};

describe('Einzelkauf', () => {
  it('schaltet frei, bucht und bestätigt genau einmal', async () => {
    const s = await shop();
    const fan = await s.user();
    const o = await order(s, fan.id);
    await event('checkout.session.completed', o.session);
    await event('checkout.session.completed', o.session);
    expect((await db.orders.findUniqueOrThrow({ where: { id: o.id } })).status).toBe('paid');
    expect(await db.entitlements.count({ where: { user_id: fan.id, resource_id: s.post.id } })).toBe(1);
    expect(await db.payments.count({ where: { order_id: o.id } })).toBe(1);
    expect(receipts).toHaveLength(1);
    expect(await balance(s.creator.id)).toEqual({
      gross: 1000,
      processing_fee: -59,
      platform_fee: -50,
      creator_balance: -891,
    });
  });

  it('bucht, sobald Stripe abgerechnet hat', async () => {
    const s = await shop();
    const o = await order(s, (await s.user()).id);
    const paid = charge({ costs: null });
    o.state.charge = paid;
    await event('checkout.session.completed', o.session);
    expect(await balance(s.creator.id)).toEqual({});
    stripe.charges.set(paid.id, {
      ...paid,
      costs: { processingFee: 59, settlementCurrency: 'CHF', settlementRate: 1 },
    });
    await event('charge.updated', paid.id);
    expect((await balance(s.creator.id)).creator_balance).toBe(-891);
    await event('charge.updated', 'ch_fremd');
  });

  it('holt eine verpasste Abrechnung nach', async () => {
    const s = await shop();
    const o = await order(s, (await s.user()).id);
    const paid = charge({ costs: null });
    o.state.charge = paid;
    await event('checkout.session.completed', o.session);
    stripe.charges.set(paid.id, charge({ id: paid.id }));
    await db.payments.updateMany({
      where: { stripe_charge_id: paid.id },
      data: { created_at: new Date(Date.now() - 5 * 60_000) },
    });
    const errors: unknown[] = [];
    await bookOpenPayments(db, payments, (err) => errors.push(err));
    expect(errors).toEqual([]);
    expect((await balance(s.creator.id)).creator_balance).toBe(-891);
  });

  it('schliesst abgelaufene Zahlungen, ohne einen bezahlten Kauf anzutasten', async () => {
    const s = await shop();
    const fan = await s.user();
    const open = await order(s, fan.id);
    stripe.checkouts.set(open.session, { ...open.state, status: 'expired', charge: null });
    await event('checkout.session.expired', open.session);
    const read = async (id: string) => (await db.orders.findUniqueOrThrow({ where: { id } })).status;
    expect(await read(open.id)).toBe('expired');
    const paid = await order(s, fan.id);
    await event('checkout.session.completed', paid.session);
    await event('checkout.session.async_payment_failed', paid.session);
    expect(await read(paid.id)).toBe('paid');
  });
});

describe('Mitgliedschaft', () => {
  it('gibt Zugang, bucht jede Rechnung und verlängert', async () => {
    const s = await shop();
    const fan = await s.user();
    const m = await membership(s, fan.id);
    await event('customer.subscription.created', m.stripeId);
    await event('invoice.paid', m.invoice);
    await event('invoice.paid', m.invoice);
    expect(await m.read()).toMatchObject({ status: 'active', stripe_subscription_id: m.stripeId });
    expect(await db.payments.count({ where: { subscription_id: m.id } })).toBe(1);

    m.state.periodStart = m.state.periodEnd;
    m.state.periodEnd = new Date(m.state.periodEnd.getTime() + 30 * DAY);
    const second = next('in');
    stripe.invoices.set(second, { subscription: m.stripeId, charge: charge() });
    await event('invoice.paid', second);
    expect(receipts).toHaveLength(2);
    const [access] = await db.entitlements.findMany({ where: { user_id: fan.id, resource_type: 'tier' } });
    expect(access!.ends_at!.getTime()).toBe(m.state.periodEnd.getTime() + 7 * DAY);
  });

  it('beendet den Zugang mit der Mitgliedschaft', async () => {
    const s = await shop();
    const fan = await s.user();
    const m = await membership(s, fan.id);
    await event('customer.subscription.created', m.stripeId);
    Object.assign(m.state, { status: 'canceled', canceledAt: new Date(), endedAt: new Date() });
    await event('customer.subscription.deleted', m.stripeId);
    expect(await m.read()).toMatchObject({ status: 'canceled' });
    const live = { user_id: fan.id, resource_type: 'tier', revoked_at: null };
    expect(await db.entitlements.count({ where: live })).toBe(0);
  });

  it('führt alle Mitgliedschaften über die neueste Ermächtigung von TWINT', async () => {
    const [a, b] = [await shop(), await shop()];
    const fan = await a.user();
    const [old, fresh] = [twint(), twint()];
    const first = await membership(a, fan.id, old);
    await event('customer.subscription.created', first.stripeId);
    const second = await membership(b, fan.id, fresh);
    await event('customer.subscription.created', second.stripeId);
    expect(stripe.moved).toEqual([[first.stripeId, fresh.stripeId]]);
    const methods = await db.payment_methods.findMany({ where: { user_id: fan.id, revoked_at: null } });
    expect(methods).toMatchObject([{ stripe_payment_method_id: fresh.stripeId, is_default: true }]);
    expect((await first.read()).payment_method_id).toBe(methods[0]!.id);
    expect((await second.read()).payment_method_id).toBe(methods[0]!.id);
  });

  it('übergeht Mitgliedschaften, die nicht aus der Kasse stammen', async () => {
    const s = await shop();
    const m = await membership(s, (await s.user()).id);
    stripe.memberships.set(m.stripeId, { id: null, state: m.state, method: null });
    await event('customer.subscription.updated', m.stripeId);
    expect((await m.read()).status).toBe('incomplete');
  });
});

describe('Überweisung', () => {
  async function paid(costs?: Charge['costs']) {
    const s = await shop();
    const o = await order(s, (await s.user()).id);
    if (costs) o.state.charge = charge({ costs });
    await event('checkout.session.completed', o.session);
    const transfer = { creator_id: s.creator.id };
    await db.transfers.updateMany({ where: transfer, data: { release_at: new Date(Date.now() - 1000) } });
    return { ...s, transfer: () => db.transfers.findFirstOrThrow({ where: transfer }) };
  }
  const send = async () => {
    const errors: unknown[] = [];
    await sendTransfers(db, payments, (err) => errors.push(err));
    return errors;
  };

  it('schickt den Anteil einmal in der Währung der Abrechnung', async () => {
    const s = await paid({ processingFee: 60, settlementCurrency: 'EUR', settlementRate: 1.05 });
    expect(await send()).toEqual([]);
    await send();
    expect(stripe.transfers).toMatchObject([
      { amount: Math.floor(890 * 1.05), currency: 'EUR', account: `acct_${s.creator.handle}` },
    ]);
    expect(await s.transfer()).toMatchObject({ status: 'sent' });
    expect(await balance(s.creator.id)).toMatchObject({ creator_balance: 0, creator_transferred: -890 });
  });

  it('wartet auf die Prüfung, die Auszahlung und eine aufgehobene Sperre', async () => {
    const s = await paid();
    const change = async (data: object) => {
      await db.creators.update({ where: { id: s.creator.id }, data });
      await send();
    };
    await change({ review_status: 'pending' });
    await change({ review_status: 'approved', payouts_held_at: new Date() });
    await change({ payouts_held_at: null, status: 'suspended' });
    await db.payout_accounts.update({
      where: { creator_id: s.creator.id },
      data: { payouts_enabled: false },
    });
    await change({ status: 'published' });
    expect(stripe.transfers).toEqual([]);
    await db.payout_accounts.update({ where: { creator_id: s.creator.id }, data: { payouts_enabled: true } });
    await send();
    expect(stripe.transfers).toHaveLength(1);
  });

  it('versucht eine gescheiterte Überweisung später nochmals', async () => {
    const s = await paid();
    const { transfer } = payments;
    payments.transfer = () => Promise.reject(new Error('Konto fehlt'));
    expect(await send()).toHaveLength(1);
    payments.transfer = transfer;
    const waiting = await s.transfer();
    expect(waiting.status).toBe('scheduled');
    expect(waiting.release_at!.getTime()).toBeGreaterThan(Date.now());
  });
});

describe('Bestätigung per E-Mail', () => {
  const sent: Mail[] = [];
  const mail = async () => {
    const email = {
      db,
      sendMail: async (m: Mail) => `m_${sent.push(m)}_${++count}`,
      webOrigin: 'https://aera.example',
    };
    expect(await sendReceiptEmail(email, { id: receipts.at(-1) })).toBe('sent');
    return sent.at(-1)!;
  };

  it('bringt Gäste mit einem Link zum Gekauften', async () => {
    const s = await shop();
    const guest = await s.user({ is_guest: true });
    await event('checkout.session.completed', (await order(s, guest.id)).session);
    const { subject, text } = await mail();
    expect(subject).toBe('Freigeschaltet: Hinter den Kulissen');
    expect(text).toMatch(/CHF.10\.00/);
    const url = new URL(text.match(/https\S+/)![0]);
    expect(url.pathname + url.search).toBe(
      `/anmelden/link?weiter=${encodeURIComponent(`/c/${s.creator.handle}/beitrag/kulissen`)}`,
    );
    const link = await db.login_tokens.findUniqueOrThrow({
      where: { token_hash: hashToken(url.hash.slice(1)) },
    });
    expect(link).toMatchObject({ purpose: 'guest_access', email: guest.email });
  });

  it('schickt anderen keinen Anmeldelink und nennt die Verlängerung', async () => {
    const s = await shop();
    const fan = await s.user({ email_verified_at: new Date() });
    const m = await membership(s, fan.id);
    await event('invoice.paid', m.invoice);
    const first = await mail();
    expect(first.subject).toBe('Willkommen bei Mira Vale');
    expect(first.text).toContain(
      `https://aera.example/anmelden?weiter=${encodeURIComponent(`/c/${s.creator.handle}`)}\n`,
    );
    const later = next('in');
    stripe.invoices.set(later, {
      subscription: m.stripeId,
      charge: charge({ paidAt: new Date(Date.now() + 30 * DAY) }),
    });
    await event('invoice.paid', later);
    expect((await mail()).subject).toBe('Deine Mitgliedschaft bei Mira Vale läuft weiter');
  });
});

it('findet Ereignisse wieder, die liegen geblieben sind', async () => {
  const s = await shop();
  const o = await order(s, (await s.user()).id);
  deps.payments = null;
  await expect(event('checkout.session.completed', o.session)).rejects.toThrow('STRIPE_SECRET_KEY');
  deps.payments = payments;
  await db.webhook_events.updateMany({
    where: { status: 'failed' },
    data: { received_at: new Date(Date.now() - 3600_000) },
  });
  const stuck = await stuckEvents(db);
  expect(stuck).toHaveLength(1);
  await processStripeEvent(deps, stuck[0]);
  expect((await db.orders.findUniqueOrThrow({ where: { id: o.id } })).status).toBe('paid');
});
