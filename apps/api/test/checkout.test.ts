import { PROOF_HEADER, solveProof } from '@aera/core/proof';
import { randomUUID } from 'node:crypto';
import { hashToken } from '@aera/core/tokens';
import { completeOrder, syncSubscription } from '@aera/db/purchases';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { code, createFakeBilling, createHarness, type Harness } from './harness';

let h: Harness;
const { state: stripe, billing } = createFakeBilling();
beforeAll(async () => {
  h = await createHarness({ billing });
});
afterAll(() => h?.close());

let count = 0;
/** Creator mit eingerichteter Auszahlung, einer Stufe und einem Beitrag zum Einzelpreis. */
async function creator({ payouts = true, limit = null as number | null, model = 'fixed' } = {}) {
  const handle = `kasse${++count}`;
  const owner = await h.db.users.create({ data: { email: `${handle}@example.com` } });
  const { id: creator_id } = await h.db.creators.create({
    data: { owner_user_id: owner.id, handle, name: 'Mira Vale', status: 'published' },
  });
  await h.db.creator_features.createMany({
    data: ['posts', 'memberships', 'shop', 'tips'].map((feature) => ({ creator_id, feature, enabled: true })),
  });
  await h.db.payout_accounts.create({
    data: {
      creator_id,
      stripe_account_id: `acct_${handle}`,
      account_type: 'express',
      country: 'CH',
      payout_currency: 'CHF',
      payouts_enabled: payouts,
    },
  });
  const tier = await h.db.tiers.create({
    data: { creator_id, name: 'Backstage', rank: 1, status: 'published', member_limit: limit },
  });
  const post = await h.db.posts.create({
    data: {
      creator_id,
      type: 'text',
      title: 'Hinter den Kulissen',
      slug: 'kulissen',
      status: 'published',
      published_at: new Date(),
      post_access_rules: { create: { kind: 'purchase' } },
    },
  });
  const price = (data: { tier_id?: string; post_id?: string; amount_minor: number; currency?: string }) =>
    h.db.prices.create({
      data: {
        currency: 'CHF',
        billing_interval: data.tier_id ? 'month' : 'once',
        ...data,
        creator_id,
        model: data.post_id ? model : 'fixed',
      },
    });
  const monthly = await price({ tier_id: tier.id, amount_minor: 800 });
  await price({ post_id: post.id, amount_minor: 450 });
  return { id: creator_id, owner, handle, tier, post, monthly, price };
}
type Creator = Awaited<ReturnType<typeof creator>>;
type Client = Pick<ReturnType<Harness['browser']>, 'request' | 'cookies'>;

const base = (c: Creator) => ({
  creator_id: c.id,
  currency: 'CHF',
  age_confirmed: true,
  withdrawal_waiver: true,
});
const unlock = (c: Creator, more: object = {}) => ({
  ...base(c),
  item: { kind: 'post', id: c.post.id },
  ...more,
});
const join = (c: Creator, more: object = {}) => ({
  ...base(c),
  item: { kind: 'tier', id: c.tier.id, price_id: c.monthly.id },
  ...more,
});
const buy = (client: Client, body: object, key: string = randomUUID()) =>
  client.request('POST', '/v1/checkout', body, { 'idempotency-key': key });
const status = async (client: Client, token: string) =>
  (await client.request('GET', `/v1/checkout/${token}`)).json();
const begin = (id: string, stripeId: string) =>
  h.db.$transaction((tx) =>
    syncSubscription(tx, id, {
      stripeId,
      status: 'active',
      priceId: null,
      periodStart: new Date(),
      periodEnd: new Date(Date.now() + 30 * 24 * 3600 * 1000),
      cancelAtPeriodEnd: false,
      canceledAt: null,
      endedAt: null,
    }),
  );

const newEmail = () => `fan${++count}@example.com`;

describe('Angebot', () => {
  it('übernimmt die Kontosprache für neue und bestehende Stripe-Kunden je Währung', async () => {
    const c = await creator();
    const fan = await h.signIn(newEmail());
    expect((await fan.request('PATCH', '/v1/me', { locale: 'fr' })).statusCode).toBe(200);
    expect((await buy(fan, unlock(c))).statusCode).toBe(201);
    const chf = await h.db.stripe_customers.findFirstOrThrow({ where: { user_id: fan.user.id } });
    expect(stripe.customerLocales.get(chf.stripe_customer_id)).toBe('fr');
    const eur = await h.db.stripe_customers.create({
      data: { user_id: fan.user.id, currency: 'EUR', stripe_customer_id: 'cus_eur_' + randomUUID() },
    });
    expect((await fan.request('PATCH', '/v1/me', { locale: 'nl' })).statusCode).toBe(200);
    expect(stripe.customerLocales.get(chf.stripe_customer_id)).toBe('nl');
    expect(stripe.customerLocales.get(eur.stripe_customer_id)).toBe('nl');
  });

  it('speichert die Sprache auch bei einem Stripe-Ausfall und überträgt sie beim nächsten Speichern', async () => {
    const fan = await h.signIn(newEmail());
    const customer = await h.db.stripe_customers.create({
      data: { user_id: fan.user.id, currency: 'CHF', stripe_customer_id: 'cus_chf_' + randomUUID() },
    });
    const sync = vi.spyOn(billing, 'setCustomerLocale').mockRejectedValueOnce(new Error('offline'));
    try {
      const save = () => fan.request('PATCH', '/v1/me', { locale: 'it' });
      expect((await save()).json().locale).toBe('it');
      expect(stripe.customerLocales.has(customer.stripe_customer_id)).toBe(false);
      expect((await save()).statusCode).toBe(200);
      expect(stripe.customerLocales.get(customer.stripe_customer_id)).toBe('it');
    } finally {
      sync.mockRestore();
    }
  });

  it('nennt Preis, Zahlungsarten und das angemeldete Konto', async () => {
    const c = await creator();
    const guest = await h.browser().request('POST', '/v1/checkout/quote', unlock(c));
    expect(guest.json()).toMatchObject({
      item_label: 'Hinter den Kulissen',
      total: { amount_minor: 450, currency: 'CHF' },
      payment_methods: ['card', 'apple_pay', 'google_pay', 'twint'],
      buyer: null,
      saved_methods: [],
      // Aus, solange keine MWST-Nummer eingetragen ist.
      tax: { amount_minor: 0, currency: 'CHF' },
      tax_rate_bps: null,
    });
    const email = newEmail();
    const fan = await h.signIn(email);
    const signedIn = await fan.request('POST', '/v1/checkout/quote', join(c));
    expect(signedIn.json().buyer).toEqual({ email, age_confirmed: true });
  });

  it('bietet Lastschrift nur für Mitgliedschaften in Euro an', async () => {
    const c = await creator();
    const euro = await c.price({ tier_id: c.tier.id, amount_minor: 700, currency: 'EUR' });
    await c.price({ post_id: c.post.id, amount_minor: 400, currency: 'EUR' });
    const methods = async (body: object) =>
      (await h.browser().request('POST', '/v1/checkout/quote', body)).json().payment_methods;
    const tier = { kind: 'tier', id: c.tier.id, price_id: euro.id };
    expect(await methods({ ...join(c), currency: 'EUR', item: tier })).toEqual([
      'card',
      'apple_pay',
      'google_pay',
      'sepa_debit',
    ]);
    expect(await methods(unlock(c, { currency: 'EUR' }))).toEqual(['card', 'apple_pay', 'google_pay']);
  });

  it('verkauft nichts, solange die Auszahlung fehlt oder die Seite gesperrt ist', async () => {
    const hidden = await creator({ payouts: false });
    expect(code(await buy(h.browser(), unlock(hidden, { email: newEmail() })))).toEqual([
      409,
      'not_for_sale',
    ]);
    const c = await creator();
    await h.db.creators.update({ where: { id: c.id }, data: { status: 'suspended' } });
    expect(code(await buy(h.browser(), unlock(c, { email: newEmail() })))).toEqual([404, 'not_found']);
  });

  it('nimmt keine Preise und Beiträge anderer Creator an', async () => {
    const [a, b] = [await creator(), await creator()];
    const email = newEmail();
    const mixed = [
      { ...unlock(a), email, item: { kind: 'post', id: b.post.id } },
      { ...join(a), email, item: { kind: 'tier', id: a.tier.id, price_id: b.monthly.id } },
    ];
    for (const body of mixed) expect(code(await buy(h.browser(), body))).toEqual([409, 'not_for_sale']);
  });

  it('verkauft Entwürfe, abgelaufene Preise und Beiträge nur für Mitglieder nicht', async () => {
    const c = await creator();
    const denied = async () =>
      expect(code(await buy(h.browser(), unlock(c, { email: newEmail() })))).toEqual([409, 'not_for_sale']);
    await h.db.posts.update({ where: { id: c.post.id }, data: { status: 'draft' } });
    await denied();
    await h.db.posts.update({ where: { id: c.post.id }, data: { status: 'published' } });
    await h.db.post_access_rules.updateMany({ where: { post_id: c.post.id }, data: { kind: 'public' } });
    await denied();
    await h.db.post_access_rules.updateMany({ where: { post_id: c.post.id }, data: { kind: 'purchase' } });
    await h.db
      .$executeRaw`update prices set valid_until = clock_timestamp() where post_id = ${c.post.id}::uuid`;
    await denied();
  });
});

