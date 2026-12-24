import { randomUUID } from 'node:crypto';
import { resumeMemberships } from '@aera/db/memberships';
import { bookPayment, recordPayment, syncSubscription } from '@aera/db/purchases';
import { applyRefund, requestRefund } from '@aera/db/refunds';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { addMonths } from '../src/lib/months';
import { code, createFakeBilling, createHarness, type Harness } from './harness';

let h: Harness;
const { state: stripe, billing } = createFakeBilling();
beforeAll(async () => {
  h = await createHarness({ billing });
});
afterAll(() => h?.close());
beforeEach(() => {
  stripe.changes = [];
  stripe.decline = false;
  stripe.deferred = false;
});

const DAY = 24 * 3600_000;
const whole = (at: number) => new Date(Math.floor(at / 1000) * 1000);

/** Mitglied der mittleren von drei Stufen; bezahlt sind noch 27 Tage. */
async function member(status = 'active') {
  const handle = `m${randomUUID().slice(0, 8)}`;
  const owner = await h.db.users.create({ data: { email: `${handle}@example.com` } });
  const { id: creator_id } = await h.db.creators.create({
    data: { owner_user_id: owner.id, handle, name: 'Mira Vale', status: 'published' },
  });
  await h.db.creator_features.create({ data: { creator_id, feature: 'memberships', enabled: true } });
  const tier = async (name: string, rank: number, month: number) => {
    const row = await h.db.tiers.create({ data: { creator_id, name, rank, status: 'published' } });
    const price = (billing_interval: string, amount_minor: number) =>
      h.db.prices.create({
        data: { creator_id, tier_id: row.id, currency: 'CHF', billing_interval, amount_minor },
      });
    return { id: row.id, month: await price('month', month), year: await price('year', month * 10) };
  };
  const low = await tier('Fan', 1, 500);
  const middle = await tier('Backstage', 2, 1000);
  const high = await tier('VIP', 3, 2000);
  const fan = await h.signIn(`fan-${handle}@example.com`);
  const { id } = await h.db.subscriptions.create({
    data: {
      creator_id,
      user_id: fan.user.id,
      tier_id: middle.id,
      price_id: middle.month.id,
      currency: 'CHF',
      status: 'incomplete',
    },
  });
  const stripeId = `sub_${handle}`;
  const state = {
    stripeId,
    status: status as 'active' | 'past_due',
    periodStart: whole(Date.now() - 3 * DAY),
    periodEnd: whole(Date.now() + 27 * DAY),
    cancelAtPeriodEnd: false,
    canceledAt: null,
    endedAt: null,
    priceId: middle.month.id as string,
  };
  const sync = (more: object = {}) =>
    h.db.$transaction((tx) => syncSubscription(tx, id, Object.assign(state, more)));
  await sync();
  const access = async () => {
    const rows = await h.db.entitlements.findMany({ where: { source_id: id, revoked_at: null } });
    return rows.map((row) => row.resource_id);
  };
  const post = (path: string, body?: object) =>
    fan.request('POST', `/v1/subscriptions/${id}/${path}`, body, { 'idempotency-key': randomUUID() });
  const events = async () =>
    (
      await h.db.subscription_events.findMany({
        where: { subscription_id: id },
        orderBy: { occurred_at: 'asc' },
      })
    ).map((row) => `${row.type} ${row.mrr_delta_minor}`);
  return { id, creator_id, fan, low, middle, high, stripeId, state, sync, access, post, events };
}
const target = (tier: { id: string; month: { id: string }; year: { id: string } }, interval = 'month') => ({
  tier_id: tier.id,
  price_id: interval === 'month' ? tier.month.id : tier.year.id,
});

