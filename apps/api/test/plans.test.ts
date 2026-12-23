import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { fixtures } from './fixtures';
import { code, createFakeBilling, createHarness, type Harness } from './harness';

let h: Harness;
let stripe = createFakeBilling();
beforeAll(async () => {
  // Jeder Test bekommt ein frisches Stripe hinter demselben Zugang.
  const billing = new Proxy({} as (typeof stripe)['billing'], {
    get: (_, key) => stripe.billing[key as keyof (typeof stripe)['billing']],
  });
  h = await createHarness({ billing });
}, 60_000);
afterAll(() => h?.close());
beforeEach(() => {
  stripe = createFakeBilling();
});

async function creator() {
  const c = await fixtures(h).creator();
  const change = (plan: string) =>
    c.request('POST', '/v1/creators/me/plan', { plan }, { 'idempotency-key': randomUUID() });
  /** Was der Worker nach der Zahlung anlegt. */
  const pro = (data: object = {}) =>
    h.db.creator_plans.create({
      data: {
        creator_id: c.id,
        plan_code: 'pro',
        status: 'active',
        stripe_subscription_id: `sub_${randomUUID()}`,
        current_period_start: new Date(),
        current_period_end: new Date(Date.now() + 30 * 24 * 3600_000),
        ...data,
      },
    });
  return { ...c, change, pro, plan: () => c.get('/creators/me/plan') };
}

describe('Tarife (S-7)', () => {
  it('nennt Preise und Gebühren ohne Anmeldung', async () => {
    const { items } = (await h.browser().request('GET', '/v1/plans')).json();
    const fees = (i: number) =>
      Object.fromEntries(
        items[i].fees.map((f: { item_kind: string; fee_bps: number }) => [f.item_kind, f.fee_bps]),
      );
    expect(items.map((p: { code: string }) => p.code)).toEqual(['standard', 'pro']);
    expect(items[1].monthly_price).toEqual({ amount_minor: 3900, currency: 'CHF' });
    expect(fees(0)).toMatchObject({ subscription: 500, tip: 0 });
    expect(fees(1)).toMatchObject({ subscription: 200, tip: 0 });
  });

  it('beginnt höchstens eine Zahlung und schaltet Pro nicht selbst frei', async () => {
    const c = await creator();
    const first = await c.change('pro');
    expect(first.json()).toMatchObject({ plan: 'standard', client_secret: 'cs_1_secret' });
    expect((await c.change('pro')).json().client_secret).toBe('cs_1_secret');
    expect(stripe.state.checkouts.get('cs_1')).toMatchObject({
      kind: 'recurring',
      reference: { plan_creator_id: c.id },
      currency: 'CHF',
      methods: ['card', 'twint'],
    });
    expect(await c.plan()).toMatchObject({ plan: 'standard', payment_method: null });

    // Zurück von der Bank: abgebrochen, solange die Zahlung offen ist.
    const open = async () => (await c.get('/creators/me/plan?returned=true')).payment_open;
    expect(await open()).toBe(true);
    expect((await c.plan()).payment_open).toBe(false);

    // Bezahlt, aber noch nicht gemeldet.
    stripe.state.checkouts.get('cs_1')!.status = 'complete';
    expect(await open()).toBe(false);
    expect(code(await c.change('pro'))).toEqual([409, 'checkout_in_progress']);
    stripe.state.checkouts.get('cs_1')!.status = 'expired';
    expect((await c.change('pro')).json().client_secret).toBe('cs_2_secret');
    // Wer es sich anders überlegt, schliesst die offene Zahlung.
    expect((await c.change('standard')).json()).toMatchObject({ plan: 'standard', client_secret: null });
    expect(stripe.state.checkouts.get('cs_2')!.status).toBe('expired');
  });

  it('kündigt auf das Ende der bezahlten Zeit und nimmt das zurück', async () => {
    const c = await creator();
    const row = await c.pro();
    const id = row.stripe_subscription_id;
    const end = row.current_period_end!.toISOString();
    expect((await c.change('standard')).json()).toEqual({
      plan: 'standard',
      client_secret: null,
      effective_at: end,
    });
    expect(await c.plan()).toMatchObject({
      plan: 'pro',
      cancel_at_period_end: true,
      current_period_end: end,
    });
    expect((await c.change('pro')).json()).toMatchObject({ plan: 'pro', client_secret: null });
    expect(await c.plan()).toMatchObject({ cancel_at_period_end: false });
    expect(stripe.state.changes).toEqual([
      ['cancel', id, true],
      ['cancel', id, false],
    ]);
    expect((await c.get('/creators/me/plan/invoices')).items).toMatchObject([
      { id: `in_${id}`, total: { amount_minor: 3900, currency: 'CHF' } },
    ]);
  });

  it('beendet Pro sofort, wenn eine Abbuchung offen ist', async () => {
    const c = await creator();
    const row = await c.pro({ status: 'past_due' });
    expect(await c.plan()).toMatchObject({
      payment_failed: true,
      grace_ends_at: new Date(row.current_period_start!.getTime() + 7 * 24 * 3600_000).toISOString(),
    });
    await c.change('standard');
    expect(stripe.state.changes).toEqual([['end', row.stripe_subscription_id]]);
    expect(await c.plan()).toMatchObject({ plan: 'standard', payment_failed: false });
  });

  it('verlangt zweiten Faktor, Einwilligung unter 18 und eine Seite, die nicht gesperrt ist', async () => {
    const c = await creator();
    const birth_date = new Date(Date.now() - 17 * 365 * 24 * 3600_000);
    await h.db.users.update({ where: { id: c.user.id }, data: { birth_date } });
    expect(code(await c.change('pro'))).toEqual([409, 'guardian_consent_required']);
    await h.db.users.update({ where: { id: c.user.id }, data: { birth_date: null } });
    await h.db.creators.update({ where: { id: c.id }, data: { status: 'suspended' } });
    expect(code(await c.change('pro'))).toEqual([403, 'creator_suspended']);
    await h.db.sessions.updateMany({ where: { user_id: c.user.id }, data: { mfa_verified_at: null } });
    expect((await c.change('pro')).statusCode).toBe(403);
    expect(stripe.state.checkouts.size).toBe(0);
  });

  it('hält die Zahlungsart fest und das Löschen des Kontos auf, solange Pro läuft', async () => {
    const c = await creator();
    await h.db.stripe_customers.create({
      data: { user_id: c.user.id, currency: 'CHF', stripe_customer_id: `cus_${randomUUID()}` },
    });
    const method = await h.db.payment_methods.create({
      data: {
        user_id: c.user.id,
        currency: 'CHF',
        type: 'card',
        stripe_payment_method_id: `pm_${randomUUID()}`,
        is_default: true,
      },
    });
    await c.pro({ payment_method_id: method.id });
    expect((await c.plan()).payment_method).toMatchObject({ id: method.id });
    const remove = () => c.request('DELETE', `/v1/me/payment-methods/${method.id}`);
    expect(code(await remove())).toEqual([409, 'payment_method_plan']);
    expect(code(await c.request('POST', '/v1/me/deletion'))).toEqual([409, 'plan_active']);
    expect((await c.get('/me/deletion')).blocked_by).toBe('plan');
    await c.change('standard');
    expect((await c.get('/me/deletion')).blocked_by).toBeNull();
  });
});