describe('Gastkauf', () => {
  it('legt ein Gastkonto an und schaltet nach der Zahlung in diesem Browser frei', async () => {
    const c = await creator();
    const email = newEmail();
    const fan = h.browser();
    const made = await buy(fan, unlock(c, { email, utm: { utm_source: 'newsletter' } }));
    expect(made.statusCode).toBe(201);
    const { checkout_token, order_id, client_secret } = made.json();
    expect(client_secret).toMatch(/_secret$/);
    const order = await h.db.orders.findUniqueOrThrow({ where: { id: order_id } });
    expect(order).toMatchObject({ status: 'pending', total_minor: 450n, utm: { utm_source: 'newsletter' } });
    expect(order.withdrawal_waiver_at).not.toBeNull();
    const session = stripe.checkouts.get(order.stripe_checkout_session_id!)!;
    expect(session).toMatchObject({
      kind: 'once',
      amount: 450,
      reference: { order_id },
      methods: ['card', 'twint'],
      returnUrl: `https://${c.handle}.aera.example/beitrag/kulissen?kasse=${checkout_token}`,
    });
    expect(await status(fan, checkout_token)).toMatchObject({ status: 'processing', has_access: false });

    await h.db.$transaction((tx) => completeOrder(tx, order_id, new Date()));
    expect(await status(fan, checkout_token)).toEqual({
      status: 'paid',
      kind: 'post',
      has_access: true,
      access_by_email: false,
      target_path: `/c/${c.handle}/beitrag/kulissen`,
      gift_code: null,
      failure_code: null,
    });
    const view = await fan.request('GET', `/v1/creators/${c.handle}/posts?slug=kulissen`);
    expect(view.json().items[0].has_access).toBe(true);
    // Das Token allein öffnet nichts.
    expect(await status(h.browser(), checkout_token)).toMatchObject({
      has_access: false,
      access_by_email: true,
    });
  });

  it('unterscheidet eine abgebrochene Bankbestätigung im Web vom noch ausstehenden Webhook', async () => {
    const c = await creator();
    const fan = await h.signIn(newEmail());
    const { checkout_token, order_id } = (await buy(fan, unlock(c))).json();
    const returned = () => status(fan, checkout_token + '?returned=true');
    expect(await returned()).toMatchObject({ status: 'failed', failure_code: 'canceled', has_access: false });
    const order = await h.db.orders.findUniqueOrThrow({ where: { id: order_id } });
    stripe.checkouts.get(order.stripe_checkout_session_id!)!.status = 'complete';
    expect(await returned()).toMatchObject({ status: 'processing', failure_code: null, has_access: false });
    await h.db.$transaction((tx) => completeOrder(tx, order_id, new Date()));
    expect(await returned()).toMatchObject({ status: 'paid', failure_code: null, has_access: true });
  });

  it('verlangt den aktuellen Zugang des Kaufs und bestätigt weder Erstattung noch Rückbuchung als bezahlt', async () => {
    const c = await creator();
    const fan = await h.signIn(newEmail());
    const { checkout_token, order_id } = (await buy(fan, unlock(c))).json();
    await h.db.$transaction((tx) => completeOrder(tx, order_id, new Date()));
    const where = { id: order_id };
    await h.db.orders.update({ where, data: { status: 'partially_refunded' } });
    expect(await status(fan, checkout_token)).toMatchObject({ status: 'paid', has_access: true });
    for (const state of ['refunded', 'disputed']) {
      await h.db.orders.update({ where, data: { status: state } });
      expect(await status(fan, checkout_token)).toMatchObject({
        status: 'expired',
        has_access: false,
        gift_code: null,
      });
    }
    await h.db.orders.update({ where, data: { status: 'paid' } });
    const grant = { source_type: 'order', source_id: order_id };
    await h.db.entitlements.updateMany({
      where: grant,
      data: { revoked_at: new Date(), revoke_reason: 'manual' },
    });
    expect(await status(fan, checkout_token)).toMatchObject({ status: 'paid', has_access: false });
    await h.db.entitlements.updateMany({
      where: grant,
      data: {
        revoked_at: null,
        revoke_reason: null,
        starts_at: new Date(Date.now() - 60_000),
        ends_at: new Date(Date.now() - 1_000),
      },
    });
    expect((await status(fan, checkout_token)).has_access).toBe(false);
  });

  it('gilt ausserhalb des Gekauften als nicht angemeldet', async () => {
    const c = await creator();
    const fan = h.browser();
    await buy(fan, unlock(c, { email: newEmail() }));
    expect((await fan.request('GET', '/v1/me')).statusCode).toBe(401);
    expect((await fan.request('POST', '/v1/me/passkeys/challenge')).statusCode).toBe(401);
    expect((await fan.request('POST', '/v1/auth/sign-out')).statusCode).toBe(204);
  });

  it('beendet die Sitzungen des Gastes, sobald jemand die Adresse belegt', async () => {
    const c = await creator();
    const email = newEmail();
    const guest = h.browser();
    const { checkout_token, order_id } = (await buy(guest, unlock(c, { email }))).json();
    await h.db.$transaction((tx) => completeOrder(tx, order_id, new Date()));
    const owner = await h.signIn(email);
    expect(await status(owner, checkout_token)).toMatchObject({ has_access: true });
    expect(await status(guest, checkout_token)).toMatchObject({ has_access: false });
  });

  it('gibt bei bekannter E-Mail keinen Zugang im Browser', async () => {
    const c = await creator();
    const email = newEmail();
    const owner = await h.signIn(email);
    const stranger = h.browser();
    const made = await buy(stranger, unlock(c, { email: email.toUpperCase() }));
    expect(made.statusCode).toBe(201);
    expect(stranger.cookies.session).toBeUndefined();
    await h.db.$transaction((tx) => completeOrder(tx, made.json().order_id, new Date()));
    const { checkout_token } = made.json();
    expect(await status(stranger, checkout_token)).toMatchObject({
      has_access: false,
      access_by_email: true,
    });
    expect(await status(owner, checkout_token)).toMatchObject({ has_access: true });
    // Und verrät nicht, was diese Person schon besitzt.
    expect(code(await buy(stranger, unlock(c, { email })))).toEqual([409, 'sign_in_first']);
    expect(code(await buy(owner, unlock(c)))).toEqual([409, 'already_owned']);
  });

  it('verlangt E-Mail, Mindestalter und Zustimmung', async () => {
    const c = await creator();
    const field = async (body: object) => {
      const response = await buy(h.browser(), body);
      expect(response.statusCode).toBe(422);
      return response.json().errors[0].field;
    };
    const email = newEmail();
    expect(await field(unlock(c))).toBe('email');
    expect(await field(unlock(c, { email, age_confirmed: false }))).toBe('age_confirmed');
    expect(await field(unlock(c, { email, withdrawal_waiver: false }))).toBe('withdrawal_waiver');
    expect(await h.db.users.count({ where: { email } })).toBe(0);
  });
});