describe('Ansicht', () => {
  it('zeigt nur eigene Mitgliedschaften', async () => {
    const [m, other] = [await member(), await member()];
    const list = await m.fan.request('GET', '/v1/subscriptions');
    expect(list.json().items).toMatchObject([
      { id: m.id, status: 'active', tier: { name: 'Backstage' }, creator: { name: 'Mira Vale' } },
    ]);
    expect(code(await other.fan.request('GET', `/v1/subscriptions/${m.id}`))).toEqual([404, 'not_found']);
    expect(code(await h.browser().request('GET', '/v1/subscriptions'))).toEqual([401, 'unauthorized']);
  });

  it('zeigt nach zwei bezahlten Monaten, was der Jahrespreis spart (B-6)', async () => {
    const m = await member();
    const offer = async () => (await m.fan.request('GET', `/v1/subscriptions/${m.id}`)).json().annual_offer;
    await h.db.subscriptions.update({
      where: { id: m.id },
      data: { created_at: new Date(Date.now() - 33 * DAY) },
    });
    const pay = () =>
      h.db.payments.create({
        data: {
          creator_id: m.creator_id,
          user_id: m.fan.user.id,
          subscription_id: m.id,
          status: 'succeeded',
          method: 'card',
          currency: 'CHF',
          gross_minor: 1000,
          paid_at: new Date(),
        },
      });
    await pay();
    expect(await offer()).toBeNull();
    expect((await m.fan.request('GET', '/v1/me/notification-prefs')).json().prefs).toContainEqual({
      creator_id: m.creator_id,
      kind: 'offer',
      email_enabled: true,
      push_enabled: true,
    });
    await pay();
    expect(await offer()).toEqual({
      price_id: m.middle.year.id,
      saving: { amount_minor: 2000, currency: 'CHF' },
    });
    expect((await m.post('change', target(m.middle, 'year'))).json().annual_offer).toBeNull();
  });

  it('nennt nach einer gescheiterten Abbuchung das Ende der Karenz', async () => {
    const m = await member('past_due');
    const row = (await m.fan.request('GET', `/v1/subscriptions/${m.id}`)).json();
    expect(new Date(row.grace_ends_at).getTime()).toBe(m.state.periodStart.getTime() + 7 * DAY);
  });
});

describe('Pause', () => {
  it('ruht ohne Zugriff und verschiebt die nächste Abbuchung um die ganze Pause', async () => {
    const m = await member();
    const paused = await m.post('pause', { months: 1 });
    expect(paused.json()).toMatchObject({ status: 'paused' });
    const end = addMonths(m.state.periodEnd, 1);
    expect(stripe.changes).toEqual([['move', m.stripeId, end]]);
    expect(await m.access()).toEqual([]);
    // Das Ereignis von Stripe beendet die Pause nicht.
    await m.sync({ periodStart: whole(Date.now()), periodEnd: end });
    expect((await m.fan.request('GET', `/v1/subscriptions/${m.id}`)).json().status).toBe('paused');
    expect(code(await m.post('pause', { months: 1 }))).toEqual([409, 'membership_paused']);
    expect(code(await m.post('change', target(m.high)))).toEqual([409, 'membership_paused']);

    await resumeMemberships(h.db);
    expect(await m.access()).toEqual([]);
    await h.db.subscriptions.update({
      where: { id: m.id },
      data: { paused_at: new Date(Date.now() - 30 * DAY), resumes_at: new Date(Date.now() - 1000) },
    });
    await resumeMemberships(h.db);
    expect(await m.access()).toEqual([m.middle.id]);
    expect(await m.events()).toEqual(['started 1000', 'paused 0', 'resumed 0']);
  });

  it('endet auf Wunsch früher und zieht die Abbuchung wieder vor', async () => {
    const m = await member();
    await m.post('pause', { months: 3 });
    const resumed = await m.post('resume');
    expect(resumed.json()).toMatchObject({ status: 'active', resumes_at: null });
    // Sofort beendet, darum fast der alte Termin; Monate sind verschieden lang.
    const end = new Date(resumed.json().current_period_end).getTime();
    expect(Math.abs(end - m.state.periodEnd.getTime())).toBeLessThan(4 * DAY);
    expect(await m.access()).toEqual([m.middle.id]);
  });

  it('geht nicht mit offener Zahlung und höchstens drei Monate', async () => {
    const m = await member('past_due');
    expect(code(await m.post('pause', { months: 1 }))).toEqual([409, 'payment_open']);
    expect((await m.post('pause', { months: 4 })).statusCode).toBeGreaterThanOrEqual(400);
    expect(stripe.changes).toEqual([]);
  });

  it('gibt keinen Zugang, wenn die Karenz schon vorbei ist', async () => {
    const m = await member('past_due');
    await m.sync({ periodStart: whole(Date.now() - 8 * DAY) });
    await h.db.entitlements.deleteMany({ where: { source_id: m.id } });
    await m.sync();
    expect(await m.access()).toEqual([]);
  });

  it('zählt Monate wie Stripe', () => {
    const add = (date: string, months: number) => addMonths(new Date(date), months).toISOString();
    expect(add('2027-01-31T10:00:00Z', 1)).toBe('2027-02-28T10:00:00.000Z');
    expect(add('2026-11-30T10:00:00Z', 3)).toBe('2027-02-28T10:00:00.000Z');
    expect(add('2027-03-15T10:00:00Z', 2)).toBe('2027-05-15T10:00:00.000Z');
  });
});

