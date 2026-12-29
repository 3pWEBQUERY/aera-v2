import { directContext, newIdentity, seal } from '@aera/core/group-seal';
import { randomUUID } from 'node:crypto';
import type { CallEmailJob, PlanEmailJob, SessionEmailJob } from '@aera/core/queues';
import { hashToken } from '@aera/core/tokens';
import type { Vat } from '@aera/core/vat';
import { createDb, type Db } from '@aera/db';
import { callSlots, settleBookings, SlotTaken } from '@aera/db/bookings';
import { answerQuestion, refundQuestions } from '@aera/db/forum';
import { answerPaidMessages, refundUnanswered } from '@aera/db/inbox';
import { cancelSession, SessionFull, settleSessions } from '@aera/db/group-sessions';
import { dunningNotice, endUnpaid, queueDunning } from '@aera/db/dunning';
import { bookPayment, createOrder, type OrderLine } from '@aera/db/purchases';
import { queueGifts, redeemGift } from '@aera/db/gifts';
import { requestRefund } from '@aera/db/refunds';
import { createStatements, statementResult, type StatementTotals } from '@aera/db/statements';
import { queueTrials } from '@aera/db/trials';
import { planAt, videoPriority } from '@aera/db/plans';
import { createTestDatabase } from '@aera/db/testing';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { sendCallEmail } from '../src/call-email';
import { sendSessionEmail } from '../src/session-email';
import type { Mail } from '../src/mailer';
import { sendMessageRefundedEmail } from '../src/message-refunded-email';
import {
  RefundRefused,
  type Charge,
  type MembershipState,
  type Payments,
  type RefundState,
  type SavedMethod,
} from '../src/payments';
import { endUnpaidPlans, sendPlanEmail } from '../src/plan';
import { sendDunningEmail } from '../src/dunning-email';
import { sendQuestionRefundedEmail } from '../src/question-refunded-email';
import { deliverNotifications } from '../src/payment-notifications';
import { sendReceiptEmail } from '../src/receipt-email';
import { sendRequestEmail } from '../src/request-email';
import { sendGiftEmail } from '../src/gift-email';
import { sendTrialEmail } from '../src/trial-email';
import {
  bookOpenPayments,
  planReferralShares,
  reverseTransfers,
  sendRefunds,
  sendTransfers,
} from '../src/settlement';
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
  setups: new Map<string, Awaited<ReturnType<Payments['setup']>>>(),
  retried: [] as string[],
  moved: [] as [string, string][],
  transfers: [] as Parameters<Payments['transfer']>[0][],
  reversals: [] as Parameters<Payments['reverse']>[0][],
  refunds: new Map<string, RefundState>(),
  disputes: new Map<string, Awaited<ReturnType<Payments['dispute']>>>(),
  ended: [] as string[],
  postponed: [] as [string, Date][],
  canceled: [] as string[],
};
const payments: Payments = {
  checkout: async (id) => stripe.checkouts.get(id)!,
  membership: async (id) => stripe.memberships.get(id)!,
  invoice: async (id) => stripe.invoices.get(id)!,
  charge: async (id) => stripe.charges.get(id)!,
  setup: async (id) => stripe.setups.get(id)!,
  retryInvoice: async (id) => stripe.retried.push(id) > 0,
  useMethod: async (...move) => void stripe.moved.push(move),
  transfer: async (input) => `tr_${stripe.transfers.push(input)}_${++count}`,
  reverse: async (input) => void stripe.reversals.push(input),
  refund: async ({ refundId, charge, amount }) => {
    const state = { stripeId: `re_${refundId}`, id: refundId, charge, amount, status: 'succeeded' as const };
    stripe.refunds.set(state.stripeId, state);
    return state;
  },
  readRefund: async (id) => stripe.refunds.get(id)!,
  dispute: async (id) => stripe.disputes.get(id)!,
  moveRenewal: async (id, to) => void stripe.postponed.push([id, to]),
  endMembership: async (id) => void stripe.ended.push(id),
  endOverdue: async ({ subscription, invoice }) => {
    const bill = stripe.invoices.get(invoice);
    if (
      stripe.memberships.get(subscription)?.state.status === 'past_due' &&
      bill?.subscription === subscription &&
      !bill.charge
    )
      stripe.ended.push(subscription);
  },
  createCoupon: async ({ offerId }) => `coupon_${offerId}`,
  applyCoupon: async () => {},
  cancelMembership: async (id) => void stripe.canceled.push(id),
};
let receipts: string[] = [];
let notices: string[][] = [];
let mailed: string[] = [];
let told: string[] = [];
let alerts: string[] = [];
let requested: { id: string; event: string }[] = [];
let called: CallEmailJob[] = [];
let seated: SessionEmailJob[] = [];
let planMails: PlanEmailJob[] = [];
const deps = {
  db: undefined as unknown as Db,
  payments: payments as Payments | null,
  sendReceipt: async ({ id }: { id: string }) => receipts.push(id),
  sendPlanEmail: async (job: PlanEmailJob) => planMails.push(job),
  notifyMessage: async ({ users }: { users: string[] }) => notices.push(users),
  sendRequestEmail: async (job: { id: string; event: string }) => requested.push(job),
  sendCallEmail: async (job: CallEmailJob) => called.push(job),
  sendSessionEmail: async (job: SessionEmailJob) => seated.push(job),
  tellMessage: async ({ id }: { id: string }) => mailed.push(id),
  tellCommunity: async (rows: { id: string }[]) => told.push(...rows.map(({ id }) => id)),
  notifyAlert: async (_creator: string, id: string) => alerts.push(id),
  vatFor: (_country: string | null): Vat | null => null,
};
beforeEach(() => {
  deps.db = db;
  receipts = [];
  notices = [];
  mailed = [];
  told = [];
  alerts = [];
  requested = [];
  called = [];
  seated = [];
  planMails = [];
  stripe.moved = [];
  stripe.retried = [];
  stripe.transfers = [];
  stripe.reversals = [];
  stripe.ended = [];
  stripe.canceled = [];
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

const invoiceOf = (subscription: string, paid: Charge | null, attempts = 1) => ({
  subscription,
  charge: paid,
  attempts,
  nextAttemptAt: paid ? null : new Date(Date.now() + 3 * DAY),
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

async function order(s: Shop, userId: string, line?: OrderLine) {
  const row = await createOrder(db, {
    creatorId: s.creator.id,
    userId,
    currency: 'CHF',
    line: line ?? { kind: 'post', postId: s.post.id, amount: 1000 },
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
    trialing: false,
    periodStart: new Date(),
    periodEnd: new Date(Date.now() + 30 * DAY),
    cancelAtPeriodEnd: false,
    canceledAt: null as Date | null,
    endedAt: null as Date | null,
  };
  stripe.memberships.set(stripeId, { id: row.id, state, method });
  const invoice = next('in');
  stripe.invoices.set(invoice, invoiceOf(stripeId, charge()));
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

describe('MWST', () => {
  const inland = (country: string | null): Vat | null =>
    country === 'DE' ? null : { country: 'CH', rateBps: 810, number: 'CHE-123.456.789 MWST' };
  beforeEach(() => void (deps.vatFor = inland));
  afterEach(() => void (deps.vatFor = () => null));

  it('hält die enthaltene Steuer mit Satz und Nummer fest und bucht sie bei Erstattung anteilig zurück', async () => {
    const s = await shop();
    const o = await order(s, (await s.user()).id);
    await event('checkout.session.completed', o.session);
    const payment = await db.payments.findFirstOrThrow({
      where: { order_id: o.id },
      include: { tax_records: true },
    });
    // 5 % Plattformgebühr auf CHF 9.25.
    expect(payment).toMatchObject({ tax_minor: 75n, platform_fee_minor: 46n, creator_net_minor: 820n });
    expect(payment.tax_records).toMatchObject([
      {
        country: 'CH',
        rate_bps: 810,
        taxable_minor: 925n,
        tax_minor: 75n,
        currency: 'CHF',
        vat_number: 'CHE-123.456.789 MWST',
      },
    ]);
    expect(await balance(s.creator.id)).toMatchObject({ gross: 1000, tax: -75, creator_balance: -820 });

    await requestRefund(db, { paymentId: payment.id, reason: 'requested', amount: 400 });
    await sendRefunds(db, payments, (err) => {
      throw err;
    });
    expect(await balance(s.creator.id)).toMatchObject({ tax: -45 });
  });

  it('berechnet Fans im Ausland keine', async () => {
    const s = await shop();
    const o = await order(s, (await s.user({ country: 'DE' })).id);
    await event('checkout.session.completed', o.session);
    const payment = await db.payments.findFirstOrThrow({
      where: { order_id: o.id },
      include: { tax_records: true },
    });
    expect(payment).toMatchObject({ tax_minor: 0n, tax_records: [] });
  });
});

describe('Stream-Alerts', () => {
  it('bucht den Wunsch ohne Abzüge und hält Name und Gruss aus dem Stream', async () => {
    const s = await shop();
    const fan = await s.user({ display_name: 'Noa', locale: 'de' });
    const creator_id = s.creator.id;
    await db.creator_features.create({ data: { creator_id, feature: 'stream_tools', enabled: true } });
    await db.alert_widgets.create({
      data: { creator_id, name: 'OBS', design: {}, token_hash: hashToken(randomUUID()) },
    });
    await db.wishlist_settings.create({ data: { creator_id, enabled: true, stream: true } });
    const wish = await db.wishes.create({
      data: { creator_id, title: 'Stativ', currency: 'CHF', target_minor: 1000 },
    });
    const o = await order(s, fan.id, {
      kind: 'wish',
      amount: 1080,
      contribution: {
        wish_id: wish.id,
        title: wish.title,
        anonymous: true,
        message: 'Privater Gruss',
        amount_minor: 1000,
        fee_minor: 80,
        thanks: 'Dank aus Basel!',
      },
    });
    o.state.charge = charge({
      amount: 1080,
      costs: { processingFee: 98, settlementCurrency: 'CHF', settlementRate: 1 },
    });
    await event('checkout.session.completed', o.session);
    await event('checkout.session.completed', o.session);
    expect(await db.payments.findFirstOrThrow({ where: { order_id: o.id } })).toMatchObject({
      creator_net_minor: 1000n,
      wish_cost_minor: 18n,
      platform_fee_minor: 0n,
    });
    expect(await db.transfers.findFirstOrThrow({ where: { creator_id } })).toMatchObject({
      status: 'scheduled',
      amount_minor: 1000n,
    });
    expect(await db.alert_events.findMany({ where: { creator_id } })).toMatchObject([
      { event: 'purchase', display_name: '🎁', message: '🎁 Stativ', amount_minor: 1000n },
    ]);
    expect(receipts).toHaveLength(1);
    const sent: Mail[] = [];
    await sendReceiptEmail(
      { db, webOrigin: 'https://aera.example', sendMail: async (m: Mail) => String(sent.push(m)) },
      { id: receipts[0] },
    );
    expect(sent[0]!.text).toContain('Dank aus Basel!');
    expect(sent[0]!.text).toContain('Servicegebühr');
    expect(sent[0]!.text).toContain('Stativ');
  });
  it('meldet Trinkgeld, neue Mitglieder und Käufe je einmal, Verlängerungen nicht', async () => {
    const s = await shop();
    const fan = await s.user({ display_name: 'Noa' });
    const tip = await order(s, fan.id, { kind: 'tip', amount: 500, message: 'Weiter so!' });
    await event('checkout.session.completed', tip.session);
    expect(alerts).toEqual([]);

    const creator_id = s.creator.id;
    await db.creator_features.create({ data: { creator_id, feature: 'stream_tools', enabled: true } });
    await db.alert_widgets.create({
      data: { creator_id, name: 'OBS', design: {}, token_hash: hashToken(randomUUID()) },
    });
    const second = await order(s, fan.id, { kind: 'tip', amount: 500, message: 'Weiter so!' });
    second.state.charge = charge({ amount: 500 });
    await event('checkout.session.completed', second.session);
    await event('checkout.session.completed', second.session);
    await event('checkout.session.completed', (await order(s, (await s.user()).id)).session);
    const m = await membership(s, fan.id);
    await event('invoice.paid', m.invoice);
    const renewal = next('in');
    stripe.invoices.set(renewal, invoiceOf(m.stripeId, charge()));
    await event('invoice.paid', renewal);

    const rows = await db.alert_events.findMany({ where: { creator_id }, orderBy: { id: 'asc' } });
    expect(rows).toMatchObject([
      { event: 'tip', display_name: 'Noa', amount_minor: 500n, currency: 'CHF', message: 'Weiter so!' },
      { event: 'purchase', display_name: '', amount_minor: 1000n, message: null },
      { event: 'new_member', display_name: 'Noa', amount_minor: 1000n, message: null },
    ]);
    expect(alerts).toEqual(rows.map((row) => row.id));
  });
});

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
    stripe.invoices.set(second, invoiceOf(m.stripeId, charge()));
    await event('invoice.paid', second);
    expect(receipts).toHaveLength(2);
    const [access] = await db.entitlements.findMany({ where: { user_id: fan.id, resource_type: 'tier' } });
    expect(access!.ends_at!.getTime()).toBe(m.state.periodEnd.getTime() + 7 * DAY);
  });

  it('zählt eine Probezeit erst nach ihrem Ende zum Umsatz und schreibt vor der ersten Abbuchung', async () => {
    const s = await shop();
    const fan = await s.user();
    const m = await membership(s, fan.id);
    Object.assign(m.state, { trialing: true, periodEnd: new Date(Date.now() + 7 * DAY) });
    stripe.invoices.set(m.invoice, invoiceOf(m.stripeId, null));
    await event('customer.subscription.created', m.stripeId);
    await event('invoice.paid', m.invoice);
    expect((await m.read()).trial_ends_at).toEqual(m.state.periodEnd);
    expect(await db.entitlements.count({ where: { user_id: fan.id, resource_type: 'tier' } })).toBe(1);

    const queued = async (days: number) => {
      const jobs: number[] = [];
      await queueTrials(
        db,
        async (job) => (job.id === m.id ? jobs.push(job.notice) : 0),
        new Date(Date.now() + days * DAY),
      );
      return jobs;
    };
    expect(await queued(0)).toEqual([1]);
    expect(await queued(4)).toEqual([]);
    expect(await queued(5.5)).toEqual([2]);
    expect(await queued(6)).toEqual([]);
    const mails: Mail[] = [];
    const mail = {
      db,
      webOrigin: 'https://aera.test',
      sendMail: async (letter: Mail) => `trial_${mails.push(letter)}`,
    };
    expect(await sendTrialEmail(mail, { id: m.id, notice: 1 })).toBe('sent');
    expect(await sendTrialEmail(mail, { id: m.id, notice: 2 })).toBe('sent');
    expect(mails.map((letter) => letter.subject)).toEqual([
      expect.stringMatching(/^Willkommen bei/),
      expect.stringMatching(/^Deine Probezeit bei .* endet am/),
    ]);
    expect(mails[0]!.text).toContain('Kündigst du vorher, zahlst du nichts.');

    Object.assign(m.state, {
      trialing: false,
      periodStart: m.state.periodEnd,
      periodEnd: new Date(m.state.periodEnd.getTime() + 30 * DAY),
    });
    await event('customer.subscription.updated', m.stripeId);
    const events = await db.subscription_events.findMany({
      where: { subscription_id: m.id },
      orderBy: { id: 'asc' },
    });
    const value = Number(s.price.amount_minor);
    expect(events.map((e) => [e.type, Number(e.mrr_delta_minor)])).toEqual([
      ['started', 0],
      ['trial_converted', value],
    ]);
    expect(await sendTrialEmail(mail, { id: m.id, notice: 2 })).toBe('obsolete');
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

  it('stellt mit einer neuen Zahlungsart alle Mitgliedschaften um und versucht offene Abbuchungen nochmals', async () => {
    const [a, b] = [await shop(), await shop()];
    const fan = await a.user();
    const [first, second] = [await membership(a, fan.id), await membership(b, fan.id)];
    await event('customer.subscription.created', first.stripeId);
    second.state.status = 'past_due';
    await event('customer.subscription.created', second.stripeId);

    const card: SavedMethod = { ...twint(), type: 'card', brand: 'visa', last4: '4242' };
    const setup = async (userId: string | null, method: SavedMethod | null) => {
      const id = next('seti');
      stripe.setups.set(id, { userId, currency: 'CHF', method });
      await event('setup_intent.succeeded', id);
    };
    await setup(fan.id, card);
    expect(new Set(stripe.moved)).toEqual(
      new Set([
        [first.stripeId, card.stripeId],
        [second.stripeId, card.stripeId],
      ]),
    );
    expect(stripe.retried).toEqual([second.stripeId]);
    const saved = await db.payment_methods.findMany({ where: { user_id: fan.id } });
    expect(saved).toMatchObject([{ stripe_payment_method_id: card.stripeId, is_default: true }]);
    expect((await first.read()).payment_method_id).toBe(saved[0]!.id);

    // Fremde und gescheiterte Vorgänge ändern nichts.
    await setup(null, twint());
    await setup(fan.id, null);
    expect(await db.payment_methods.count({ where: { user_id: fan.id } })).toBe(1);
  });

  it('übergeht Mitgliedschaften, die nicht aus der Kasse stammen', async () => {
    const s = await shop();
    const m = await membership(s, (await s.user()).id);
    stripe.memberships.set(m.stripeId, { id: null, state: m.state, method: null });
    await event('customer.subscription.updated', m.stripeId);
    expect((await m.read()).status).toBe('incomplete');
  });
});

describe('Zahlungsrettung', () => {
  /** Verlängerung, deren Abbuchung scheitert. */
  async function missed(data: object = {}) {
    const s = await shop();
    const fan = await s.user(data);
    const m = await membership(s, fan.id);
    await event('customer.subscription.created', m.stripeId);
    await event('invoice.paid', m.invoice);
    Object.assign(m.state, { status: 'past_due', periodStart: new Date() });
    const invoice = next('in');
    stripe.invoices.set(invoice, invoiceOf(m.stripeId, null));
    await event('invoice.payment_failed', invoice);
    const read = () => db.dunning_cases.findFirstOrThrow({ where: { subscription_id: m.id } });
    return { ...m, s, fan, invoice, case: await read(), readCase: read };
  }
  /** Eingereihte E-Mails zu diesem Fall, von einem Zeitpunkt aus gesehen. */
  async function queued(id: string, days: number) {
    const jobs: number[] = [];
    await queueDunning(
      db,
      async (job) => (job.id === id ? jobs.push(job.notice) : 0),
      new Date(Date.now() + days * DAY),
    );
    return jobs;
  }

  it('hält jeden Versuch fest und zählt die gelungene Zahlung als gerettet', async () => {
    const m = await missed();
    expect(m.case).toMatchObject({ status: 'open', attempts: 1, stripe_invoice_id: m.invoice });
    expect(m.case.grace_ends_at.getTime()).toBe(m.state.periodStart.getTime() + 7 * DAY);
    stripe.invoices.set(m.invoice, invoiceOf(m.stripeId, null, 2));
    await event('invoice.payment_failed', m.invoice);
    expect(await m.readCase()).toMatchObject({ status: 'open', attempts: 2 });

    m.state.status = 'active';
    // Dieses Ereignis kommt oft vor der Zahlung an.
    await event('customer.subscription.updated', m.stripeId);
    stripe.invoices.set(m.invoice, invoiceOf(m.stripeId, charge(), 3));
    await event('invoice.paid', m.invoice);
    expect(await m.readCase()).toMatchObject({ status: 'recovered', closed_at: expect.any(Date) });
    const paid = await db.payments.findMany({ where: { subscription_id: m.id }, orderBy: { id: 'asc' } });
    expect(paid.map((p) => p.is_recovered)).toEqual([false, true]);
  });

  it('rettet nichts, wenn schon die erste Zahlung scheitert', async () => {
    const s = await shop();
    const m = await membership(s, (await s.user()).id);
    m.state.status = 'incomplete';
    stripe.invoices.set(m.invoice, invoiceOf(m.stripeId, null));
    await event('invoice.payment_failed', m.invoice);
    expect(await db.dunning_cases.count({ where: { subscription_id: m.id } })).toBe(0);
  });

  it('schreibt gleich, vor dem Ende der Karenz und wenn der Zugang ruht', async () => {
    const { case: c } = await missed();
    expect(await queued(c.id, 0)).toEqual([1]);
    expect(await queued(c.id, 1)).toEqual([]);
    expect(await queued(c.id, 5.5)).toEqual([2]);
    expect(await queued(c.id, 6)).toEqual([]);
    expect(await queued(c.id, 7.5)).toEqual([3]);
    expect(await queued(c.id, 20)).toEqual([]);
    // War der Worker lange weg, geht nur die neuste hinaus.
    expect(await queued((await missed()).case.id, 8)).toEqual([3]);
    expect(dunningNotice({ grace_ends_at: new Date(Date.now() + 5 * DAY) })).toBe(1);
  });

  it('beendet die Mitgliedschaft nach 21 Tagen', async () => {
    const m = await missed();
    const run = (days: number) =>
      endUnpaid(
        db,
        payments.endOverdue,
        (err) => {
          throw err;
        },
        new Date(Date.now() + days * DAY),
      );
    await run(20.9);
    expect(stripe.ended).not.toContain(m.stripeId);
    await run(21.1);
    expect(stripe.ended).toContain(m.stripeId);
    Object.assign(m.state, { status: 'canceled', canceledAt: new Date(), endedAt: new Date() });
    await event('customer.subscription.deleted', m.stripeId);
    expect(await m.readCase()).toMatchObject({ status: 'lost' });
  });

  it('prüft die aktuelle Rechnung nach Ablauf der Frist, auch wenn die Bestätigung noch unterwegs ist', async () => {
    const m = await missed();
    const due = new Date(Date.now() + 21.1 * DAY);
    m.state.status = 'active';
    stripe.invoices.set(m.invoice, invoiceOf(m.stripeId, charge(), 3));
    const checked: string[] = [];
    await endUnpaid(
      db,
      async (item) => {
        if (item.subscription === m.stripeId) checked.push(item.invoice);
        await payments.endOverdue(item);
      },
      (err) => {
        throw err;
      },
      due,
    );
    expect(checked).toEqual([m.invoice]);
    expect(stripe.ended).not.toContain(m.stripeId);
    await event('invoice.paid', m.invoice);
    expect(await m.readCase()).toMatchObject({ status: 'recovered' });
  });

  it('überspringt einen laufenden Zahlungsabgleich und prüft nach einem Ausfall erneut', async () => {
    const m = await missed();
    const due = new Date(Date.now() + 21.1 * DAY);
    const errors: string[] = [];
    const run = () =>
      endUnpaid(
        db,
        async ({ subscription }) => {
          if (subscription === m.stripeId) throw new Error('offline');
        },
        (_, id) => errors.push(id),
        due,
      );
    await db.$transaction(async (tx) => {
      await tx.$executeRaw`select pg_advisory_xact_lock(hashtextextended(${m.stripeId}, 0))`;
      await run();
    });
    expect(errors).toEqual([]);
    await run();
    expect(errors).toEqual([m.case.id]);
    expect(await m.readCase()).toMatchObject({ status: 'open' });
    await endUnpaid(
      db,
      payments.endOverdue,
      (err) => {
        throw err;
      },
      due,
    );
    expect(stripe.ended).toContain(m.stripeId);
  });

  it('führt mit der E-Mail zur Zahlungsart, Gäste mit einem Link zum Anmelden', async () => {
    const mails: Mail[] = [];
    const mail = {
      db,
      webOrigin: 'https://aera.test',
      sendMail: async (m: Mail) => `m_${mails.push(m)}`,
    };
    const guest = await missed();
    expect(await sendDunningEmail(mail, { id: guest.case.id })).toBe('sent');
    expect(mails[0]).toMatchObject({ to: guest.fan.email, subject: 'Deine Zahlung hat nicht geklappt' });
    expect(mails[0]!.text).toContain(
      'https://aera.test/anmelden/link?weiter=%2Fkonto%2Fzahlungsarten%3Fwaehrung%3DCHF#',
    );
    const known = await missed({ email_verified_at: new Date(), locale: 'en' });
    await db.dunning_cases.update({
      where: { id: known.case.id },
      data: { grace_ends_at: new Date(Date.now() - DAY) },
    });
    await sendDunningEmail(mail, { id: known.case.id });
    expect(mails[1]!.subject).toBe('Your access to Mira Vale is on hold');
    expect(mails[1]!.text).toContain('https://aera.test/anmelden?weiter=');

    await db.dunning_cases.update({ where: { id: known.case.id }, data: { status: 'recovered' } });
    expect(await sendDunningEmail(mail, { id: known.case.id })).toBe('obsolete');
    expect(mails).toHaveLength(2);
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

  it('berücksichtigt die Sperre einer weiteren Auszahlung im laufenden Stapel und zahlt nach Freigabe einmal', async () => {
    const first = await paid();
    const second = await paid();
    const firstId = (await first.transfer()).id;
    await db.transfers.update({ where: { id: firstId }, data: { release_at: new Date(Date.now() - DAY) } });
    const where = { id: second.creator.id };
    await sendTransfers(
      db,
      {
        ...payments,
        transfer: async (input) => {
          const result = await payments.transfer(input);
          if (input.transferId === firstId) {
            await db.creators.update({ where, data: { payouts_held_at: new Date() } });
          }
          return result;
        },
      },
      (err) => {
        throw err;
      },
    );
    expect(stripe.transfers.map((t) => t.transferId)).toEqual([firstId]);
    expect(await second.transfer()).toMatchObject({ status: 'scheduled' });
    await db.creators.update({ where, data: { payouts_held_at: null } });
    await send();
    await send();
    expect(stripe.transfers.map((t) => t.transferId)).toEqual([firstId, (await second.transfer()).id]);
  });

  it('lässt eine Auszahlung bei einer noch laufenden Kontoänderung vorgemerkt', async () => {
    const s = await paid();
    const where = { creator_id: s.creator.id };
    await db.$transaction(async (tx) => {
      await tx.payout_accounts.update({ where, data: { payouts_enabled: false } });
      expect(await send()).toEqual([]);
    });
    expect(stripe.transfers).toEqual([]);
    expect(await s.transfer()).toMatchObject({ status: 'scheduled' });
    await db.payout_accounts.update({ where, data: { payouts_enabled: true } });
    expect(await send()).toEqual([]);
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

describe('Werbeanteil', () => {
  /** `earn` bucht einen Anteil an der Gebühr aus dem Verkauf eines anderen Creators, wie `bookReferralShare`. */
  async function referral() {
    const [sponsor, seller] = [await shop(), await shop()];
    const creator_id = sponsor.creator.id;
    const fan = await seller.user();
    const earn = async (at: string, share: number, rate = 1) => {
      const o = await order(seller, fan.id);
      o.state.charge = charge({
        costs: { processingFee: 59, settlementCurrency: rate === 1 ? 'CHF' : 'EUR', settlementRate: rate },
      });
      await event('checkout.session.completed', o.session);
      const { id: payment_id } = await db.payments.findFirstOrThrow({ where: { order_id: o.id } });
      const entry = { currency: 'CHF', creator_id };
      await db.ledger_transactions.create({
        data: {
          kind: 'referral_share',
          payment_id,
          source_key: next('referral/test'),
          created_at: new Date(at),
          ledger_entries: {
            create: [
              { ...entry, creator_id: seller.creator.id, account: 'platform_fee', amount_minor: share },
              { ...entry, account: 'referral_share', amount_minor: -share },
            ],
          },
        },
      });
    };
    const month = async (now: string) => {
      const errors: unknown[] = [];
      stripe.transfers = [];
      await planReferralShares(db, new Date(now));
      await sendTransfers(db, payments, (err) => errors.push(err));
      return { errors, sent: stripe.transfers.filter((t) => t.account === `acct_${sponsor.creator.handle}`) };
    };
    const planned = () =>
      db.transfers.findMany({
        where: { creator_id, kind: 'referral_share' },
        orderBy: { created_at: 'asc' },
      });
    return { sponsor, creator_id, earn, month, planned };
  }

  it('geht je Monat einmal hinaus, zum Kurs der Zahlungen und um Erstattungen gekürzt', async () => {
    const r = await referral();
    await r.earn('2026-10-05T10:00:00Z', 200, 0.9);
    await r.earn('2026-10-20T10:00:00Z', 600, 1.1);
    // Schon November in Zürich, obwohl in UTC noch Oktober ist.
    await r.earn('2026-10-31T23:30:00Z', 100, 1.2);
    expect((await r.month('2026-10-31T22:00:00Z')).sent).toEqual([]);

    const [first, ...more] = (await r.month('2026-11-01T00:10:00Z')).sent;
    expect(more).toEqual([]);
    // CHF 8 zum gewichteten Kurs von 1.05, an keine Zahlung gebunden.
    expect(first).toMatchObject({ amount: 840, currency: 'EUR', charge: undefined });
    expect(await balance(r.creator_id)).toEqual({ referral_share: -100, creator_transferred: -800 });
    expect((await r.month('2026-11-15T10:00:00Z')).sent).toEqual([]);

    // Eine Erstattung kürzt den nächsten Anteil, auch wenn sie erst nach dem Monatsende kommt.
    await r.earn('2026-11-20T10:00:00Z', 200, 1.2);
    await r.earn('2026-12-01T10:00:00Z', -100, 1.2);
    expect((await r.month('2026-12-02T10:00:00Z')).sent).toMatchObject([{ amount: 240 }]);
    expect((await r.month('2027-01-02T10:00:00Z')).sent).toEqual([]);
    expect(await balance(r.creator_id)).toEqual({ referral_share: 0, creator_transferred: -1000 });
    expect(await r.planned()).toMatchObject([
      { status: 'sent', amount_minor: 800n, payment_id: null },
      { status: 'sent', amount_minor: 200n },
    ]);
  });

  it('sammelt sich an, bis die Auszahlung aktiv und die Seite geprüft ist', async () => {
    const r = await referral();
    await r.earn('2026-10-05T10:00:00Z', 200);
    await db.creators.update({ where: { id: r.creator_id }, data: { review_status: 'pending' } });
    await r.month('2026-11-02T10:00:00Z');
    expect(await r.planned()).toEqual([]);
    await r.earn('2026-11-05T10:00:00Z', 200);
    await db.creators.update({ where: { id: r.creator_id }, data: { review_status: 'approved' } });
    expect((await r.month('2026-12-02T10:00:00Z')).sent).toMatchObject([{ amount: 400 }]);
  });

  it('versucht es bei fehlendem Guthaben später mit demselben Betrag nochmals', async () => {
    const r = await referral();
    await r.earn('2026-10-05T10:00:00Z', 200);
    const { transfer } = payments;
    payments.transfer = () => Promise.reject(new Error('Guthaben fehlt'));
    expect((await r.month('2026-11-02T10:00:00Z')).errors).toHaveLength(1);
    payments.transfer = transfer;
    const [waiting] = await r.planned();
    expect(waiting).toMatchObject({ status: 'scheduled' });
    await db.transfers.update({ where: { id: waiting!.id }, data: { release_at: new Date(0) } });
    await r.earn('2026-11-05T10:00:00Z', 100);
    expect((await r.month('2026-12-02T10:00:00Z')).sent.map((t) => t.amount).sort()).toEqual([100, 200]);
  });
});

describe('Erstattung und Rückbuchung', () => {
  const run = async (task: typeof sendTransfers) => {
    const errors: unknown[] = [];
    await task(db, payments, (err) => errors.push(err));
    return errors;
  };
  async function sale(sent: boolean, given?: Shop, line?: OrderLine) {
    const s = given ?? (await shop());
    const fan = await s.user();
    const o = await order(s, fan.id, line);
    await event('checkout.session.completed', o.session);
    const where = { order_id: o.id };
    const payment = await db.payments.findFirstOrThrow({ where });
    await db.transfers.updateMany({
      where: { payment_id: payment.id },
      data: { release_at: new Date(Date.now() - 1000) },
    });
    if (sent) await run(sendTransfers);
    return {
      ...s,
      payment,
      refund: async (amount?: number) => {
        const row = await requestRefund(db, { paymentId: payment.id, reason: 'requested', amount });
        expect(await run(sendRefunds)).toEqual([]);
        await run(reverseTransfers);
        return row;
      },
      state: async () => ({
        payment: (await db.payments.findFirstOrThrow({ where })).status,
        order: (await db.orders.findUniqueOrThrow({ where: { id: o.id } })).status,
        access: await db.entitlements.count({ where: { source_id: o.id, revoked_at: null } }),
      }),
      transfers: () =>
        db.transfers.findMany({ where: { payment_id: payment.id }, orderBy: { created_at: 'asc' } }),
      dispute: async (status: 'needs_response' | 'won' | 'lost', withdrawn = status !== 'won', fee = 0) => {
        const id = `dp_${payment.id}`;
        stripe.disputes.set(id, {
          stripeId: id,
          charge: payment.stripe_charge_id,
          amount: 1000,
          reason: 'fraudulent',
          status,
          withdrawn,
          fee,
          evidenceDueAt: null,
        });
        await event('charge.dispute.updated', id);
      },
    };
  }

  it('entzieht bei voller Erstattung den Zugriff und holt nur den Anteil des Creators zurück', async () => {
    const s = await sale(true);
    await s.refund();
    expect(await s.state()).toEqual({ payment: 'refunded', order: 'refunded', access: 0 });
    expect(stripe.reversals).toMatchObject([{ amount: 891 }]);
    expect(await balance(s.creator.id)).toEqual({
      gross: 0,
      processing_fee: -59,
      platform_fee: 0,
      creator_balance: 0,
      creator_transferred: 0,
      platform_cost: 59,
    });
    expect(await s.transfers()).toMatchObject([{ status: 'reversed', reversed_minor: 891n }]);
    await run(reverseTransfers);
    expect(stripe.reversals).toHaveLength(1);
    await expect(s.refund()).rejects.toThrow('not_refundable');
  });

  it('kürzt bei einer Teilerstattung den Anteil und lässt den Zugriff', async () => {
    const s = await sale(false);
    await s.refund(333);
    expect(await s.state()).toEqual({
      payment: 'partially_refunded',
      order: 'partially_refunded',
      access: 1,
    });
    expect(await s.transfers()).toMatchObject([{ status: 'scheduled', amount_minor: 594n }]);
    await run(sendTransfers);
    expect(stripe.transfers).toMatchObject([{ amount: 594 }]);
    await expect(s.refund(668)).rejects.toThrow('too_much');
    await s.refund(667);
    expect(await s.state()).toMatchObject({ payment: 'refunded', access: 0 });
    expect(stripe.reversals).toMatchObject([{ amount: 594 }]);
    expect(await balance(s.creator.id)).toMatchObject({ creator_balance: 0, platform_fee: 0, gross: 0 });
  });

  it('überweist nach voller Erstattung nichts mehr', async () => {
    const s = await sale(false);
    await s.refund();
    await run(sendTransfers);
    expect(stripe.transfers).toEqual([]);
    expect(await s.transfers()).toMatchObject([{ status: 'canceled' }]);
  });

  it('macht eine gescheiterte Erstattung rückgängig', async () => {
    const s = await sale(false);
    const { id } = await s.refund();
    const state = stripe.refunds.get(`re_${id}`)!;
    stripe.refunds.set(state.stripeId, { ...state, status: 'failed' });
    await event('refund.failed', state.stripeId);
    await event('refund.updated', state.stripeId);
    expect(await s.state()).toEqual({ payment: 'succeeded', order: 'paid', access: 1 });
    expect((await balance(s.creator.id)).creator_balance).toBe(-891);
    expect((await s.transfers()).filter((t) => t.status === 'scheduled')).toMatchObject([
      { amount_minor: 891n },
    ]);
  });

  it('hält eine von Stripe abgelehnte Erstattung als gescheitert fest', async () => {
    const s = await sale(false);
    const { refund } = payments;
    payments.refund = () => Promise.reject(new RefundRefused('zu spät'));
    const { id } = await requestRefund(db, { paymentId: s.payment.id, reason: 'requested' });
    expect(await run(sendRefunds)).toHaveLength(1);
    payments.refund = refund;
    expect((await db.refunds.findUniqueOrThrow({ where: { id } })).status).toBe('failed');
    expect(await s.state()).toMatchObject({ payment: 'succeeded', access: 1 });
  });

  it('übernimmt Erstattungen aus dem Dashboard von Stripe und übergeht fremde', async () => {
    const s = await sale(false);
    const own = { stripeId: next('re'), id: null, amount: 1000, status: 'succeeded' as const };
    stripe.refunds.set(own.stripeId, { ...own, charge: s.payment.stripe_charge_id });
    await event('refund.created', own.stripeId);
    await event('refund.updated', own.stripeId);
    expect(await s.state()).toMatchObject({ payment: 'refunded' });
    expect(await db.refunds.count({ where: { payment_id: s.payment.id } })).toBe(1);
    stripe.refunds.set('re_fremd', { ...own, stripeId: 're_fremd', charge: 'ch_fremd' });
    await event('refund.created', 're_fremd');
  });

  it('versucht eine gescheiterte Rückholung später nochmals', async () => {
    const s = await sale(true);
    const { reverse } = payments;
    payments.reverse = () => Promise.reject(new Error('kein Guthaben'));
    await s.refund();
    payments.reverse = reverse;
    await run(reverseTransfers);
    expect(stripe.reversals).toEqual([]);
    await db.transfers.updateMany({
      where: { payment_id: s.payment.id },
      data: { release_at: new Date(Date.now() - 1000) },
    });
    await run(reverseTransfers);
    expect(stripe.reversals).toMatchObject([{ amount: 891 }]);
  });

  it('belastet eine Rückbuchung dem Creator und zahlt sie nach einem Erfolg wieder aus', async () => {
    const s = await sale(true);
    await s.dispute('needs_response', false);
    expect(await s.state()).toEqual({ payment: 'succeeded', order: 'paid', access: 1 });
    await s.dispute('needs_response', true, 2000);
    await s.dispute('needs_response', true, 2000);
    await run(reverseTransfers);
    expect(await balance(s.creator.id)).toMatchObject({ processing_fee: -2059, creator_balance: 0 });
    expect(await s.state()).toEqual({ payment: 'disputed', order: 'disputed', access: 0 });
    expect(stripe.reversals).toMatchObject([{ amount: 891 }]);
    await expect(s.refund()).rejects.toThrow('not_refundable');
    await s.dispute('won', false, 1500);
    expect(await s.state()).toEqual({ payment: 'succeeded', order: 'paid', access: 1 });
    stripe.transfers = [];
    await run(sendTransfers);
    expect(stripe.transfers).toMatchObject([{ amount: 891, charge: undefined }]);
    expect(await balance(s.creator.id)).toMatchObject({
      processing_fee: -1559,
      platform_cost: 1500,
      creator_balance: 0,
      creator_transferred: -891,
    });
  });

  describe('mit geteiltem Umsatz', () => {
    /** Beitrag für 1000: Nach Gebühren bleiben 891, davon gehen 25 % für den Schnitt und 10 % der ganzen Seite weg. */
    async function shared(sent: boolean, acceptedAgo = DAY) {
      const s = await shop();
      const [cut, host] = [await shop(), await shop()];
      const common = {
        creator_id: s.creator.id,
        status: 'active',
        invited_by: s.creator.owner_user_id,
        accepted_at: new Date(Date.now() - acceptedAgo),
      };
      await db.splits.createMany({
        data: [
          { ...common, recipient_id: cut.creator.id, scope: 'post', post_id: s.post.id, share_bps: 2500 },
          { ...common, recipient_id: host.creator.id, scope: 'page', kinds: ['posts'], share_bps: 1000 },
          { ...common, recipient_id: host.creator.id, scope: 'page', kinds: ['tips'], share_bps: 5000 },
          {
            ...common,
            recipient_id: cut.creator.id,
            scope: 'page',
            kinds: ['posts'],
            share_bps: 5000,
            status: 'ended',
            ended_at: new Date(Date.now() - 1000),
          },
        ],
      });
      const of = await sale(sent, s);
      const owed = async () =>
        Promise.all(
          [s, cut, host].map(
            async ({ creator }) =>
              0 - ((await balance(creator.id)) as { creator_balance: number }).creator_balance,
          ),
        );
      const zero = async () => {
        const sums =
          await db.$queryRaw`select 1 from ledger_entries e join ledger_transactions t on t.id = e.transaction_id
          where t.payment_id = ${of.payment.id}::uuid group by t.id having sum(e.amount_minor) <> 0`;
        expect(sums).toEqual([]);
      };
      return { ...of, owed, zero, accounts: [s, cut, host].map((one) => `acct_${one.creator.handle}`) };
    }

    it('verteilt jede Zahlung und überweist jedem seinen Teil', async () => {
      const s = await shared(false);
      expect(await s.owed()).toEqual([603, 222, 66]);
      await s.zero();
      await run(sendTransfers);
      const sent = Object.fromEntries(stripe.transfers.map(({ account, amount }) => [account, amount]));
      expect(s.accounts.map((account) => sent[account])).toEqual([603, 222, 66]);
      expect(await s.owed()).toEqual([0, 0, 0]);
    });

    it('beteiligt auch, wer in der Sekunde der Zahlung angenommen hat', async () => {
      // Stripe nennt nur ganze Sekunden, die Zahlung scheint darum bis zu einer Sekunde früher.
      const s = await shared(true, -900);
      const sent = Object.fromEntries(stripe.transfers.map(({ account, amount }) => [account, amount]));
      expect(s.accounts.map((account) => sent[account])).toEqual([603, 222, 66]);
    });

    it('holt bei einer Erstattung von allen den gleichen Teil zurück', async () => {
      const s = await shared(false);
      await s.refund(500);
      // Von 891 bleiben 445, von jedem Anteil die Hälfte.
      expect(await s.owed()).toEqual([301, 111, 33]);
      await run(sendTransfers);
      expect(stripe.transfers.map(({ amount }) => amount).sort((a, b) => b - a)).toEqual([301, 111, 33]);
      await s.refund(500);
      expect(stripe.reversals.map(({ amount }) => amount).sort((a, b) => b - a)).toEqual([301, 111, 33]);
      expect(await s.owed()).toEqual([0, 0, 0]);
      await s.zero();
    });

    it('nimmt bei einer Rückbuchung alles zurück und verteilt es nach einem Erfolg wieder', async () => {
      const s = await shared(true);
      stripe.transfers = [];
      await s.dispute('needs_response', true);
      await run(reverseTransfers);
      expect(stripe.reversals.map(({ amount }) => amount).sort((a, b) => b - a)).toEqual([603, 222, 66]);
      expect(await s.owed()).toEqual([0, 0, 0]);
      await s.dispute('won');
      await run(sendTransfers);
      expect(stripe.transfers.map(({ amount }) => amount).sort((a, b) => b - a)).toEqual([603, 222, 66]);
      await s.zero();
    });

    it('verteilt ein gemeinsames Bundle zuerst auf die Partner und dann nach deren Vereinbarungen', async () => {
      const [mira, jon, cut, host] = [await shop(), await shop(), await shop(), await shop()];
      const product = (s: Shop) =>
        db.products.create({
          data: {
            creator_id: s.creator.id,
            name: 'Farben',
            slug: 'farben',
            kind: 'file',
            status: 'published',
          },
        });
      const [brush, paint] = [await product(mira), await product(jon)];
      const agreed = (from: Shop, to: Shop, data: object) => ({
        creator_id: from.creator.id,
        recipient_id: to.creator.id,
        invited_by: from.creator.owner_user_id,
        status: 'active',
        accepted_at: new Date(Date.now() - DAY),
        scope: 'page',
        share_bps: 1000,
        ...data,
      });
      await db.splits.createMany({
        data: [
          agreed(mira, cut, { scope: 'product', product_id: brush.id, share_bps: 5000 }),
          agreed(jon, host, { kinds: ['products'] }),
          // Was Jon ihr abgibt, bleibt bei Mira, ohne dass Geld hin und her geht.
          agreed(jon, mira, { kinds: ['products'] }),
        ],
      });
      const bundle = await db.bundles.create({
        data: { creator_id: mira.creator.id, name: 'Malset', slug: 'malset', status: 'published' },
      });
      const s = await sale(false, mira, {
        kind: 'bundle',
        bundleId: bundle.id,
        productIds: [brush.id, paint.id],
        courseIds: [],
        partners: { [jon.creator.id]: 4000 },
        amount: 1000,
      });
      // 891 netto: 356 für Jon, davon je 35 an die Moderation und an Mira; von Miras 535 die Hälfte für den Schnitt.
      const parts = [303, 286, 267, 35];
      const everyone = [mira, jon, cut, host];
      const owed = () =>
        Promise.all(
          everyone.map(
            async ({ creator }) =>
              0 - ((await balance(creator.id)) as { creator_balance: number }).creator_balance,
          ),
        );
      expect(await owed()).toEqual(parts);
      expect((await s.state()).access).toBe(2);
      stripe.transfers = [];
      await run(sendTransfers);
      const sent = Object.fromEntries(stripe.transfers.map(({ account, amount }) => [account, amount]));
      expect(everyone.map(({ creator }) => sent[`acct_${creator.handle}`])).toEqual(parts);
      await s.refund();
      expect(await owed()).toEqual([0, 0, 0, 0]);
      expect((await s.state()).access).toBe(0);
    });

    it('verteilt den Kauf eines Kurses und eines Bundles mit einem Kurs', async () => {
      const [s, cut, host] = [await shop(), await shop(), await shop()];
      const creator_id = s.creator.id;
      const priced = { currency: 'CHF', model: 'fixed', billing_interval: 'once', creator_id };
      const course = await db.courses.create({
        data: { creator_id, name: 'Licht', slug: 'licht' },
      });
      const product = await db.products.create({
        data: { creator_id, kind: 'file', name: 'Pinsel', slug: 'pinsel' },
      });
      const bundle = await db.bundles.create({ data: { creator_id, name: 'Alles', slug: 'alles' } });
      await db.prices.createMany({
        data: [
          { ...priced, course_id: course.id, amount_minor: 3000 },
          { ...priced, product_id: product.id, amount_minor: 1000 },
        ],
      });
      const common = {
        creator_id,
        status: 'active',
        invited_by: s.creator.owner_user_id,
        accepted_at: new Date(Date.now() - DAY),
      };
      await db.splits.createMany({
        data: [
          { ...common, recipient_id: cut.creator.id, scope: 'course', course_id: course.id, share_bps: 5000 },
          { ...common, recipient_id: host.creator.id, scope: 'page', kinds: ['products'], share_bps: 1000 },
        ],
      });
      const shares = async (line: OrderLine) => {
        const { payment } = await sale(false, s, line);
        const rows = await db.split_shares.findMany({ where: { payment_id: payment.id } });
        const of = (id: string) => Number(rows.find((row) => row.creator_id === id)!.amount_minor);
        const [net, a, b] = [Number(payment.creator_net_minor), of(cut.creator.id), of(host.creator.id)];
        expect(b).toBe(Math.floor((net - a) / 10));
        return a / net;
      };
      expect(await shares({ kind: 'course', courseId: course.id, amount: 1000 })).toBeCloseTo(0.5, 2);
      // Der Kurs macht drei Viertel des Bundles aus, davon geht die Hälfte weg.
      const inBundle = { productIds: [product.id], courseIds: [course.id], amount: 1000 };
      expect(await shares({ kind: 'bundle', bundleId: bundle.id, ...inBundle })).toBeCloseTo(0.375, 2);
      await run(sendTransfers);
    });

    it('zeigt in der Monatsabrechnung, was gegeben und erhalten wurde', async () => {
      const s = await shared(false);
      await createStatements(db, new Date(Date.now() + 40 * DAY));
      const rows = await db.creator_statements.findMany({
        where: { creators: { handle: { in: s.accounts.map((account) => account.slice(5)) } } },
      });
      const all = rows.map((row) => row.totals as unknown as StatementTotals);
      expect(
        all.map(({ net_minor, shared_minor, received_minor }) => [net_minor, shared_minor, received_minor]),
      ).toEqual(
        expect.arrayContaining([
          [891, 288, 0],
          [0, 0, 222],
          [0, 0, 66],
        ]),
      );
      expect(all.map(statementResult).sort((a, b) => b - a)).toEqual([603, 222, 66]);
      // Offene Überweisungen gingen sonst im nächsten Test hinaus.
      await run(sendTransfers);
    });
  });

  it('beendet eine Mitgliedschaft nur, wenn ihre laufende Zeit ganz erstattet ist', async () => {
    const s = await shop();
    const m = await membership(s, (await s.user()).id);
    await event('customer.subscription.created', m.stripeId);
    await event('invoice.paid', m.invoice);
    const later = next('in');
    stripe.invoices.set(later, invoiceOf(m.stripeId, charge({ paidAt: new Date(Date.now() + 1000) })));
    await event('invoice.paid', later);
    const [first, second] = await db.payments.findMany({
      where: { subscription_id: m.id },
      orderBy: { paid_at: 'asc' },
    });
    await requestRefund(db, { paymentId: first!.id, reason: 'requested' });
    await run(sendRefunds);
    expect(stripe.ended).toEqual([]);
    await requestRefund(db, { paymentId: second!.id, reason: 'requested' });
    await run(sendRefunds);
    expect(stripe.ended).toEqual([m.stripeId]);
  });
});

describe('Wunsch-Anfrage', () => {
  it('meldet sich nach der Zahlung beim Creator und wartet mit der Überweisung', async () => {
    const s = await shop();
    const fan = await s.user({
      email: 'noah@example.com',
      email_verified_at: new Date(),
      display_name: 'Noah',
    });
    const type = await db.request_types.create({
      data: { creator_id: s.creator.id, kind: 'greeting', title: 'Gruss' },
    });
    const o = await order(s, fan.id, {
      kind: 'request',
      amount: 1000,
      typeId: type.id,
      type: 'greeting',
      title: 'Gruss',
      deliveryDays: 3,
      answers: [{ label: 'Für wen?', type: 'short', value: 'Lea <3' }],
    });
    await event('checkout.session.completed', o.session);
    await event('checkout.session.completed', o.session);
    const request = await db.requests.findUniqueOrThrow({ where: { order_id: o.id } });
    expect(request.status).toBe('open');
    // Bei kurzer Lieferfrist endet die Zeit für die Zusage mit ihr.
    expect(request.decide_by).toEqual(request.due_at);
    expect(requested).toEqual([{ id: request.id, event: 'new' }]);
    const { status } = await db.transfers.findFirstOrThrow({ where: { payments: { order_id: o.id } } });
    expect(status).toBe('awaiting_delivery');

    const mails: Mail[] = [];
    const email = (id: string, name: string) =>
      sendRequestEmail(
        { db, webOrigin: 'https://aera.example', sendMail: async (mail) => (mails.push(mail), randomUUID()) },
        { id, event: name },
      );
    await db.users.update({
      where: { id: s.creator.owner_user_id },
      data: { email: 'creator-wunsch@example.com' },
    });
    expect(await email(request.id, 'new')).toBe('sent');
    expect(mails[0]).toMatchObject({ to: 'creator-wunsch@example.com', subject: 'Neue Anfrage von Noah' });
    expect(mails[0]!.html).toContain('Lea &#60;3');
    expect(mails[0]!.text).toContain(`https://aera.example/studio/anfragen/${request.id}`);
    // Die Zusage steht noch aus.
    expect(await email(request.id, 'accepted')).toBe('obsolete');
    await db.requests.update({
      where: { id: request.id },
      data: { status: 'declined', note: 'Leider krank' },
    });
    expect(await email(request.id, 'declined')).toBe('sent');
    expect(mails[1]).toMatchObject({ to: 'noah@example.com' });
    expect(mails[1]!.text).toContain('Leider krank');
    expect(mails[1]!.text).toContain(`https://aera.example/anfragen/${request.id}`);
  });
});

describe('Video-Call', () => {
  it('ist nach der Zahlung fest gebucht, meldet sich bei beiden und wartet mit der Überweisung', async () => {
    const s = await shop();
    const contact = (name: string) => ({
      email: `${name}@example.com`,
      email_verified_at: new Date(),
      display_name: 'Noah',
    });
    const [fan, other] = [await s.user(contact('noah-call')), await s.user(contact('lea-call'))];
    await db.booking_settings.create({
      data: {
        creator_id: s.creator.id,
        availability_rules: {
          create: [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, from_time: '09:00', to_time: '17:00' })),
        },
      },
    });
    const type = await db.booking_types.create({
      data: { creator_id: s.creator.id, title: 'Coaching', minutes: 30, status: 'published' },
    });
    const [start] = await callSlots(db, s.creator.id, 30);
    const line = {
      kind: 'booking',
      amount: 1000,
      typeId: type.id,
      title: 'Coaching',
      minutes: 30,
      start: start!,
      topic: 'Bühne <3',
    } as const;
    const first = await order(s, fan.id, line);
    // Die Zeit ist reserviert, solange die Zahlung läuft.
    await expect(order(s, other.id, line)).rejects.toThrow(SlotTaken);
    // Danach ist sie wieder frei, und jemand anderes ist schneller.
    await db.orders.update({ where: { id: first.id }, data: { status: 'expired' } });
    const second = await order(s, other.id, line);
    await event('checkout.session.completed', second.session);
    await event('checkout.session.completed', second.session);
    const call = await db.bookings.findUniqueOrThrow({ where: { order_id: second.id } });
    expect(call.status).toBe('booked');
    expect(called).toHaveLength(2);
    expect(called).toEqual(
      expect.arrayContaining([
        { id: call.id, to: 'fan', event: 'booked' },
        { id: call.id, to: 'creator', event: 'booked' },
      ]),
    );
    const { status } = await db.transfers.findFirstOrThrow({ where: { payments: { order_id: second.id } } });
    expect(status).toBe('awaiting_delivery');

    // Die erste Zahlung kommt doch noch an: Sie geht zurück.
    await event('checkout.session.completed', first.session);
    const late = await db.bookings.findUniqueOrThrow({ where: { order_id: first.id } });
    expect(late.status).toBe('taken');
    expect(
      await settleBookings(db, (err) => {
        throw err;
      }),
    ).toEqual([{ id: late.id, event: 'taken' }]);
    expect(await db.refunds.findFirst({ where: { payments: { order_id: first.id } } })).toMatchObject({
      reason: 'booking_canceled',
    });

    const mails: Mail[] = [];
    const email = (id: string, to: string, name: string) =>
      sendCallEmail(
        { db, webOrigin: 'https://aera.example', sendMail: async (mail) => (mails.push(mail), randomUUID()) },
        { id, to, event: name },
      );
    await db.users.update({
      where: { id: s.creator.owner_user_id },
      data: { email: 'creator-call@example.com' },
    });
    expect(await email(call.id, 'creator', 'booked')).toBe('sent');
    expect(mails[0]).toMatchObject({
      to: 'creator-call@example.com',
      subject: 'Noah hat einen Call gebucht',
    });
    expect(mails[0]!.html).toContain('Bühne &#60;3');
    expect(mails[0]!.text).toContain(`https://aera.example/studio/calls/${call.id}`);
    expect(mails[0]!.attachments![0]!.content).toContain(`UID:${call.id}@aera`);
    expect(await email(call.id, 'fan', 'soon')).toBe('sent');
    expect(mails[1]!.text).toContain(`https://aera.example/calls/${call.id}`);
    expect(mails[1]!.attachments).toBeUndefined();
    expect(await email(late.id, 'fan', 'taken')).toBe('sent');
    expect(await email(late.id, 'creator', 'taken')).toBe('obsolete');
    expect(await email(call.id, 'fan', 'missed')).toBe('obsolete');
    await db.bookings.update({ where: { id: call.id }, data: { status: 'canceled', note: 'Leider krank' } });
    expect(await email(call.id, 'fan', 'canceled')).toBe('sent');
    expect(mails.at(-1)!.text).toContain('Leider krank');
    expect(mails.at(-1)!.attachments![0]!.content).toContain('STATUS:CANCELLED');
  });
});

describe('Gruppen-Session', () => {
  it('bucht den Platz nach der Zahlung, meldet sich bei beiden und wartet mit der Überweisung', async () => {
    const s = await shop();
    const contact = (name: string) => ({
      email: `${name}@example.com`,
      email_verified_at: new Date(),
      display_name: 'Noah <3',
    });
    const [fan, other] = [await s.user(contact('noah-group')), await s.user(contact('lea-group'))];
    await db.users.update({
      where: { id: s.creator.owner_user_id },
      data: { email: 'creator-group@example.com' },
    });
    const starts_at = new Date(Date.now() + 3 * 86_400_000);
    const session = await db.group_sessions.create({
      data: {
        creator_id: s.creator.id,
        title: 'Schreibwerkstatt',
        seats: 2,
        cancel_hours: 24,
        status: 'published',
        starts_at,
        ends_at: new Date(starts_at.getTime() + 3_600_000),
      },
    });
    const line = { kind: 'group_session', amount: 1000, sessionId: session.id } as const;
    // Einer der beiden Plätze ist schon verkauft.
    const guest = await order(s, (await s.user(contact('mara-group'))).id, line);
    await event('checkout.session.completed', guest.session);
    seated = [];
    const first = await order(s, fan.id, line);
    await expect(order(s, other.id, line)).rejects.toThrow(SessionFull);
    await db.orders.update({ where: { id: first.id }, data: { status: 'expired' } });
    const second = await order(s, other.id, line);
    await event('checkout.session.completed', second.session);
    await event('checkout.session.completed', second.session);
    const seat = await db.group_seats.findUniqueOrThrow({ where: { order_id: second.id } });
    expect(seat.status).toBe('booked');
    expect(seated).toHaveLength(2);
    expect(seated).toEqual(
      expect.arrayContaining([
        { id: session.id, seat_id: seat.id, to: 'fan', event: 'booked' },
        { id: session.id, seat_id: seat.id, to: 'creator', event: 'booked' },
      ]),
    );
    const { status } = await db.transfers.findFirstOrThrow({ where: { payments: { order_id: second.id } } });
    expect(status).toBe('awaiting_delivery');

    // Die erste Zahlung kommt doch noch an: Der Platz ist weg, das Geld geht zurück.
    await event('checkout.session.completed', first.session);
    const late = await db.group_seats.findUniqueOrThrow({ where: { order_id: first.id } });
    expect(late.status).toBe('taken');
    expect(
      await settleSessions(db, (err) => {
        throw err;
      }),
    ).toEqual([{ id: session.id, seat_id: late.id, event: 'taken' }]);

    const mails: Mail[] = [];
    const email = (name: string, to: string, seat_id?: string) =>
      sendSessionEmail(
        { db, webOrigin: 'https://aera.example', sendMail: async (mail) => (mails.push(mail), randomUUID()) },
        { id: session.id, seat_id, to, event: name },
      );
    expect(await email('booked', 'creator', seat.id)).toBe('sent');
    expect(mails[0]).toMatchObject({
      to: 'creator-group@example.com',
      subject: 'Noah <3 nimmt an Schreibwerkstatt teil',
    });
    expect(mails[0]!.html).not.toContain('Noah <3');
    expect(mails[0]!.text).toContain('2 von 2 Plätzen');
    expect(mails[0]!.text).toContain(`https://aera.example/studio/calls/gruppen/${session.id}`);
    expect(await email('booked', 'fan', seat.id)).toBe('sent');
    expect(mails[1]!.text).toContain('kostenlos absagen');
    expect(mails[1]!.text).toContain(`https://aera.example/calls/gruppe/${session.id}`);
    expect(mails[1]!.attachments![0]!.content).toContain(`UID:${session.id}@aera`);
    expect(await email('soon', 'creator')).toBe('sent');
    expect(await email('tomorrow', 'fan', seat.id)).toBe('sent');
    expect(await email('taken', 'fan', late.id)).toBe('sent');
    expect(await email('missed', 'fan', seat.id)).toBe('obsolete');

    await db.$transaction((tx) =>
      cancelSession(tx, session.id, { note: 'Leider krank', initiatedBy: s.creator.owner_user_id }),
    );
    expect(await email('soon', 'fan', seat.id)).toBe('obsolete');
    expect(await email('canceled', 'fan', seat.id)).toBe('sent');
    expect(mails.at(-1)!.text).toContain('Leider krank');
    expect(mails.at(-1)!.attachments![0]!.content).toContain('STATUS:CANCELLED');
  });
});

describe('Bezahlte Nachricht', () => {
  /** Bezahlte Nachricht mit einer Woche Frist. */
  async function paidMessage(s: Shop, costs = true) {
    const fan = await s.user({ email_verified_at: new Date() });
    const sender = await newIdentity(),
      recipient = await newIdentity();
    await db.inbox_keys.create({ data: { user_id: fan.id, ...sender.public } });
    const id = crypto.randomUUID();
    const value = await seal(
      sender,
      [sender.public, recipient.public],
      directContext({ creator: s.creator.id, fan: fan.id }, id, false, 'paid'),
      { body: 'Hallo', files: [] },
    );
    const o = await order(s, fan.id, {
      kind: 'paid_message',
      amount: 1000,
      seal: value,
      verified: { id, key_id: sender.public.kid },
      replyDays: 7,
    });
    if (!costs) o.state.charge = { ...o.state.charge!, costs: null };
    const read = () => db.paid_messages.findUniqueOrThrow({ where: { order_id: o.id } });
    const { message_id } = await read();
    const message = () => db.messages.findUniqueOrThrow({ where: { id: message_id } });
    const { conversation_id } = await message();
    const answer = () =>
      db.$transaction(async (tx) => {
        const { id } = await tx.messages.create({
          data: {
            creator_id: s.creator.id,
            conversation_id,
            sender_user_id: s.creator.owner_user_id,
            from_creator: true,
            body: 'Gern!',
          },
        });
        await answerPaidMessages(tx, conversation_id, id);
      });
    const expire = () =>
      db.paid_messages.update({
        where: { message_id },
        data: { reply_due_at: new Date(Date.now() - 1000) },
      });
    const transfer = () => db.transfers.findFirstOrThrow({ where: { payments: { order_id: o.id } } });
    return { ...o, fan, read, message, message_id, conversation_id, answer, expire, transfer };
  }
  const fail = (err: unknown) => {
    throw err;
  };

  it('stellt sie erst nach der Zahlung zu und gibt das Geld mit der Antwort frei', async () => {
    const s = await shop();
    const m = await paidMessage(s);
    // Zwischen Bestellung und Zahlung vergeht Zeit; die Frist zählt ab der Zustellung.
    const before = new Date(Date.now() - DAY);
    await db.messages.update({ where: { id: m.message_id }, data: { created_at: before } });
    await db.paid_messages.update({
      where: { message_id: m.message_id },
      data: { reply_due_at: new Date(before.getTime() + 7 * DAY) },
    });
    expect(await m.message()).toMatchObject({
      status: 'awaiting_payment',
      body: null,
      seal: expect.any(String),
    });

    await event('checkout.session.completed', m.session);
    await event('checkout.session.completed', m.session);
    const { status, created_at } = await m.message();
    expect(status).toBe('sent');
    expect((await m.read()).reply_due_at.getTime() - created_at.getTime()).toBe(7 * DAY);
    expect(created_at.getTime()).toBeGreaterThan(Date.now() - 60_000);
    expect(notices).toEqual([[m.fan.id, s.creator.owner_user_id]]);
    expect(mailed).toEqual([m.message_id]);
    expect(await db.entitlements.count({ where: { user_id: m.fan.id } })).toBe(0);
    await sendTransfers(db, payments, fail);
    expect(stripe.transfers).toHaveLength(0);

    await m.answer();
    await m.answer();
    expect((await m.read()).status).toBe('answered');
    expect((await m.transfer()).status).toBe('scheduled');
    await m.expire();
    expect(await refundUnanswered(db, fail)).toEqual([]);
  });

  it('gibt das Geld auch frei, wenn die Antwort vor der Abrechnung kommt', async () => {
    const m = await paidMessage(await shop(), false);
    await event('checkout.session.completed', m.session);
    await m.answer();
    const { id } = await db.payments.findFirstOrThrow({ where: { order_id: m.id } });
    await db.$transaction((tx) => bookPayment(tx, id, charge().costs!));
    expect((await m.transfer()).status).toBe('scheduled');
  });

  it('erstattet nach Ablauf der Frist genau einmal und schreibt dem Fan', async () => {
    const s = await shop();
    const m = await paidMessage(s);
    await m.expire();
    // Unbezahlt gibt es nichts zu erstatten.
    expect(await refundUnanswered(db, fail)).toEqual([]);
    await db.paid_messages.update({
      where: { message_id: m.message_id },
      data: { reply_due_at: new Date(Date.now() + DAY) },
    });
    await event('checkout.session.completed', m.session);
    expect(await refundUnanswered(db, fail)).toEqual([]);
    await m.expire();
    // Die Antwort steht, ihr Video wird noch umgewandelt. Erst wenn das scheitert, gilt die Frist als verpasst.
    const video = await db.media_assets.create({
      data: {
        creator_id: s.creator.id,
        uploaded_by: s.creator.owner_user_id,
        kind: 'video',
        purpose: 'message',
        file_name: 'antwort.mp4',
        mime_type: 'video/mp4',
        size_bytes: 1n,
        status: 'processing',
      },
    });
    await db.messages.create({
      data: {
        creator_id: s.creator.id,
        conversation_id: m.conversation_id,
        sender_user_id: s.creator.owner_user_id,
        from_creator: true,
        status: 'preparing',
        created_at: new Date(0),
        message_attachments: { create: { media_id: video.id, position: 0 } },
      },
    });
    expect(await refundUnanswered(db, fail)).toEqual([]);
    await db.media_assets.update({ where: { id: video.id }, data: { status: 'failed' } });
    expect(await refundUnanswered(db, fail)).toEqual([
      {
        message_id: m.message_id,
        conversation_id: m.conversation_id,
        users: [m.fan.id, s.creator.owner_user_id],
      },
    ]);
    expect(await refundUnanswered(db, fail)).toEqual([]);
    await m.answer();
    expect((await m.read()).status).toBe('refunded');
    await sendRefunds(db, payments, fail);
    expect((await m.transfer()).status).toBe('canceled');
    expect(await db.refunds.findMany({ where: { payments: { order_id: m.id } } })).toMatchObject([
      { amount_minor: 1000n, reason: 'message_unanswered', status: 'succeeded', initiated_by: null },
    ]);

    const sent: Mail[] = [];
    const email = { db, webOrigin: 'https://aera.example', sendMail: async (m: Mail) => `${sent.push(m)}-r` };
    await sendMessageRefundedEmail(email, { id: m.message_id });
    expect(sent[0]).toMatchObject({
      to: m.fan.email,
      subject: 'Mira Vale hat nicht rechtzeitig geantwortet',
    });
    expect(sent[0]!.text).toMatch(/CHF.10\.00/);
  });

  it('verlangt nach einer Erstattung durch den Creator keine Antwort mehr', async () => {
    const m = await paidMessage(await shop());
    await event('checkout.session.completed', m.session);
    const { id: paymentId } = await db.payments.findFirstOrThrow({ where: { order_id: m.id } });
    await requestRefund(db, { paymentId, reason: 'requested' });
    await sendRefunds(db, payments, fail);
    expect((await m.read()).status).toBe('refunded');
  });
});

describe('Bezahlte Frage einer Fragerunde', () => {
  const fail = (err: unknown) => {
    throw err;
  };
  const blocks = [{ kind: 'paragraph', content: { text: 'Womit schneidest du?' } }];
  /** Laufende Fragerunde mit einer bestellten Frage. */
  async function paidQuestion({ held = false } = {}) {
    const s = await shop();
    const fan = await s.user({ email_verified_at: new Date() });
    const creator_id = s.creator.id;
    const forum = await db.forums.create({ data: { creator_id, name: 'Allgemein', slug: 'allgemein' } });
    const ends_at = new Date(Date.now() + DAY);
    const thread = await db.forum_threads.create({
      data: {
        creator_id,
        forum_id: forum.id,
        user_id: s.creator.owner_user_id,
        type: 'questions',
        title: 'Fragt mich alles',
        slug: 'fragt-mich-alles',
        forum_question_rounds: { create: { starts_at: new Date(), ends_at } },
      },
    });
    const o = await order(s, fan.id, { kind: 'question', amount: 1000, threadId: thread.id, blocks, held });
    const read = () => db.forum_paid_questions.findUniqueOrThrow({ where: { order_id: o.id } });
    const transfer = () => db.transfers.findFirstOrThrow({ where: { payments: { order_id: o.id } } });
    const comment = async () =>
      db.forum_comments.findUniqueOrThrow({ where: { id: (await read()).comment_id! } });
    const answer = () =>
      db.$transaction(async (tx) => {
        const question = await comment();
        const id = randomUUID();
        await tx.forum_comments.create({
          data: {
            id,
            creator_id,
            forum_id: forum.id,
            thread_id: thread.id,
            user_id: s.creator.owner_user_id,
            parent_id: question.id,
            path: [question.id, id],
            blocks,
          },
        });
        await answerQuestion(tx, question.id, id);
      });
    const expire = () =>
      db.forum_paid_questions.update({
        where: { order_id: o.id },
        data: { answer_due_at: new Date(Date.now() - 1000) },
      });
    const mail = async () => {
      const sent: Mail[] = [];
      const email = {
        db,
        webOrigin: 'https://aera.example',
        sendMail: async (m: Mail) => (sent.push(m), randomUUID()),
      };
      expect(await sendQuestionRefundedEmail(email, { id: o.id })).toBe('sent');
      return sent[0]!;
    };
    return { ...o, s, fan, thread, ends_at, read, transfer, comment, answer, expire, mail };
  }

  it('erscheint einmal nach der Zahlung, die Überweisung folgt mit der Antwort', async () => {
    const q = await paidQuestion();
    expect(await db.forum_comments.count({ where: { thread_id: q.thread.id } })).toBe(0);
    await event('checkout.session.completed', q.session);
    await event('checkout.session.completed', q.session);
    expect(await db.forum_comments.count({ where: { thread_id: q.thread.id } })).toBe(1);
    expect(await q.comment()).toMatchObject({ blocks, user_id: q.fan.id, status: 'visible' });
    expect(await q.read()).toMatchObject({ status: 'open', blocks: [] });
    expect((await q.read()).answer_due_at!.getTime()).toBe(q.ends_at.getTime() + 3 * DAY);
    const notice = await db.community_notices.findFirstOrThrow({ where: { thread_id: q.thread.id } });
    expect(notice).toMatchObject({ kind: 'question', user_id: q.s.creator.owner_user_id });
    expect(told).toEqual([notice.id]);
    await sendTransfers(db, payments, fail);
    expect(stripe.transfers).toHaveLength(0);

    await q.answer();
    expect((await q.read()).status).toBe('answered');
    expect((await q.transfer()).status).toBe('scheduled');
    await q.expire();
    expect(await refundQuestions(db, fail)).toEqual([]);
  });

  it('gibt das Geld auch frei, wenn die Antwort vor der Abrechnung kommt', async () => {
    const q = await paidQuestion();
    q.state.charge = { ...q.state.charge!, costs: null };
    await event('checkout.session.completed', q.session);
    await q.answer();
    const { id } = await db.payments.findFirstOrThrow({ where: { order_id: q.id } });
    await db.$transaction((tx) => bookPayment(tx, id, charge().costs!));
    expect((await q.transfer()).status).toBe('scheduled');
  });

  it('erstattet ohne Antwort genau einmal und schreibt dem Fan', async () => {
    const q = await paidQuestion();
    await q.expire();
    expect(await refundQuestions(db, fail)).toEqual([]);
    await event('checkout.session.completed', q.session);
    await q.expire();
    expect(await refundQuestions(db, fail)).toEqual([q.id]);
    expect(await refundQuestions(db, fail)).toEqual([]);
    await sendRefunds(db, payments, fail);
    expect((await q.transfer()).status).toBe('canceled');
    expect(await db.refunds.findMany({ where: { payments: { order_id: q.id } } })).toMatchObject([
      { amount_minor: 1000n, reason: 'question_unanswered', status: 'succeeded', initiated_by: null },
    ]);
    const mail = await q.mail();
    expect(mail).toMatchObject({
      to: q.fan.email,
      subject: 'Mira Vale hat deine Frage nicht rechtzeitig beantwortet',
    });
    expect(mail.text).toMatch(/CHF.10\.00/);
  });

  it('erstattet, wenn das Thema zwischen Bestellung und Zahlung verschwindet', async () => {
    const q = await paidQuestion();
    await db.forum_threads.delete({ where: { id: q.thread.id } });
    await event('checkout.session.completed', q.session);
    expect(await q.read()).toMatchObject({ status: 'open', comment_id: null });
    expect(told).toEqual([]);
    expect(await refundQuestions(db, fail)).toEqual([q.id]);
    expect((await q.mail()).subject).toBe('Deine Frage an Mira Vale gibt es nicht mehr');
  });

  it('wartet auf die Freigabe und verlangt nach einer Erstattung keine Antwort mehr', async () => {
    const q = await paidQuestion({ held: true });
    await event('checkout.session.completed', q.session);
    expect((await q.comment()).status).toBe('pending');
    expect(told).toEqual([]);
    const { id: paymentId } = await db.payments.findFirstOrThrow({ where: { order_id: q.id } });
    await requestRefund(db, { paymentId, reason: 'requested' });
    await sendRefunds(db, payments, fail);
    expect((await q.read()).status).toBe('refunded');
  });
});

describe('Bezahlter Anhang', () => {
  it('schaltet frei, meldet es beiden Seiten und bezahlt den Creator sofort', async () => {
    const s = await shop();
    const fan = await s.user({ email_verified_at: new Date() });
    const creator_id = s.creator.id;
    const conversation = await db.conversations.create({ data: { creator_id, user_id: fan.id } });
    const { id } = await db.messages.create({
      data: {
        creator_id,
        conversation_id: conversation.id,
        sender_user_id: s.creator.owner_user_id,
        from_creator: true,
      },
    });
    const lock = await db.message_unlocks.create({
      data: { creator_id, message_id: id, currency: 'CHF', amount_minor: 1000 },
    });
    const o = await order(s, fan.id, { kind: 'message_unlock', messageUnlockId: lock.id, amount: 1000 });
    await event('checkout.session.completed', o.session);
    expect(await db.entitlements.count({ where: { user_id: fan.id, resource_id: lock.id } })).toBe(1);
    expect(notices).toEqual([[fan.id, s.creator.owner_user_id]]);
    expect(await db.transfers.findFirstOrThrow({ where: { creator_id } })).toMatchObject({
      status: 'scheduled',
    });
    const sent: Mail[] = [];
    const email = { db, webOrigin: 'https://aera.example', sendMail: async (m: Mail) => `${sent.push(m)}-a` };
    await sendReceiptEmail(email, { id: receipts[0] });
    expect(sent[0]!.subject).toBe('Freigeschaltet: Anhang von Mira Vale');
    await db.users.update({ where: { id: fan.id }, data: { locale: 'es' } });
    await sendReceiptEmail(email, { id: receipts[0] });
    expect(sent[1]!.subject).toBe('Ya tienes acceso a Archivo adjunto de Mira Vale');
    expect(sent[1]!.text).toContain('Hemos recibido tu pago de CHF\u00a010,00.');
    expect(sent[1]!.html).toContain('<html lang="es">');
    expect(sent[0]!.text).toContain(encodeURIComponent(`/nachricht/${s.creator.handle}`));
  });
});

describe('Geschenk-Mitgliedschaft (E-10)', () => {
  it('schickt den Link, kündigt das Geschenk einmal an und endet mit einer Erstattung', async () => {
    const s = await shop();
    const lea = await s.user({ email_verified_at: new Date() });
    const tom = await s.user();
    const o = await order(s, lea.id, {
      kind: 'gift',
      tierId: s.tier.id,
      months: 3,
      amount: 3000,
      senderName: 'Lea <3',
      recipientEmail: tom.email!,
      message: 'Viel Freude!',
    });
    const queued: string[] = [];
    const queue = () => queueGifts(db, async ({ id }) => queued.push(id));
    await queue();
    expect(queued).toEqual([]);
    await event('checkout.session.completed', o.session);
    await queue();
    await queue();
    expect(queued).toHaveLength(1);

    const sent: Mail[] = [];
    const email = {
      db,
      webOrigin: 'https://aera.example',
      sendMail: async (m: Mail) => `gift_${sent.push(m)}`,
    };
    const gift = await db.gifts.findUniqueOrThrow({ where: { id: queued[0] } });
    const link = `https://aera.example/geschenk/${gift.code}`;
    expect(await sendReceiptEmail(email, { id: receipts[0] })).toBe('sent');
    expect(sent[0]).toMatchObject({ to: lea.email, subject: 'Dein Geschenk ist bereit' });
    expect(sent[0]!.text).toContain('Geschenk: Backstage, 3 Monate');
    expect(sent[0]!.text).toContain(link);
    expect(await sendGiftEmail(email, { id: gift.id })).toBe('sent');
    expect(sent[1]).toMatchObject({
      to: tom.email,
      subject: 'Lea <3 schenkt dir eine Mitgliedschaft',
    });
    expect(sent[1]!.text).toContain('«Viel Freude!»');
    expect(sent[1]!.text).toContain(link);
    expect(sent[1]!.html).not.toContain('<3');

    await db.$transaction((tx) => redeemGift(tx, gift.id, tom.id));
    const live = { user_id: tom.id, resource_id: s.tier.id, revoked_at: null };
    expect(await db.entitlements.count({ where: live })).toBe(1);
    expect(await sendGiftEmail(email, { id: gift.id })).toBe('obsolete');

    // Die Gebühr ist dieselbe wie bei einer Mitgliedschaft.
    const payment = await db.payments.findFirstOrThrow({ where: { user_id: lea.id } });
    expect(payment).toMatchObject({ platform_fee_bps: 500, item_name: 'Geschenk: Backstage, 3 Monate' });
    await requestRefund(db, { paymentId: payment.id, reason: 'requested' });
    await sendRefunds(db, payments, (err) => {
      throw err;
    });
    expect(await db.entitlements.count({ where: live })).toBe(0);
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
    stripe.invoices.set(later, invoiceOf(m.stripeId, charge({ paidAt: new Date(Date.now() + 30 * DAY) })));
    await event('invoice.paid', later);
    expect((await mail()).subject).toBe('Deine Mitgliedschaft bei Mira Vale läuft weiter');
  });
});

describe('Gegenbuchungen und Wiederanlauf', () => {
  const access = (source_id: string) => db.entitlements.count({ where: { source_id, revoked_at: null } });
  const refund = async (charge: string) => {
    const stripeId = next('re');
    stripe.refunds.set(stripeId, { stripeId, id: null, charge, amount: 1000, status: 'succeeded' });
    return event('refund.created', stripeId);
  };

  it('ordnet die frühe Vollerstattung beim Kauf genau einmal zu, auch bei paralleler Wiederholung', async () => {
    const s = await shop();
    const o = await order(s, (await s.user()).id);
    const id = await refund(o.state.charge!.id);
    const read = () => db.webhook_events.findUniqueOrThrow({ where: { id } });
    expect(await read()).toMatchObject({ status: 'received', waiting_charge_id: o.state.charge!.id });
    await Promise.all([event('checkout.session.completed', o.session), processStripeEvent(deps, { id })]);
    await processStripeEvent(deps, { id });
    await event('checkout.session.completed', o.session);
    expect(await read()).toMatchObject({ status: 'processed', waiting_charge_id: null });
    const payment = await db.payments.findFirstOrThrow({ where: { order_id: o.id } });
    expect(payment.status).toBe('refunded');
    expect(await db.refunds.count({ where: { payment_id: payment.id } })).toBe(1);
    expect(await db.ledger_transactions.count({ where: { payment_id: payment.id, kind: 'refund' } })).toBe(1);
    expect(await access(o.id)).toBe(0);
    expect(receipts).toEqual([]);
  });

  it('behält bei einem Stripe-Ausfall die Vormerkung und verbucht den Kauf erst nach dem Abgleich', async () => {
    const s = await shop();
    const o = await order(s, (await s.user()).id);
    const early = await refund(o.state.charge!.id);
    const checkout = await db.webhook_events.create({
      data: {
        provider: 'stripe',
        event_id: next('evt'),
        type: 'checkout.session.completed',
        payload: { data: { object: { id: o.session } } },
      },
    });
    const offline = {
      ...deps,
      payments: {
        ...payments,
        readRefund: async () => {
          throw new Error('Stripe offline');
        },
      },
    };
    await expect(processStripeEvent(offline, { id: checkout.id })).rejects.toThrow('Stripe offline');
    expect(await db.webhook_events.findUnique({ where: { id: early } })).toMatchObject({
      status: 'received',
      waiting_charge_id: o.state.charge!.id,
    });
    expect(await db.payments.count({ where: { order_id: o.id } })).toBe(0);
    expect(await db.payment_notifications.count()).toBe(0);
    expect(await access(o.id)).toBe(0);
    await processStripeEvent(deps, { id: checkout.id });
    expect(await db.payments.findFirst({ where: { order_id: o.id } })).toMatchObject({ status: 'refunded' });
    expect(await access(o.id)).toBe(0);
    expect(receipts).toEqual([]);
  });

  it('liest nach einer frühen Vormerkung den aktuellen Stripe-Stand statt des alten Payloads', async () => {
    const s = await shop();
    const o = await order(s, (await s.user()).id);
    const ref = { stripeId: next('re'), id: null, charge: o.state.charge!.id, amount: 1000 };
    stripe.refunds.set(ref.stripeId, { ...ref, status: 'pending' });
    const early = await db.webhook_events.create({
      data: {
        provider: 'stripe',
        event_id: next('evt'),
        type: 'refund.created',
        payload: { data: { object: { id: ref.stripeId, charge: ref.charge, status: 'pending' } } },
        received_at: new Date(Date.now() - DAY),
      },
    });
    await processStripeEvent(deps, { id: early.id });
    expect(await stuckEvents(db)).not.toContainEqual({ id: early.id });
    stripe.refunds.set(ref.stripeId, { ...ref, status: 'failed' });
    await event('checkout.session.completed', o.session);
    expect(await db.payments.findFirst({ where: { order_id: o.id } })).toMatchObject({ status: 'succeeded' });
    expect(await access(o.id)).toBe(1);
    expect(receipts).toHaveLength(1);
  });

  it('zieht den Zugang bei früher Rückbuchung ein und gibt ihn nach gewonnenem Streitfall zurück', async () => {
    const s = await shop();
    const o = await order(s, (await s.user()).id);
    const stripeId = next('dp');
    const info = {
      stripeId,
      charge: o.state.charge!.id,
      amount: 1000,
      reason: 'fraudulent',
      fee: 1500,
      evidenceDueAt: null,
    };
    stripe.disputes.set(stripeId, { ...info, status: 'needs_response', withdrawn: true });
    await event('charge.dispute.created', stripeId);
    await event('checkout.session.completed', o.session);
    expect(await access(o.id)).toBe(0);
    expect(receipts).toEqual([]);
    stripe.disputes.set(stripeId, { ...info, status: 'won', withdrawn: false });
    await event('charge.dispute.closed', stripeId);
    expect(await access(o.id)).toBe(1);
  });

  it('beendet bei einer vorab erstatteten ersten Rechnung den Abozugang sofort', async () => {
    const s = await shop();
    const m = await membership(s, (await s.user()).id);
    await refund(stripe.invoices.get(m.invoice)!.charge!.id);
    await event('invoice.paid', m.invoice);
    expect(stripe.ended).toEqual([m.stripeId]);
    expect(await access(m.id)).toBe(0);
    expect(receipts).toEqual([]);
  });

  it('übergibt die Bestätigung nach einem Redis-Ausfall einmal an zwei konkurrierende Worker', async () => {
    const s = await shop();
    const o = await order(s, (await s.user()).id);
    const original = deps.sendReceipt;
    deps.sendReceipt = async () => {
      throw new Error('Redis offline');
    };
    try {
      const id = await event('checkout.session.completed', o.session);
      await processStripeEvent(deps, { id });
    } finally {
      deps.sendReceipt = original;
    }
    expect(receipts).toEqual([]);
    const payment = await db.payments.findFirstOrThrow({ where: { order_id: o.id } });
    const pending = await db.payment_notifications.findMany();
    expect(pending).toMatchObject([{ attempts: 1, payload: { kind: 'receipt', job: { id: payment.id } } }]);
    await db.payment_notifications.updateMany({ data: { next_attempt_at: new Date(0) } });
    await Promise.all([deliverNotifications(deps), deliverNotifications(deps)]);
    expect(receipts).toEqual([payment.id]);
    expect(await db.payment_notifications.count()).toBe(0);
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

describe('Pro-Tarif (S-7)', () => {
  const START = new Date(Date.now() - DAY);
  const card: SavedMethod = {
    stripeId: 'pm_x',
    type: 'card',
    wallet: null,
    brand: 'visa',
    last4: '4242',
    expMonth: 4,
    expYear: 2030,
  };

  async function pro(method: Partial<SavedMethod> = {}) {
    const owner = await db.users.create({ data: { email: `${next('p')}@example.com` } });
    const creator = await db.creators.create({
      data: { owner_user_id: owner.id, handle: `pro-${++count}`, name: 'Mira Vale' },
    });
    await db.stripe_customers.create({
      data: { user_id: owner.id, currency: 'CHF', stripe_customer_id: next('cus') },
    });
    const id = next('sub');
    const set = (state: Partial<MembershipState['state']> = {}) =>
      stripe.memberships.set(id, {
        id: null,
        planCreatorId: creator.id,
        state: {
          stripeId: id,
          status: 'active',
          periodStart: START,
          periodEnd: new Date(START.getTime() + 30 * DAY),
          cancelAtPeriodEnd: false,
          canceledAt: null,
          endedAt: null,
          ...state,
        },
        method: { ...card, stripeId: `pm_${id}`, ...method },
      });
    set();
    const rows = () => db.creator_plans.findMany({ where: { creator_id: creator.id } });
    return { owner, creator, id, set, rows };
  }
  const mail = async (job: PlanEmailJob) => {
    const sent: Mail[] = [];
    const sendMail = async (message: Mail) => {
      sent.push(message);
      return next('mail');
    };
    await sendPlanEmail({ db, sendMail, webOrigin: 'https://aera.example' }, job);
    return sent[0];
  };

  it('schaltet Pro mit der ersten Zahlung frei, genau einmal und ohne Zahlung eines Fans', async () => {
    const p = await pro();
    await db.creators.update({ where: { id: p.creator.id }, data: { plan_checkout_session_id: next('cs') } });
    const invoice = next('in');
    stripe.invoices.set(invoice, invoiceOf(p.id, charge({ amount: 3900 })));
    await event('customer.subscription.created', p.id);
    await event('invoice.paid', invoice);
    const rows = await p.rows();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ plan_code: 'pro', status: 'active', started_at: START, ended_at: null });
    expect(await db.payments.count({ where: { creator_id: p.creator.id } })).toBe(0);
    expect(await db.creators.findUnique({ where: { id: p.creator.id } })).toMatchObject({
      plan_checkout_session_id: null,
    });
    expect(planMails).toEqual([{ id: rows[0]!.id, change: 'started' }]);
    expect((await mail(planMails[0]!))!.subject).toBe('Du bist jetzt im Pro-Tarif');
  });

  it('bucht die verspätete erste Pro-Rechnung samt früher Erstattung ohne den Tarif zu reaktivieren', async () => {
    const p = await pro();
    p.set({ status: 'canceled', endedAt: new Date() });
    const invoice = next('in');
    const paid = charge({ amount: 3900 });
    stripe.invoices.set(invoice, invoiceOf(p.id, paid));
    const stripeId = next('re');
    stripe.refunds.set(stripeId, { stripeId, id: null, charge: paid.id, amount: 3900, status: 'succeeded' });
    const id = await event('refund.created', stripeId);
    await event('invoice.paid', invoice);
    expect(await p.rows()).toMatchObject([{ status: 'canceled' }]);
    expect(planMails).toEqual([]);
    expect(await db.webhook_events.findUnique({ where: { id } })).toMatchObject({ status: 'processed' });
    expect(await db.ledger_transactions.count({ where: { source_key: { contains: stripeId } } })).toBe(1);
  });

  it('bucht den Erlös aus Pro einmal, ohne Creator und nach Erstattung und Rückbuchung', async () => {
    const p = await pro();
    const invoice = next('in');
    const paid = charge({ amount: 3900 });
    stripe.invoices.set(invoice, invoiceOf(p.id, paid));
    await event('invoice.paid', invoice);
    await event('invoice.paid', invoice);
    /** Alles, was zu dieser Zahlung im Kontobuch steht. */
    const booked = async (...ids: string[]) => {
      const rows = await db.ledger_entries.findMany({
        where: { OR: ids.map((id) => ({ ledger_transactions: { source_key: { contains: id } } })) },
      });
      expect(rows.every((row) => row.creator_id === null)).toBe(true);
      const sum = (account: string) =>
        rows.filter((row) => row.account === account).reduce((n, row) => n + Number(row.amount_minor), 0);
      expect(sum('gross') + sum('platform_fee')).toBe(0);
      return sum('gross');
    };
    expect(await booked(paid.id)).toBe(3900);

    const refund = { stripeId: next('re'), id: null, charge: paid.id, amount: 900 };
    stripe.refunds.set(refund.stripeId, { ...refund, status: 'succeeded' });
    await event('refund.created', refund.stripeId);
    await event('refund.updated', refund.stripeId);
    expect(await booked(paid.id, refund.stripeId)).toBe(3000);
    stripe.refunds.set(refund.stripeId, { ...refund, status: 'failed' });
    await event('refund.failed', refund.stripeId);
    expect(await booked(paid.id, refund.stripeId)).toBe(3900);

    const dispute = next('dp');
    const set = (status: 'needs_response' | 'won', withdrawn: boolean) =>
      stripe.disputes.set(dispute, {
        stripeId: dispute,
        charge: paid.id,
        amount: 3900,
        reason: 'fraudulent',
        status,
        withdrawn,
        fee: 0,
        evidenceDueAt: null,
      });
    set('needs_response', true);
    await event('charge.dispute.created', dispute);
    expect(await booked(paid.id, dispute)).toBe(0);
    set('won', false);
    await event('charge.dispute.closed', dispute);
    await event('charge.dispute.updated', dispute);
    expect(await booked(paid.id, dispute)).toBe(3900);
  });

  it('erkennt den Tarif am Preis und wechselt nach unten erst mit der neuen Zeit', async () => {
    const p = await pro();
    p.set({ priceId: 'plan_premium_CHF_9900' });
    await event('customer.subscription.created', p.id);
    const id = (await p.rows())[0]!.id;
    expect((await mail(planMails[0]!))!.subject).toBe('Du bist jetzt im Premium-Tarif');

    // Vorgemerkt: Bei Stripe steht schon der Preis von Pro.
    await db.creator_plans.update({ where: { id }, data: { pending_plan_code: 'pro' } });
    p.set({ priceId: 'plan_pro_CHF_3900' });
    await event('customer.subscription.updated', p.id);
    expect((await p.rows())[0]).toMatchObject({ plan_code: 'premium', pending_plan_code: 'pro' });

    const periodStart = new Date(START.getTime() + 30 * DAY);
    p.set({ priceId: 'plan_pro_CHF_3900', periodStart, periodEnd: new Date(START.getTime() + 60 * DAY) });
    await event('customer.subscription.updated', p.id);
    const row = (await p.rows())[0]!;
    expect(row).toMatchObject({ plan_code: 'pro', pending_plan_code: null, plan_since: periodStart });
    // Für eine Zahlung von davor gilt weiter die Gebühr von Premium.
    expect(await planAt(db, row, new Date(periodStart.getTime() - 1))).toBe('premium');
    expect(await planAt(db, row, periodStart)).toBe('pro');

    // Im Studio nach oben gewechselt, die Antwort ging verloren.
    p.set({ priceId: 'plan_business_CHF_14900', periodStart, periodEnd: row.current_period_end! });
    await event('customer.subscription.updated', p.id);
    expect((await p.rows())[0]).toMatchObject({ plan_code: 'business' });
  });

  it('wandelt Videos von Premium zuerst um', async () => {
    const p = await pro();
    const media = await db.media_assets.create({
      data: {
        creator_id: p.creator.id,
        uploaded_by: p.owner.id,
        kind: 'video',
        purpose: 'content',
        file_name: 'a.mp4',
        mime_type: 'video/mp4',
        size_bytes: 1,
      },
    });
    expect(await videoPriority(db, media.id)).toBe(2);
    p.set({ priceId: 'plan_premium_CHF_9900' });
    await event('customer.subscription.created', p.id);
    expect(await videoPriority(db, media.id)).toBe(1);
  });

  it('legt für einen nie bezahlten Anlauf nichts an', async () => {
    const p = await pro();
    p.set({ status: 'incomplete' });
    await event('customer.subscription.created', p.id);
    p.set({ status: 'canceled', endedAt: new Date() });
    await event('customer.subscription.deleted', p.id);
    expect(await p.rows()).toEqual([]);
    expect(planMails).toEqual([]);
  });

  it('meldet eine gescheiterte Abbuchung und beendet Pro erst nach der Frist', async () => {
    const p = await pro();
    await event('customer.subscription.created', p.id);
    const report = (err: unknown) => {
      throw err;
    };
    p.set({ status: 'past_due' });
    await event('customer.subscription.updated', p.id);
    await event('customer.subscription.updated', p.id);
    expect(planMails.map((job) => job.change)).toEqual(['started', 'payment_failed']);
    expect((await mail(planMails[1]!))!.text).toContain('/konto/zahlungsarten?waehrung=CHF');
    await endUnpaidPlans({ ...deps, payments }, report);
    expect(stripe.ended).toEqual([]);

    await db.creator_plans.updateMany({
      where: { creator_id: p.creator.id },
      data: { current_period_start: new Date(Date.now() - 8 * DAY) },
    });
    const end = payments.endMembership;
    payments.endMembership = async (id) => {
      await end(id);
      p.set({ status: 'canceled', endedAt: new Date() });
    };
    try {
      await endUnpaidPlans({ ...deps, payments }, report);
    } finally {
      payments.endMembership = end;
    }
    expect(stripe.ended).toEqual([p.id]);
    expect((await p.rows())[0]).toMatchObject({ status: 'canceled', ended_at: expect.any(Date) });
    await event('customer.subscription.deleted', p.id);
    expect(planMails.map((job) => job.change)).toEqual(['started', 'payment_failed', 'ended']);
    expect(await mail(planMails[1]!)).toBeUndefined();
    expect((await mail(planMails[2]!))!.subject).toBe('Dein Pro-Tarif ist zu Ende');
  });

  it('zieht mit einer neuen Zahlungsart und einer neuen Ermächtigung von TWINT um', async () => {
    const p = await pro({ type: 'twint', brand: null, last4: null });
    await event('customer.subscription.created', p.id);
    const setup = next('seti');
    stripe.setups.set(setup, {
      userId: p.owner.id,
      currency: 'CHF',
      method: { ...card, stripeId: next('pm'), type: 'twint' },
    });
    await event('setup_intent.succeeded', setup);
    const method = stripe.setups.get(setup)!.method!.stripeId;
    expect(stripe.moved).toEqual([[p.id, method]]);
    const [row] = await p.rows();
    expect(await db.payment_methods.findUnique({ where: { id: row!.payment_method_id! } })).toMatchObject({
      stripe_payment_method_id: method,
    });
  });
});