describe('Lizenzschlüssel', () => {
  it('gibt jedem Kauf einen Schlüssel und verkauft ohne Vorrat nichts', async () => {
    const c = await creator();
    await h.db.creators.update({ where: { id: c.id }, data: { onboarding_completed_at: new Date() } });
    await h.db.pages.create({ data: { creator_id: c.id, kind: 'home' } });
    const seller = await h.signIn(`${c.handle}@example.com`);
    const send = (path: string, body: object) => seller.request('POST', `/v1/products${path}`, body);
    const made = await send('', {
      kind: 'license_key',
      name: 'Plugin',
      prices: [{ currency: 'CHF', model: 'fixed', amount_minor: 1200, billing_interval: 'once' }],
    });
    const { id } = made.json();
    await send(`/${id}/license-keys`, { keys: ['AAA-1'] });
    await seller.request('PATCH', `/v1/products/${id}`, { status: 'published' });

    const start = async () => {
      const fan = h.browser();
      const body = { ...base(c), item: { kind: 'product', id }, email: newEmail() };
      return { fan, response: await buy(fan, body) };
    };
    // Beide beginnen, solange der letzte Schlüssel noch da ist.
    const [first, second] = [await start(), await start()];
    const keys = async (fan: Client) =>
      (await fan.request('GET', '/v1/orders')).json().items.map((o: { items: object[] }) => o.items[0]);
    for (const { response } of [first, second]) {
      await h.db.$transaction((tx) => completeOrder(tx, response.json().order_id, new Date()));
    }
    expect(await keys(first.fan)).toMatchObject([{ label: 'Plugin', license_key: 'AAA-1' }]);
    expect(await keys(second.fan)).toMatchObject([{ license_key: null }]);
    expect(code((await start()).response)).toEqual([409, 'product_sold_out']);

    expect((await send(`/${id}/license-keys`, { keys: ['AAA-2'] })).json()).toMatchObject({ left: 0 });
    expect(await keys(second.fan)).toMatchObject([{ license_key: 'AAA-2' }]);
    // Nach einer Erstattung ist der Zugriff weg und der Schlüssel nicht mehr zu sehen.
    await h.db.entitlements.updateMany({
      where: { source_id: first.response.json().order_id },
      data: { revoked_at: new Date(), revoke_reason: 'refund' },
    });
    expect(await keys(first.fan)).toMatchObject([{ license_key: null }]);
  });
});

describe('Trinkgeld und freie Preiswahl', () => {
  it('nimmt Trinkgeld mit Nachricht an', async () => {
    const c = await creator();
    const item = { kind: 'tip', amount_minor: 700, message: ' Danke! ' };
    const made = await buy(h.browser(), { ...base(c), withdrawal_waiver: false, email: newEmail(), item });
    const [row] = await h.db.order_items.findMany({ where: { order_id: made.json().order_id } });
    expect(row).toMatchObject({ kind: 'tip', amount_minor: 700n, tip_message: 'Danke!' });
    const small = { ...item, amount_minor: 50 };
    expect((await buy(h.browser(), { ...base(c), email: newEmail(), item: small })).statusCode).toBe(422);
  });

  it('hält den Mindestpreis ein und übergeht einen Betrag beim Festpreis', async () => {
    const open = await creator({ model: 'pay_what_you_want' });
    const pay = (c: Creator, amount_minor?: number) =>
      buy(h.browser(), {
        ...unlock(c),
        email: newEmail(),
        item: { kind: 'post', id: c.post.id, amount_minor },
      });
    expect((await pay(open, 449)).json().errors[0]).toMatchObject({
      field: 'amount_minor',
      code: 'too_small',
    });
    expect((await pay(open)).json().errors[0].code).toBe('required');
    expect((await pay(open, 900)).json().total.amount_minor).toBe(900);
    const fixed = await creator();
    expect((await pay(fixed, 1)).json().total.amount_minor).toBe(450);
  });

  it('hält die Höchstgrenze eines Creators ein', async () => {
    const c = await creator();
    await h.db.creators.update({ where: { id: c.id }, data: { max_payment_minor: 1000 } });
    const item = { kind: 'tip', amount_minor: 1001 };
    const made = await buy(h.browser(), { ...base(c), email: newEmail(), item });
    expect(made.json().errors[0]).toMatchObject({ field: 'amount_minor', code: 'too_large' });
  });
});

describe('Mitgliedschaft', () => {
  it('legt den Preis bei Stripe einmal an und verkauft jede Mitgliedschaft nur einmal', async () => {
    const c = await creator();
    const before = stripe.prices;
    const fan = h.browser();
    const first = (await buy(fan, join(c, { email: newEmail() }))).json();
    await buy(h.browser(), join(c, { email: newEmail() }));
    expect(stripe.prices).toBe(before + 1);
    await begin(first.subscription_id, 'sub_' + first.subscription_id);
    expect(await status(fan, first.checkout_token)).toMatchObject({ status: 'paid', has_access: true });
    expect(code(await buy(fan, join(c)))).toEqual([409, 'already_member']);
  });

  it('prüft Zahlung, Stufe und Pause auch bei noch nicht entzogenem Zugang', async () => {
    const c = await creator();
    const fan = await h.signIn(newEmail());
    const { subscription_id, checkout_token } = (await buy(fan, join(c))).json();
    const where = { id: subscription_id };
    await h.db.subscriptions.update({
      where,
      data: { status: 'active', stripe_subscription_id: 'sub_' + subscription_id },
    });
    expect((await status(fan, checkout_token)).has_access).toBe(false);
    await begin(subscription_id, 'sub_' + subscription_id);
    expect(await status(fan, checkout_token)).toMatchObject({ status: 'paid', has_access: true });
    const payment = await h.db.payments.create({
      data: {
        subscription_id,
        creator_id: c.id,
        user_id: fan.user.id,
        status: 'refunded',
        method: 'card',
        currency: 'CHF',
        gross_minor: 800,
        paid_at: new Date(),
      },
    });
    expect(await status(fan, checkout_token)).toMatchObject({ status: 'expired', has_access: false });
    await h.db.payments.update({ where: { id: payment.id }, data: { status: 'disputed' } });
    expect(await status(fan, checkout_token)).toMatchObject({ status: 'expired', has_access: false });
    await h.db.payments.update({ where: { id: payment.id }, data: { status: 'succeeded' } });
    await h.db.subscriptions.update({
      where,
      data: {
        status: 'paused',
        paused_at: new Date(),
        resumes_at: new Date(Date.now() + 86_400_000),
      },
    });
    expect(await status(fan, checkout_token)).toMatchObject({ status: 'expired', has_access: false });
  });

  it('hält das Platzlimit ein, auch bei gleichzeitigen Käufen', async () => {
    const c = await creator({ limit: 2 });
    const results = await Promise.all(
      [1, 2, 3, 4].map(() => buy(h.browser(), join(c, { email: newEmail() }))),
    );
    expect(results.map((r) => r.statusCode).sort()).toEqual([201, 201, 409, 409]);
    expect(code(results.find((r) => r.statusCode === 409)!)).toEqual([409, 'sold_out']);
  });

  it('nutzt eine gespeicherte Zahlungsart ohne neue Eingabe', async () => {
    const c = await creator();
    const fan = await h.signIn(newEmail());
    const other = await h.signIn(newEmail());
    await h.db.stripe_customers.create({
      data: { user_id: fan.user.id, currency: 'CHF', stripe_customer_id: `cus_${fan.user.id}` },
    });
    const twint = await h.db.payment_methods.create({
      data: { user_id: fan.user.id, currency: 'CHF', type: 'twint', stripe_payment_method_id: `pm_${count}` },
    });
    const quote = await fan.request('POST', '/v1/checkout/quote', join(c));
    expect(quote.json().saved_methods).toMatchObject([{ id: twint.id, type: 'twint' }]);
    const body = join(c, { payment_method_id: twint.id });
    expect((await buy(other, body)).json().errors[0].field).toBe('payment_method_id');

    stripe.decline = true;
    expect(code(await buy(fan, body))).toEqual([409, 'saved_method_failed']);
    stripe.decline = false;
    const key = randomUUID();
    const made = (await buy(fan, body, key)).json();
    expect(made).toMatchObject({ client_secret: null, requires_payment: false, uses_saved_method: true });
    expect(stripe.subscriptions.at(-1)).toMatchObject({
      subscriptionId: made.subscription_id,
      customer: `cus_${fan.user.id}`,
      paymentMethod: `pm_${count}`,
    });
    expect((await buy(fan, body, key)).json()).toEqual(made);
  });
});