describe('Wechsel', () => {
  it('gilt nach oben sofort und zeigt vorher, was er kostet', async () => {
    const m = await member();
    const preview = await m.post('change-preview', target(m.high));
    expect(preview.json()).toMatchObject({
      due_now: { amount_minor: 350, currency: 'CHF' },
      new_amount: { amount_minor: 2000 },
    });
    expect((await m.post('change', target(m.high))).json().tier.name).toBe('VIP');
    expect(stripe.changes).toEqual([['now', m.stripeId, expect.any(String), false]]);
    expect(await m.access()).toEqual([m.high.id]);
    await m.sync({ priceId: m.high.month.id });
    expect(await m.events()).toEqual(['started 1000', 'upgraded 1000']);
  });

  it('lässt alles beim Alten, wenn die Zahlung scheitert', async () => {
    const m = await member();
    stripe.decline = true;
    expect(code(await m.post('change', target(m.high)))).toEqual([409, 'saved_method_failed']);
    expect(await m.access()).toEqual([m.middle.id]);
  });

  it('gilt nach unten erst nach der bezahlten Zeit und lässt sich zurücknehmen', async () => {
    const m = await member();
    const later = await m.post('change', target(m.low));
    expect(later.json()).toMatchObject({ tier: { name: 'Backstage' }, pending_tier_id: m.low.id });
    expect(later.json()).toMatchObject({
      pending_tier_name: 'Fan',
      pending_price: { id: m.low.month.id, billing_interval: 'month' },
    });
    expect(stripe.changes).toEqual([['later', m.stripeId, expect.any(String), m.state.periodEnd, false]]);
    expect((await m.post('change', target(m.middle))).json()).toMatchObject({
      pending_tier_id: null,
      pending_tier_name: null,
      pending_price: null,
    });
    await m.post('change', target(m.low));
    await m.sync({ priceId: m.low.month.id });
    expect(await m.access()).toEqual([m.middle.id]);
    await m.sync({ periodStart: m.state.periodEnd, periodEnd: addMonths(m.state.periodEnd, 1) });
    expect(await m.access()).toEqual([m.low.id]);
    expect((await m.events()).sort()).toEqual(['downgraded -500', 'renewed 0', 'started 1000']);
  });

  it('wechselt auf das Jahr sofort und nach einer Pause erst später', async () => {
    const m = await member();
    await m.post('change', target(m.middle, 'year'));
    expect(stripe.changes[0]![0]).toBe('now');
    expect(await m.events()).toContain('interval_changed -167');
    stripe.deferred = true;
    const n = await member();
    const preview = (await n.post('change-preview', target(n.high))).json();
    expect(preview.due_now.amount_minor).toBe(0);
    await n.post('change', target(n.high));
    expect(stripe.changes.at(-1)![0]).toBe('later');
  });

  it('nimmt nur geltende Preise dieser Seite', async () => {
    const [m, other] = [await member(), await member()];
    expect(code(await m.post('change', target(other.high)))).toEqual([409, 'not_for_sale']);
    expect(code(await m.post('change', target(m.middle)))).toEqual([409, 'no_change']);
    await h.db.tiers.update({ where: { id: m.high.id }, data: { status: 'archived' } });
    expect(code(await m.post('change', target(m.high)))).toEqual([409, 'not_for_sale']);
  });

  it('übernimmt einen Wechsel, den nur Stripe kennt', async () => {
    const m = await member();
    await m.sync({ priceId: m.high.month.id });
    expect(await m.access()).toEqual([m.high.id]);
  });
});