describe('Wechselrabatt (W-1)', () => {
  /** Mitglied aus dem Patreon-Import mit persönlichem Link und 20 % für drei Monate. */
  async function invite(c: Creator, invite_token: string, more: object = {}) {
    const { id: import_id } = await h.db.imports.create({
      data: { creator_id: c.id, source: 'patreon_csv' },
    });
    const offer = await h.db.offers.create({
      data: {
        creator_id: c.id,
        kind: 'switch_from_patreon',
        tier_id: c.tier.id,
        percent_off: 2000,
        duration_months: 3,
        ...more,
      },
    });
    const member = await h.db.import_members.create({
      data: {
        creator_id: c.id,
        import_id,
        email: newEmail(),
        offer_id: offer.id,
        invite_token_hash: hashToken(invite_token),
      },
    });
    return { offer, member };
  }
  const quote = async (c: Creator, invite_token: string) =>
    (await h.browser().request('POST', '/v1/checkout/quote', join(c, { invite_token }))).json();

  it('gilt für eine Mitgliedschaft und ist danach eingelöst', async () => {
    const c = await creator();
    const { offer, member } = await invite(c, 'wechsel');
    expect(await quote(c, 'wechsel')).toMatchObject({
      total: { amount_minor: 640 },
      discount: { amount_minor: 160 },
      discount_months: 3,
    });
    expect(await quote(c, 'unbekannt')).toMatchObject({ total: { amount_minor: 800 }, discount: null });

    const key = randomUUID();
    const fan = h.browser();
    const body = join(c, { invite_token: 'wechsel', email: newEmail() });
    const first = (await buy(fan, body, key)).json();
    expect(first.total.amount_minor).toBe(640);
    expect((await buy(fan, body, key)).json()).toEqual(first);
    expect(stripe.coupons.at(-1)).toEqual({ offerId: offer.id, percent: 20, months: 3 });
    expect([...stripe.checkouts.values()].at(-1)).toMatchObject({
      coupon: `coupon_${stripe.coupons.length}`,
    });
    // Wer den Link weitergibt, verschafft niemandem einen zweiten Rabatt.
    expect(code(await buy(h.browser(), join(c, { invite_token: 'wechsel', email: newEmail() })))).toEqual([
      409,
      'checkout_in_progress',
    ]);
    // Dieselbe Person darf es nach einem Abbruch nochmals versuchen, mit demselben Gutschein.
    const coupons = stripe.coupons.length;
    const again = (await buy(fan, body)).json();
    expect(again.total.amount_minor).toBe(640);
    expect(stripe.coupons).toHaveLength(coupons);

    await h.db.$transaction((tx) =>
      syncSubscription(tx, again.subscription_id, {
        stripeId: 'sub_wechsel',
        status: 'active',
        priceId: null,
        periodStart: new Date(),
        periodEnd: new Date(Date.now() + 30 * 24 * 3600 * 1000),
        cancelAtPeriodEnd: false,
        canceledAt: null,
        endedAt: null,
      }),
    );
    expect((await h.db.offers.findUniqueOrThrow({ where: { id: offer.id } })).redeemed_at).not.toBeNull();
    expect(await h.db.import_members.findUnique({ where: { id: member.id } })).toMatchObject({
      joined_subscription_id: again.subscription_id,
    });
    expect(await quote(c, 'wechsel')).toMatchObject({ discount: null });
  });

  it('gilt auch aus dem Angebot zur Rückkehr (B-4)', async () => {
    const c = await creator();
    const former = await h.db.users.create({ data: { email: newEmail() } });
    const { id: won_back_from } = await h.db.subscriptions.create({
      data: {
        creator_id: c.id,
        user_id: former.id,
        tier_id: c.tier.id,
        price_id: c.monthly.id,
        currency: 'CHF',
        status: 'canceled',
        ended_at: new Date(),
      },
    });
    const { id } = await h.db.offers.create({
      data: {
        creator_id: c.id,
        user_id: former.id,
        kind: 'win_back',
        percent_off: 5000,
        duration_months: 2,
        won_back_from,
        win_back_days: 30,
        token_hash: hashToken('rueckkehr'),
        expires_at: new Date(Date.now() + 3600_000),
      },
    });
    const look = async () => (await h.browser().request('GET', '/v1/invites/rueckkehr')).json();
    expect(await look()).toMatchObject({
      kind: 'win_back',
      tier: { id: c.tier.id },
      percent_off: 50,
      duration_months: 2,
    });
    expect(await quote(c, 'rueckkehr')).toMatchObject({
      total: { amount_minor: 400 },
      discount: { amount_minor: 400 },
      discount_months: 2,
    });
    // Eine Probezeit gibt es für frühere Mitglieder nicht, auch wenn sie noch nicht angemeldet sind.
    await h.db.tiers.update({ where: { id: c.tier.id }, data: { trial_days: 7 } });
    expect(await quote(c, 'rueckkehr')).toMatchObject({ total: { amount_minor: 400 }, trial: null });
    // Von einer laufenden Aktion und dem Angebot gilt das höhere.
    const sale = { creator_id: c.id, name: 'Winteraktion', ends_at: new Date(Date.now() + 3600_000) };
    await h.db.promo_codes.create({ data: { ...sale, percent_off: 2000 } });
    expect(await quote(c, 'rueckkehr')).toMatchObject({ discount: { amount_minor: 400 }, sale: null });
    await h.db.promo_codes.create({ data: { ...sale, percent_off: 6000, applies_to: 'tier' } });
    expect(await quote(c, 'rueckkehr')).toMatchObject({
      discount: { amount_minor: 480 },
      sale: { name: 'Winteraktion' },
    });
    await h.db.promo_codes.updateMany({ where: { creator_id: c.id }, data: { archived_at: new Date() } });
    await h.db.offers.update({ where: { id }, data: { expires_at: new Date(0) } });
    expect(await quote(c, 'rueckkehr')).toMatchObject({ discount: null });
    expect(await look()).toMatchObject({ kind: 'win_back', percent_off: null });
  });

  it('gilt weder abgelaufen noch für eine andere Stufe oder Seite', async () => {
    const c = await creator();
    await invite(c, 'alt', { expires_at: new Date(0) });
    expect(await quote(c, 'alt')).toMatchObject({ discount: null });
    const other = await creator();
    await invite(other, 'fremd');
    expect(await quote(c, 'fremd')).toMatchObject({ discount: null });
    const tier = await h.db.tiers.create({
      data: { creator_id: other.id, name: 'Crew', rank: 2, status: 'published' },
    });
    const price = await other.price({ tier_id: tier.id, amount_minor: 2000 });
    const crew = { ...other, tier, monthly: price };
    expect(await quote(crew, 'fremd')).toMatchObject({ total: { amount_minor: 2000 }, discount: null });
  });
});

describe('Probezeit (E-10)', () => {
  const trial = async () => {
    const c = await creator();
    await h.db.tiers.update({ where: { id: c.tier.id }, data: { trial_days: 7 } });
    return c;
  };
  const quote = async (client: Client, body: object) =>
    (await client.request('POST', '/v1/checkout/quote', body)).json();

  it('kostet am Anfang nichts und nennt den Betrag danach', async () => {
    const c = await trial();
    const fan = h.browser();
    expect(await quote(fan, join(c))).toMatchObject({
      total: { amount_minor: 0 },
      trial: { days: 7, then: { amount_minor: 800, currency: 'CHF' } },
    });
    const body = join(c, { email: newEmail() });
    const key = randomUUID();
    const made = (await buy(fan, body, key)).json();
    expect(made).toMatchObject({ total: { amount_minor: 0 }, requires_payment: true });
    expect((await buy(fan, body, key)).json()).toEqual(made);
    const row = await h.db.subscriptions.findUniqueOrThrow({ where: { id: made.subscription_id } });
    expect(stripe.checkouts.get(row.stripe_checkout_session_id!)).toMatchObject({ trialDays: 7 });
  });

  it('gilt je Person einmal', async () => {
    const c = await trial();
    const email = newEmail();
    const fan = await h.signIn(email);
    const user = await h.db.users.findUniqueOrThrow({ where: { email } });
    await h.db.subscriptions.create({
      data: {
        creator_id: c.id,
        user_id: user.id,
        tier_id: c.tier.id,
        price_id: c.monthly.id,
        currency: 'CHF',
        status: 'canceled',
        current_period_start: new Date(Date.now() - 1000),
        current_period_end: new Date(),
        ended_at: new Date(),
      },
    });
    expect(await quote(fan, join(c))).toMatchObject({ total: { amount_minor: 800 }, trial: null });
    expect((await buy(fan, join(c))).json().total.amount_minor).toBe(800);
    // Ohne Anmeldung zeigte die Kasse eine Probezeit, die es für dieses Konto nicht mehr gibt.
    expect(code(await buy(h.browser(), join(c, { email })))).toEqual([409, 'sign_in_first']);
  });
});

describe('Rabattcode (E-10)', () => {
  const promo = (c: Creator, more: object = {}) =>
    h.db.promo_codes.create({ data: { creator_id: c.id, code: 'SOMMER', percent_off: 2000, ...more } });
  const quote = (client: Client, body: object) => client.request('POST', '/v1/checkout/quote', body);
  const reason = async (response: ReturnType<typeof buy>) => {
    const { errors, code } = (await response).json();
    return errors ? [errors[0].field, errors[0].code] : code;
  };
  it('verschenkt genau einen Beitrag ohne Zahlung, auch bei paralleler Einlösung', async () => {
    const c = await creator();
    const gift = await promo(c, {
      percent_off: 10000,
      max_redemptions: 1,
      applies_to: 'post',
      post_id: c.post.id,
    });
    const body = unlock(c, { promo_code: 'SOMMER', gift_code_id: gift.id });
    const [a, b] = await Promise.all([h.signIn(newEmail()), h.signIn(newEmail())]);
    expect((await quote(a, body)).json()).toMatchObject({
      gift_code_id: gift.id,
      total: { amount_minor: 0 },
      discount: { amount_minor: 450 },
    });
    expect(await reason(quote(b, join(c, { promo_code: 'SOMMER' })))).toEqual([
      'promo_code',
      'not_applicable',
    ]);
    expect(await reason(buy(a, { ...body, gift_code_id: randomUUID() }))).toEqual(['promo_code', 'expired']);
    expect(await reason(buy(h.browser(), body))).toEqual('sign_in_first');
    const both = await Promise.all([buy(a, body), buy(b, body)]);
    expect(both.map((r) => r.statusCode).sort()).toEqual([201, 422]);
    const order = both.find((r) => r.statusCode === 201)!.json();
    expect(order).toMatchObject({ requires_payment: false, client_secret: null, total: { amount_minor: 0 } });
    expect(await h.db.orders.findUnique({ where: { id: order.order_id } })).toMatchObject({
      status: 'paid',
      discount_minor: 450n,
      total_minor: 0n,
    });
    expect(await h.db.entitlements.count({ where: { source_id: order.order_id } })).toBe(1);
  });

  it('macht einen Beitrag günstiger, je Person einmal', async () => {
    const c = await creator();
    const { id } = await promo(c);
    const fan = h.browser();
    expect((await quote(fan, unlock(c, { promo_code: ' sommer' }))).json()).toMatchObject({
      total: { amount_minor: 360 },
      discount: { amount_minor: 90 },
      discount_months: null,
      promo_code: 'SOMMER',
    });
    const email = newEmail();
    const made = (await buy(fan, unlock(c, { promo_code: 'SOMMER', email }))).json();
    expect(made.total.amount_minor).toBe(360);
    const order = await h.db.orders.findUniqueOrThrow({ where: { id: made.order_id } });
    expect(order).toMatchObject({ total_minor: 360n, discount_minor: 90n, promo_code_id: id });
    expect(stripe.checkouts.get(order.stripe_checkout_session_id!)).toMatchObject({ amount: 360 });
    // Ein abgebrochener Kauf verbraucht den Code nicht.
    const again = (await buy(fan, unlock(c, { promo_code: 'SOMMER' }))).json();
    await h.db.$transaction((tx) => completeOrder(tx, again.order_id, new Date()));

    const tier = join(c, { promo_code: 'SOMMER' });
    expect(await reason(quote(fan, tier))).toEqual(['promo_code', 'already_used']);
    expect(await reason(buy(fan, tier))).toEqual(['promo_code', 'already_used']);
    // Wer die E-Mail nur eintippt, erfährt nichts über das Konto.
    expect(await reason(buy(h.browser(), { ...tier, email }))).toBe('sign_in_first');
  });

  it('gilt für die ersten Monate einer Mitgliedschaft und bei jährlicher Zahlung für die erste Rechnung', async () => {
    const c = await creator();
    await promo(c, { duration_months: 3 });
    const fan = h.browser();
    const body = join(c, { promo_code: 'SOMMER', email: newEmail() });
    const key = randomUUID();
    const made = (await buy(fan, body, key)).json();
    expect(made.total.amount_minor).toBe(640);
    expect((await buy(fan, body, key)).json()).toEqual(made);
    const [offer] = await h.db.offers.findMany({ where: { creator_id: c.id } });
    expect(offer).toMatchObject({ kind: 'promo', redeemed_at: null, duration_months: 3 });
    expect(stripe.coupons.at(-1)).toEqual({ offerId: offer!.id, percent: 20, months: 3 });
    await begin(made.subscription_id, `sub_${made.subscription_id}`);
    expect((await h.db.offers.findUniqueOrThrow({ where: { id: offer!.id } })).redeemed_at).not.toBeNull();

    const yearly = await h.db.prices.create({
      data: {
        creator_id: c.id,
        tier_id: c.tier.id,
        currency: 'CHF',
        billing_interval: 'year',
        amount_minor: 8000,
      },
    });
    const item = { kind: 'tier', id: c.tier.id, price_id: yearly.id };
    const year = { ...body, item, email: newEmail() };
    expect((await quote(h.browser(), year)).json()).toMatchObject({
      total: { amount_minor: 6400 },
      discount_months: null,
    });
    expect((await buy(h.browser(), year)).statusCode).toBe(201);
    expect(stripe.coupons.at(-1)).toMatchObject({ percent: 20, months: 1 });
  });

  it('nennt den Grund, statt zum vollen Preis zu verkaufen', async () => {
    const c = await creator();
    const other = await creator();
    await promo(other, { code: 'FREMD' });
    await promo(c, { code: 'BALD', starts_at: new Date(Date.now() + 60_000) });
    await promo(c, { code: 'VORBEI', starts_at: new Date(0), ends_at: new Date(1000) });
    await promo(c, { code: 'STUFE', applies_to: 'tier', tier_id: c.tier.id });
    await promo(c, { code: 'ENDE', archived_at: new Date() });
    const tried = async (promo_code: string, body = unlock(c)) =>
      (await reason(buy(h.browser(), { ...body, promo_code, email: newEmail() })))[1];
    for (const code of ['FREMD', 'BALD', 'ENDE', 'NIE']) expect(await tried(code)).toBe('unknown');
    expect(await tried('VORBEI')).toBe('expired');
    expect(await tried('STUFE')).toBe('not_applicable');
    const tip = { ...base(c), item: { kind: 'tip', amount_minor: 700 } } as unknown as ReturnType<
      typeof unlock
    >;
    await promo(c);
    expect(await tried('SOMMER', tip)).toBe('not_applicable');
    const open = await creator({ model: 'pay_what_you_want' });
    await promo(open);
    const chosen = unlock(open, { item: { kind: 'post', id: open.post.id, amount_minor: 900 } });
    expect(await tried('SOMMER', chosen)).toBe('not_applicable');
  });

  it('hält die Höchstzahl auch bei gleichzeitigen Käufen ein', async () => {
    const c = await creator();
    await promo(c, { max_redemptions: 2 });
    const start = () => buy(h.browser(), unlock(c, { promo_code: 'SOMMER', email: newEmail() }));
    const answers = await Promise.all([start(), start(), start(), start()]);
    expect(answers.map((a) => a.statusCode).sort()).toEqual([201, 201, 422, 422]);
    expect(await reason(start())).toEqual(['promo_code', 'used_up']);
  });

  it('weicht einem höheren Wechselrabatt', async () => {
    const c = await creator();
    await promo(c);
    const offer = await h.db.offers.create({
      data: { creator_id: c.id, kind: 'switch_from_patreon', percent_off: 5000, duration_months: 2 },
    });
    const { id: import_id } = await h.db.imports.create({
      data: { creator_id: c.id, source: 'patreon_csv' },
    });
    await h.db.import_members.create({
      data: {
        creator_id: c.id,
        import_id,
        email: newEmail(),
        offer_id: offer.id,
        invite_token_hash: hashToken('beides'),
      },
    });
    const both = join(c, { invite_token: 'beides', promo_code: 'SOMMER' });
    expect((await quote(h.browser(), both)).json()).toMatchObject({
      total: { amount_minor: 400 },
      discount_months: 2,
      promo_code: null,
    });
  });
});