describe('Kündigung', () => {
  it('gilt auf das Ende der bezahlten Zeit und lässt sich zurückziehen', async () => {
    const m = await member();
    expect((await m.post('cancel', {})).json()).toMatchObject({
      status: 'active',
      cancel_at_period_end: true,
    });
    expect(await m.access()).toEqual([m.middle.id]);
    expect(code(await m.post('pause', { months: 1 }))).toEqual([409, 'cancel_scheduled']);
    expect((await m.post('resume')).json().cancel_at_period_end).toBe(false);
    expect(stripe.changes).toEqual([
      ['cancel', m.stripeId, true],
      ['cancel', m.stripeId, false],
    ]);
    expect(await m.events()).toEqual(['started 1000', 'cancel_scheduled 0', 'cancel_reverted 0']);
  });

  it('endet mit offener Zahlung sofort', async () => {
    const m = await member('past_due');
    expect((await m.post('cancel', {})).json().status).toBe('canceled');
    expect(stripe.changes).toEqual([['end', m.stripeId]]);
    expect(await m.access()).toEqual([]);
    expect(code(await m.post('resume'))).toEqual([409, 'membership_ended']);
  });

  it('fragt nach dem Grund und bietet Passendes an', async () => {
    const m = await member();
    const cheap = (await m.post('cancel-reason', { reason: 'too_expensive' })).json();
    expect(cheap).toMatchObject({ kind: 'lower_tier', tier_id: m.low.id, price_id: m.low.month.id });
    expect((await m.post('cancel-reason', { reason: 'technical' })).json().kind).toBeNull();
    const away = (await m.post('cancel-reason', { reason: 'temporary', comment: 'Ferien' })).json();
    expect(away).toMatchObject({ kind: 'pause', duration_months: 1 });
    expect((await m.post('accept-offer', { feedback_id: away.feedback_id })).json().status).toBe('paused');
    expect((await m.post('accept-offer', { feedback_id: away.feedback_id })).statusCode).toBe(200);
    expect(code(await m.post('accept-offer', { feedback_id: cheap.feedback_id }))).toEqual([
      409,
      'offer_expired',
    ]);
    expect(await m.events()).toContain('retention_accepted 0');
  });

  describe('persönlicher Rabatt', () => {
    const setup = async (percent = 20, months = 3) => {
      const m = await member();
      await h.db.creators.update({
        where: { id: m.creator_id },
        data: { retention_percent_off: percent * 100, retention_months: months },
      });
      const ask = async () => (await m.post('cancel-reason', { reason: 'too_expensive' })).json();
      const accept = (feedback_id: string) => m.post('accept-offer', { feedback_id });
      return { ...m, ask, accept };
    };

    it('kommt bei «zu teuer» zuerst und gilt ab der nächsten Abbuchung', async () => {
      const m = await setup();
      expect((await m.post('cancel-reason', { reason: 'temporary' })).json().kind).toBe('pause');
      const offer = await m.ask();
      expect(offer).toMatchObject({ kind: 'discount', percent_off: 20, duration_months: 3, price_id: null });
      const coupons = stripe.coupons.length;
      const taken = await m.accept(offer.feedback_id);
      expect(taken.json()).toMatchObject({ status: 'active', discount: { percent_off: 20 } });
      expect(new Date(taken.json().discount.ends_at).getTime()).toBeCloseTo(
        addMonths(new Date(), 3).getTime(),
        -5,
      );
      expect((await m.accept(offer.feedback_id)).statusCode).toBe(200);
      expect(stripe.coupons.slice(coupons)).toEqual([{ offerId: offer.offer_id, percent: 20, months: 3 }]);
      expect(stripe.changes).toEqual([['coupon', m.stripeId, `coupon_${stripe.coupons.length}`]]);
      expect(await m.events()).toContain('retention_accepted 0');
      // Wer gleich nochmals kündigt, bekommt keinen zweiten.
      expect((await m.ask()).kind).toBe('lower_tier');
    });

    it('bleibt so, wie er gezeigt wurde, aber nur einen Tag', async () => {
      const m = await setup();
      const [first, second] = [await m.ask(), await m.ask()];
      await h.db.creators.update({
        where: { id: m.creator_id },
        data: { retention_percent_off: null, retention_months: null },
      });
      await h.db.offers.update({ where: { id: first.offer_id }, data: { expires_at: new Date() } });
      expect(code(await m.accept(first.feedback_id))).toEqual([409, 'offer_expired']);
      expect((await m.accept(second.feedback_id)).json().discount.percent_off).toBe(20);
      expect((await m.ask()).kind).toBe('lower_tier');
    });

    it('gibt es höchstens einmal in zwölf Monaten und nicht zu einem laufenden Rabatt', async () => {
      const m = await setup();
      const { offer_id, feedback_id } = await m.ask();
      await m.accept(feedback_id);
      const redeemed = (months: number, kind = 'retention') =>
        h.db.offers.update({
          where: { id: offer_id },
          data: { kind, redeemed_at: addMonths(new Date(), -months) },
        });
      await redeemed(11);
      expect((await m.ask()).kind).toBe('lower_tier');
      await redeemed(13);
      expect((await m.ask()).kind).toBe('discount');
      await redeemed(1, 'switch_from_patreon');
      expect((await m.ask()).kind).toBe('lower_tier');
    });

    it('fehlt, wenn die nächste Abbuchung zu weit weg oder ein Wechsel vorgemerkt ist', async () => {
      const m = await setup();
      await m.post('change', target(m.low));
      expect((await m.ask()).kind).toBe('annual');
      const n = await setup();
      await n.post('pause', { months: 2 });
      await n.post('resume');
      await h.db.subscriptions.update({
        where: { id: n.id },
        data: { current_period_end: addMonths(new Date(), 2) },
      });
      expect((await n.ask()).kind).toBe('lower_tier');
    });

    it('endet mit dem Wechsel auf jährliche Zahlung', async () => {
      const m = await setup();
      await m.accept((await m.ask()).feedback_id);
      expect((await m.post('change', target(m.middle, 'year'))).json().discount).toBeNull();
      expect(stripe.changes.at(-1)).toEqual(['now', m.stripeId, expect.any(String), true]);
    });
  });

  it('bietet nur eine tiefere Stufe an, auf der noch Platz ist', async () => {
    const m = await member();
    await h.db.tiers.update({ where: { id: m.low.id }, data: { member_limit: 1 } });
    const other = await h.db.users.create({ data: { email: `${randomUUID()}@example.com` } });
    await h.db.subscriptions.create({
      data: {
        creator_id: m.creator_id,
        user_id: other.id,
        tier_id: m.low.id,
        price_id: m.low.month.id,
        currency: 'CHF',
        status: 'incomplete',
      },
    });
    const ask = async () => (await m.post('cancel-reason', { reason: 'too_expensive' })).json().kind;
    expect(await ask()).toBe('annual');
    await h.db.creator_features.updateMany({
      where: { creator_id: m.creator_id },
      data: { enabled: false },
    });
    expect(await ask()).toBeNull();
  });

  it('bietet ohne tiefere Stufe das Jahr an', async () => {
    const m = await member();
    await h.db.tiers.update({ where: { id: m.low.id }, data: { status: 'archived' } });
    const offer = (await m.post('cancel-reason', { reason: 'too_expensive' })).json();
    expect(offer).toMatchObject({ kind: 'annual', price_id: m.middle.year.id });
    expect(
      (await m.post('accept-offer', { feedback_id: offer.feedback_id })).json().price.billing_interval,
    ).toBe('year');
  });
});