describe('Befristete Aktion (E-10)', () => {
  const sale = (c: Creator, more: object = {}) =>
    h.db.promo_codes.create({
      data: {
        creator_id: c.id,
        name: 'Winteraktion',
        percent_off: 2000,
        ends_at: new Date(Date.now() + 3600_000),
        ...more,
      },
    });
  const quote = async (body: object) =>
    (await h.browser().request('POST', '/v1/checkout/quote', body)).json();

  it('gilt ohne Code für alle, bis sie endet oder aufgebraucht ist', async () => {
    const c = await creator();
    const { id } = await sale(c, { max_redemptions: 1 });
    const seen = await quote(unlock(c));
    expect(seen).toMatchObject({
      total: { amount_minor: 360 },
      promo_code: null,
      sale: { name: 'Winteraktion' },
    });
    const start = () => buy(h.browser(), unlock(c, { email: newEmail() }));
    const [first, second] = await Promise.all([start(), start()]);
    // Wer die letzte knapp verpasst, zahlt nicht ungefragt den vollen Preis.
    const lost = [first, second].filter((answer) => answer.statusCode !== 201);
    expect(lost.length).toBeLessThanOrEqual(1);
    for (const answer of lost) expect(code(answer)).toEqual([409, 'sale_over']);
    const orders = await h.db.orders.findMany({ where: { creator_id: c.id, promo_code_id: id } });
    expect(orders).toMatchObject([{ total_minor: 360n, discount_minor: 90n }]);
    expect(await quote(unlock(c))).toMatchObject({ total: { amount_minor: 450 }, sale: null });

    const ended = await creator();
    await sale(ended, { starts_at: new Date(0), ends_at: new Date(1000) });
    await sale(ended, { starts_at: new Date(Date.now() + 60_000) });
    expect(await quote(unlock(ended))).toMatchObject({ total: { amount_minor: 450 }, sale: null });
  });

  it('gilt auch beim zweiten Kauf derselben Person und für die ersten Monate einer Mitgliedschaft', async () => {
    const c = await creator();
    await sale(c, { duration_months: 2 });
    const fan = h.browser();
    const first = (await buy(fan, unlock(c, { email: newEmail() }))).json();
    await h.db.$transaction((tx) => completeOrder(tx, first.order_id, new Date()));
    const joined = (await buy(fan, join(c))).json();
    expect(joined.total.amount_minor).toBe(640);
    expect(stripe.coupons.at(-1)).toMatchObject({ percent: 20, months: 2 });
  });

  it('weicht einem höheren Code und verbraucht einen tieferen nicht', async () => {
    const c = await creator();
    await sale(c);
    for (const [name, percent_off] of [
      ['HOCH', 5000],
      ['TIEF', 1000],
    ] as const)
      await h.db.promo_codes.create({ data: { creator_id: c.id, code: name, percent_off } });
    expect(await quote(unlock(c, { promo_code: 'HOCH' }))).toMatchObject({
      total: { amount_minor: 225 },
      promo_code: 'HOCH',
      sale: null,
    });
    expect(await quote(unlock(c, { promo_code: 'TIEF' }))).toMatchObject({
      total: { amount_minor: 360 },
      promo_code: null,
      sale: { name: 'Winteraktion' },
    });
  });
});