it('versucht eine offene Abbuchung nochmals', async () => {
  const m = await member('past_due');
  expect((await m.post('retry-payment')).statusCode).toBe(200);
  expect(stripe.changes).toEqual([['retry', m.stripeId]]);
  stripe.decline = true;
  expect(code(await m.post('retry-payment'))).toEqual([409, 'saved_method_failed']);
  expect(code(await (await member()).post('retry-payment'))).toEqual([409, 'nothing_open']);
});

it('listet Zahlungen und gibt Belege als PDF heraus, nur der eigenen Person', async () => {
  const m = await member();
  const payment = await recordPayment(h.db, {
    creatorId: m.creator_id,
    userId: m.fan.user.id,
    for: { subscriptionId: m.id },
    method: 'twint',
    currency: 'CHF',
    gross: 1000,
    tax: 75,
    vat: { country: 'CH', rateBps: 810, number: 'CHE-123.456.789 MWST' },
    chargeId: `ch_${randomUUID()}`,
    paidAt: new Date(),
  });
  await bookPayment(h.db, payment.id, { processingFee: 59, settlementCurrency: 'CHF', settlementRate: 1 });
  const list = (await m.fan.request('GET', '/v1/me/payments')).json();
  expect(list.items).toMatchObject([
    { id: payment.id, label: 'Backstage', method: 'twint', receipt_number: payment.receipt_number },
  ]);
  // Der Beleg nennt die bezahlte Stufe, auch nach einem Wechsel oder einem neuen Namen.
  const { tier_id } = await h.db.subscriptions.findUniqueOrThrow({ where: { id: m.id } });
  await h.db.tiers.update({ where: { id: tier_id }, data: { name: 'Neuer Name' } });
  const later = (await m.fan.request('GET', '/v1/me/payments')).json();
  expect(later.items).toMatchObject([{ id: payment.id, label: 'Backstage' }]);
  const refund = await requestRefund(h.db, { paymentId: payment.id, reason: 'requested', amount: 200 });
  await applyRefund(h.db, refund.id, { stripeId: `re_${refund.id}`, status: 'succeeded' });
  const receipt = await m.fan.request('GET', `/v1/me/payments/${payment.id}/receipt`);
  expect(receipt.headers['content-type']).toBe('application/pdf');
  expect(receipt.rawPayload.subarray(0, 5).toString()).toBe('%PDF-');
  if (process.env.RECEIPT_FILE) {
    const { writeFile } = await import('node:fs/promises');
    await writeFile(process.env.RECEIPT_FILE, receipt.rawPayload);
  }
  const other = await member();
  expect(code(await other.fan.request('GET', `/v1/me/payments/${payment.id}/receipt`))).toEqual([
    404,
    'not_found',
  ]);
  expect((await m.fan.request('GET', '/v1/orders')).json().items).toEqual([]);
});