describe('Geschenk-Mitgliedschaft (E-10)', () => {
  const gift = (c: Creator, more: object = {}, rest: object = {}) =>
    ({
      ...base(c),
      withdrawal_waiver: false,
      item: { kind: 'gift', id: c.tier.id, months: 3, ...more },
      ...rest,
    }) as unknown as ReturnType<typeof unlock>;
  /** Bezahltes Geschenk mit seinem Code. */
  async function bought(c: Creator, more: object = {}) {
    const giver = h.browser();
    const made = (await buy(giver, gift(c, more, { email: newEmail() }))).json();
    await h.db.$transaction((tx) => completeOrder(tx, made.order_id, new Date()));
    const { gift_code } = await status(giver, made.checkout_token);
    return { giver, made, code: gift_code as string };
  }
  const redeem = (client: Client, giftCode: string) => client.request('POST', `/v1/gifts/${giftCode}/redeem`);
  const DAYS = 24 * 3600_000;

  it('kostet Monate mal Preis, für ein Jahr höchstens das Jahresabo', async () => {
    const c = await creator();
    const total = async (months: number) =>
      (await h.browser().request('POST', '/v1/checkout/quote', gift(c, { months }))).json();
    expect(await total(3)).toMatchObject({
      total: { amount_minor: 2400 },
      item_label: 'Geschenk: Backstage, 3 Monate',
    });
    expect((await total(12)).total.amount_minor).toBe(9600);
    await h.db.prices.create({
      data: {
        creator_id: c.id,
        tier_id: c.tier.id,
        currency: 'CHF',
        billing_interval: 'year',
        amount_minor: 8000,
      },
    });
    expect((await total(12)).total.amount_minor).toBe(8000);
    // Rabatte gelten für die eigene Mitgliedschaft.
    await h.db.promo_codes.create({ data: { creator_id: c.id, code: 'HALB', percent_off: 5000 } });
    const refused = await h
      .browser()
      .request('POST', '/v1/checkout/quote', gift(c, {}, { promo_code: 'HALB' }));
    expect(refused.json().errors[0].code).toBe('not_applicable');
  });

  it('gibt der beschenkten Person Zugang bis zu einem festen Tag, einmal', async () => {
    const c = await creator();
    const { made, giver, code: giftCode } = await bought(c, { sender_name: 'Lea', message: 'Viel Freude!' });
    expect(giftCode).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    // Wer schenkt, bekommt selbst keinen Zugang.
    expect(await h.db.entitlements.count({ where: { creator_id: c.id } })).toBe(0);
    const seen = await h.browser().request('GET', `/v1/gifts/${giftCode.toLowerCase()}`);
    expect(seen.json()).toMatchObject({
      status: 'open',
      sender_name: 'Lea',
      message: 'Viel Freude!',
      months: 3,
      name: 'Backstage',
      ends_at: null,
    });
    const tom = await h.signIn(newEmail());
    const got = (await redeem(tom, giftCode)).json();
    expect(got).toMatchObject({ status: 'redeemed', mine: true });
    const length = (Date.parse(got.ends_at) - Date.parse(got.starts_at)) / DAYS;
    expect(length).toBeGreaterThan(88);
    expect(length).toBeLessThan(93);
    // Nochmals drücken ändert nichts, und für alle anderen ist es weg.
    expect((await redeem(tom, giftCode)).json().ends_at).toBe(got.ends_at);
    expect(code(await redeem(giver, giftCode))).toEqual([409, 'gift_redeemed']);
    const elsewhere = await h.browser().request('GET', `/v1/gifts/${giftCode}`);
    expect(elsewhere.json()).toMatchObject({ status: 'redeemed', mine: false, ends_at: null });

    const second = await bought(c, { months: 1 });
    expect((await redeem(tom, second.code)).json().starts_at).toBe(got.ends_at);
    const payments = await giver.request('GET', '/v1/me/payments');
    expect(payments.statusCode).toBe(200);
    expect(made.total.amount_minor).toBe(2400);
  });

  it('löst nur Bezahltes ein, nicht auf der eigenen Seite und nicht neben derselben Stufe', async () => {
    const c = await creator();
    const open = (await buy(h.browser(), gift(c, {}, { email: newEmail() }))).json();
    const waiting = await h.db.gifts.findFirstOrThrow({
      where: { order_items: { order_id: open.order_id } },
    });
    const tom = await h.signIn(newEmail());
    expect((await tom.request('GET', `/v1/gifts/${waiting.code}`)).statusCode).toBe(404);
    expect(code(await redeem(tom, waiting.code))).toEqual([409, 'gift_unavailable']);

    const { code: giftCode } = await bought(c);
    expect((await redeem(h.browser(), giftCode)).statusCode).toBe(401);
    expect(code(await redeem(await h.signIn(c.owner.email!), giftCode))).toEqual([409, 'own_page']);
    await h.db.subscriptions.create({
      data: {
        creator_id: c.id,
        user_id: tom.user.id,
        tier_id: c.tier.id,
        price_id: c.monthly.id,
        currency: 'CHF',
        status: 'active',
        stripe_subscription_id: `sub_${randomUUID()}`,
        current_period_start: new Date(),
        current_period_end: new Date(Date.now() + 30 * DAYS),
      },
    });
    expect(code(await redeem(tom, giftCode))).toEqual([409, 'already_member']);
  });

  it('gibt es nicht mit begrenzten Plätzen oder wenn der Creator es nicht will', async () => {
    const limited = await creator({ limit: 5 });
    expect(code(await buy(h.browser(), gift(limited, {}, { email: newEmail() })))).toEqual([
      409,
      'not_for_sale',
    ]);
    const c = await creator();
    await h.db.tiers.update({ where: { id: c.tier.id }, data: { giftable: false } });
    expect(code(await buy(h.browser(), gift(c, {}, { email: newEmail() })))).toEqual([409, 'not_for_sale']);
  });
});

describe('Wiederholung', () => {
  it('beantwortet dieselbe Anfrage zweimal gleich', async () => {
    const c = await creator();
    const fan = h.browser();
    const key = randomUUID();
    const body = unlock(c, { email: newEmail() });
    const first = (await buy(fan, body, key)).json();
    expect((await buy(fan, body, key)).json()).toEqual(first);
    expect(await h.db.orders.count({ where: { creator_id: c.id } })).toBe(1);
  });

  it('schliesst die ältere Zahlung und wartet auf eine laufende', async () => {
    const c = await creator();
    const fan = h.browser();
    const first = (await buy(fan, unlock(c, { email: newEmail() }))).json();
    const second = (await buy(fan, unlock(c))).json();
    expect(await status(fan, first.checkout_token)).toMatchObject({ status: 'expired' });
    const order = await h.db.orders.findUniqueOrThrow({ where: { id: second.order_id } });
    // Bei Stripe bezahlt, das Ereignis ist aber noch unterwegs.
    stripe.checkouts.get(order.stripe_checkout_session_id!)!.status = 'complete';
    expect(code(await buy(fan, unlock(c)))).toEqual([409, 'checkout_in_progress']);
  });

  it('gibt den Kauf frei, wenn Stripe nicht antwortet', async () => {
    const c = await creator();
    const { startCheckout } = billing;
    billing.startCheckout = () => Promise.reject(new Error('Zeit abgelaufen'));
    const email = newEmail();
    expect(
      (
        await h.app.inject({
          method: 'POST',
          url: '/v1/checkout',
          headers: { 'idempotency-key': randomUUID(), [PROOF_HEADER]: await solveProof('/checkout') },
          payload: unlock(c, { email }),
        })
      ).statusCode,
    ).toBe(500);
    billing.startCheckout = startCheckout;
    // Ohne Rechenaufgabe entsteht kein Gastkonto. Wer angemeldet ist, braucht keine.
    const bot = { 'idempotency-key': randomUUID(), [PROOF_HEADER]: undefined };
    const stranger = unlock(c, { email: newEmail() });
    expect(code(await h.browser().request('POST', '/v1/checkout', stranger, bot))).toEqual([
      403,
      'proof_missing',
    ]);
    const other = await creator();
    const known = await h.signIn(newEmail());
    expect((await known.request('POST', '/v1/checkout', unlock(other), bot)).statusCode).toBe(201);
    expect((await buy(h.browser(), unlock(c, { email }))).statusCode).toBe(201);
    const orders = await h.db.orders.findMany({
      where: { creator_id: c.id },
      orderBy: { created_at: 'asc' },
    });
    expect(orders.map((o) => o.status)).toEqual(['failed', 'pending']);
  });
});

describe('Mac-Kasse', () => {
  it('gibt Gastkäufe nur mit eigener E-Mail und der Web-Prüfung frei', async () => {
    const c = await creator();
    const mail = newEmail();
    const visitor = h.browser();
    const quote = (await visitor.request('POST', '/v1/checkout/quote', unlock(c, { email: mail }))).json();
    expect(quote.desktop_guest_checkout).toBe(true);
    expect(quote.desktop_checkout).toBeUndefined();
    const desktop = { ...quote.total, guest: true };
    const body = unlock(c, { email: mail, desktop });
    const key = randomUUID();
    const missing = { 'idempotency-key': key, [PROOF_HEADER]: undefined };
    expect(code(await visitor.request('POST', '/v1/checkout', body, missing))).toEqual([
      403,
      'proof_missing',
    ]);
    expect((await buy(h.browser(), unlock(c, { desktop }))).statusCode).toBe(401);
    expect(
      (await buy(h.browser(), unlock(c, { email: mail, desktop, age_confirmed: false }))).statusCode,
    ).toBe(422);
    const made = await buy(visitor, body, key);
    expect(made.statusCode).toBe(201);
    const paid = made.json();
    expect(paid.checkout_url).toMatch(/^https:\/\/checkout\.stripe\.com\//);
    expect(paid.client_secret).toBeNull();
    expect(code(await h.browser().request('POST', '/v1/checkout', body, missing))).toEqual([
      403,
      'proof_missing',
    ]);
    expect((await buy(h.browser(), body, key)).json()).toEqual(paid);
    await h.db.$transaction((tx) => completeOrder(tx, paid.order_id, new Date()));
    expect((await status(visitor, paid.checkout_token)).has_access).toBe(true);
    expect((await status(h.browser(), paid.checkout_token)).has_access).toBe(false);
    expect((await buy(visitor, body)).statusCode).toBe(401);
  });

  it('trennt den Stripe-Link vom Web-Secret und bestätigt erst nach dem Ereignis', async () => {
    const c = await creator();
    const fan = await h.signIn(newEmail());
    const body = unlock(c, { desktop: { amount_minor: 450, currency: 'CHF' } });
    const key = randomUUID();
    const first = await buy(fan, body, key);
    expect(first.statusCode).toBe(201);
    const payment = first.json();
    expect(payment.client_secret).toBeNull();
    expect(payment.requires_payment).toBe(true);
    expect(payment.checkout_url).toMatch(/^https:\/\/checkout\.stripe\.com\//);
    expect((await buy(fan, body, key)).json()).toEqual(payment);
    expect((await status(fan, payment.checkout_token)).status).toBe('processing');
    const redirect = await fan.request('GET', '/v1/desktop/payment-return');
    expect(redirect.headers.location).toBe('com.ovateo.mac://payment/return');
    expect((await status(fan, payment.checkout_token)).has_access).toBe(false);
    await h.db.$transaction((tx) => completeOrder(tx, payment.order_id, new Date()));
    expect(await status(fan, payment.checkout_token)).toMatchObject({ status: 'paid', has_access: true });
    expect((await status(h.browser(), payment.checkout_token)).has_access).toBe(false);
  });

  it.each(['ios', 'windows'] as const)(
    'bindet den gehosteten Kauf an %s und prüft die Zahlung unabhängig vom Rücksprung',
    async (platform) => {
      const c = await creator();
      const fan = await h.signIn(newEmail());
      const key = randomUUID();
      const body = unlock(c, { desktop: { amount_minor: 450, currency: 'CHF', platform } });
      const first = await buy(fan, body, key);
      expect(first.statusCode).toBe(201);
      const purchase = first.json();
      expect(purchase.client_secret).toBeNull();
      expect(purchase.checkout_url).toContain('https://checkout.stripe.com/');
      expect([...stripe.checkouts.values()].at(-1)?.hosted).toBe(platform);
      expect((await buy(fan, body, key)).json()).toEqual(purchase);
      const back = await fan.request('GET', '/v1/desktop/payment-return?platform=' + platform);
      expect(back.headers['cache-control']).toBe('no-store');
      if (platform === 'ios') {
        expect(back.statusCode).toBe(302);
        expect(back.headers.location).toBe('com.ovateo.members.payment://checkout/return');
      } else {
        expect(back.statusCode).toBe(200);
        expect(back.headers.location).toBeUndefined();
        expect(back.body).toContain('Status');
      }
      expect(await status(fan, purchase.checkout_token)).toMatchObject({
        status: 'processing',
        has_access: false,
      });
      await h.db.$transaction((tx) => completeOrder(tx, purchase.order_id, new Date()));
      expect(await status(fan, purchase.checkout_token)).toMatchObject({ status: 'paid', has_access: true });
    },
  );

  it('weist beliebige Rücksprungadressen zurück', async () => {
    const back = await h
      .browser()
      .request('GET', '/v1/desktop/payment-return?platform=https%3A%2F%2Fexample.com');
    expect(back.statusCode).toBe(400);
    expect(back.headers.location).toBeUndefined();
  });

  it('eröffnet eine Mac-Mitgliedschaft nur für den bestätigten Preis und den angemeldeten Käufer', async () => {
    const c = await creator();
    const buyer = await h.signIn(newEmail());
    const other = await h.signIn(newEmail());
    const key = randomUUID();
    const quote = (await buyer.request('POST', '/v1/checkout/quote', join(c))).json();
    expect(quote.desktop_checkout).toBe(true);
    const body = join(c, { desktop: quote.total });
    const first = (await buy(buyer, body, key)).json();
    const second = (await buy(other, body, key)).json();
    expect(first.checkout_url).toMatch(/^https:\/\/checkout\.stripe\.com\//);
    expect(first.uses_saved_method).toBe(false);
    expect(second.checkout_token).not.toBe(first.checkout_token);
    expect(second.checkout_url).not.toBe(first.checkout_url);
    expect((await status(buyer, first.checkout_token)).has_access).toBe(false);
  });

  it('weist Preisänderungen und nicht angemeldete Desktop-Anfragen zurück', async () => {
    const c = await creator();
    const fan = await h.signIn(newEmail());
    const wrong = { desktop: { amount_minor: 5, currency: 'CHF' } };
    expect((await buy(fan, unlock(c, wrong))).statusCode).toBe(409);
    expect((await buy(fan, join(c, wrong))).statusCode).toBe(409);
    expect((await buy(h.browser(), unlock(c, wrong))).statusCode).toBe(401);
    expect(await h.db.orders.count({ where: { creator_id: c.id } })).toBe(0);
  });

  it.each([true, 'windows'] as const)(
    'liefert für die Einrichtung einer Karte über desktop=%s ausschliesslich den Stripe-Link',
    async (desktop) => {
      const fan = await h.signIn(newEmail());
      const setupCalls = vi.spyOn(billing, 'hostedSetup');
      const setup = await fan.request(
        'POST',
        '/v1/me/payment-methods',
        { currency: 'CHF', type: 'card', desktop },
        { 'idempotency-key': randomUUID() },
      );
      expect(setup.statusCode).toBe(201);
      expect(setup.json().checkout_url).toContain('https://checkout.stripe.com/');
      expect(setup.json().client_secret).toBeUndefined();
      expect(setupCalls).toHaveBeenCalledWith(expect.objectContaining({ client: desktop }));
      setupCalls.mockRestore();
    },
  );
});

describe('Rückkehr zur Creator-Seite nach der Bankbestätigung', () => {
  const start = async (c: Creator, creator_return: string, item: 'tier' | 'post') => {
    const body = item === 'tier' ? join : unlock;
    const result = await buy(h.browser(), body(c, { creator_return, email: newEmail() }));
    expect(result.statusCode, result.body).toBe(201);
    const session = stripe.checkouts.get(result.json().client_secret.replace(/_secret$/, ''))!;
    const target = new URL(session.returnUrl);
    expect(target.origin).toBe(`https://${c.handle}.aera.example`);
    expect(target.searchParams.getAll('kasse')).toEqual([result.json().checkout_token]);
    target.searchParams.delete('kasse');
    return target.pathname + target.search + target.hash;
  };

  it('kehrt bei Mitgliedschaft und Einzelkauf zum offenen Beitrag oder Reiter zurück', async () => {
    const c = await creator();
    const root = '/c/' + c.handle;
    const post = '/beitrag/kulissen?ansicht=feed#kommentare';
    expect(await start(c, root + post, 'tier')).toBe(post);
    expect(await start(c, root + '/neu?ansicht=gallery&cursor=abc', 'post')).toBe(
      '/neu?ansicht=gallery&cursor=abc',
    );
    expect(await start(c, root + '?ansicht=club&kasse=abc&payment_intent=123', 'post')).toBe(
      '/?ansicht=club',
    );
  });

  it('behält bei fremden Zielen die Adresse des gekauften Beitrags', async () => {
    const c = await creator();
    for (const target of ['//example.org', '/c/anders?ansicht=feed', '/c/' + c.handle + '/v1/checkout']) {
      expect(await start(c, target, 'post')).toBe('/beitrag/kulissen');
    }
  });
});