it('hinterlegt, wechselt und entfernt Zahlungsarten', async () => {
  const m = await member();
  const { id: user_id } = m.fan.user;
  const key = () => ({ 'idempotency-key': randomUUID() });
  const add = (currency: string, type: string) =>
    m.fan.request('POST', '/v1/me/payment-methods', { currency, type }, key());
  expect(code(await add('EUR', 'twint'))).toEqual([422, 'invalid_input']);
  const started = await add('CHF', 'twint');
  expect([started.statusCode, started.json().currency]).toEqual([201, 'CHF']);
  expect(stripe.changes).toEqual([['setup', expect.stringMatching(/^cus_/), 'twint']]);

  const card = (last4: string, is_default = false) =>
    h.db.payment_methods.create({
      data: {
        user_id,
        currency: 'CHF',
        type: 'card',
        brand: 'visa',
        last4,
        exp_month: 4,
        exp_year: 2030,
        stripe_payment_method_id: `pm_${randomUUID()}`,
        is_default,
      },
    });
  const old = await card('4242', true);
  const twin = await card('4242');
  const fresh = await card('1881');
  await h.db.subscriptions.update({ where: { id: m.id }, data: { payment_method_id: twin.id } });
  const list = async () => (await m.fan.request('GET', '/v1/me/payment-methods')).json().items;
  // Dieselbe Karte steht nur einmal da.
  expect(await list()).toMatchObject([
    { id: old.id, is_default: true },
    { id: fresh.id, is_default: false },
  ]);

  const path = (id: string) => `/v1/me/payment-methods/${id}`;
  expect(code(await m.fan.request('DELETE', path(old.id)))).toEqual([409, 'payment_method_in_use']);
  stripe.changes = [];
  const use = (id: string, client = m.fan) => client.request('PATCH', path(id), { is_default: true }, key());
  expect((await use(fresh.id)).json()).toMatchObject({ id: fresh.id, is_default: true });
  expect(stripe.changes).toEqual([['method', m.stripeId, fresh.stripe_payment_method_id]]);
  const row = () => h.db.subscriptions.findUniqueOrThrow({ where: { id: m.id } });
  expect((await row()).payment_method_id).toBe(fresh.id);

  // Eine offene Abbuchung läuft mit der neuen Zahlungsart nochmals.
  await m.sync({ status: 'past_due' });
  await h.db.subscriptions.update({ where: { id: m.id }, data: { status: 'past_due' } });
  stripe.changes = [];
  expect((await use(old.id)).statusCode).toBe(200);
  expect(stripe.changes.at(-1)).toEqual(['retry', m.stripeId]);
  stripe.decline = true;
  expect(code(await use(fresh.id))).toEqual([409, 'saved_method_failed']);
  expect((await row()).payment_method_id).toBe(fresh.id);

  stripe.changes = [];
  expect((await m.fan.request('DELETE', path(old.id))).statusCode).toBe(204);
  expect(stripe.changes.map(([, id]) => id).sort()).toEqual(
    [old, twin].map((r) => r.stripe_payment_method_id).sort(),
  );
  expect(await list()).toMatchObject([{ id: fresh.id }]);
  const other = await h.signIn(`fremd-${randomUUID().slice(0, 8)}@example.com`);
  expect(code(await use(fresh.id, other))).toEqual([404, 'not_found']);
  expect(code(await other.request('DELETE', path(fresh.id)))).toEqual([404, 'not_found']);
});
