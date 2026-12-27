import { defaults } from '@aera/core/ecosystem';
import { wire } from './direct';
import { randomUUID } from 'node:crypto';
import { bookPayment, completeOrder, recordPayment } from '@aera/db/purchases';
import { deliverPrepared, discardPrepared } from '@aera/db/inbox';
import { applyRefund } from '@aera/db/refunds';
import { expireRequests, requestsDueSoon } from '@aera/db/requests';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { code, createFakeBilling, createHarness, ORIGIN, type Harness } from './harness';

let h: Harness;
const { state: stripe, billing } = createFakeBilling();
beforeAll(async () => {
  h = await createHarness({ billing });
});
afterAll(() => h?.close());

let count = 0;
type Client = Awaited<ReturnType<Harness['signIn']>>;
const fan = () => h.signIn(`wunsch-fan${++count}@example.com`);
const fail = (err: unknown) => {
  throw err;
};

async function creator({ birth = '1996-03-14', payouts = true } = {}) {
  const handle = `wunsch${++count}`;
  const client = await h.signIn(`${handle}@example.com`);
  await h.db.users.update({ where: { id: client.user.id }, data: { birth_date: new Date(birth) } });
  const { id } = await h.db.creators.create({
    data: {
      owner_user_id: client.user.id,
      handle,
      name: 'Mira Vale',
      status: 'published',
      onboarding_completed_at: new Date(),
      themes: { create: {} },
      pages: { create: { kind: 'home' } },
      creator_features: { create: { feature: 'inbox', enabled: true } },
      payout_accounts: {
        create: {
          stripe_account_id: `acct_${handle}`,
          account_type: 'express',
          country: 'CH',
          payout_currency: 'CHF',
          payouts_enabled: payouts,
        },
      },
    },
  });
  return { ...client, id, handle };
}
type Creator = Awaited<ReturnType<typeof creator>>;

const video = {
  kind: 'video',
  title: 'Persönliches Video',
  description: 'Bis zu zwei Minuten',
  delivery_days: 10,
  fields: [
    { id: 'wer', label: 'Für wen?', type: 'short', required: true },
    { id: 'link', label: 'Ein Link', type: 'link', required: false },
  ],
  prices: [{ currency: 'CHF', amount_minor: 4000 }],
  published: true,
};
const offer = async (c: Creator, more: object = {}) =>
  (await c.request('POST', '/v1/request-types', { ...video, ...more })).json();

const buy = (client: Pick<Client, 'request'>, c: Creator, id: string, answers: object = { wer: 'Lea' }) =>
  client.request(
    'POST',
    '/v1/checkout',
    {
      creator_id: c.id,
      item: { kind: 'request', id, answers },
      currency: 'CHF',
      age_confirmed: true,
      withdrawal_waiver: true,
    },
    { 'idempotency-key': randomUUID() },
  );
/** Was der Worker nach der Zahlung festhält. */
const pay = (orderId: string) =>
  h.db.$transaction(async (tx) => {
    const order = await completeOrder(tx, orderId, new Date());
    const payment = await recordPayment(tx, {
      creatorId: order!.creator_id,
      userId: order!.user_id,
      for: { orderId },
      method: 'card',
      currency: 'CHF',
      gross: Number(order!.total_minor),
      tax: 0,
      chargeId: `ch_${orderId}`,
      paidAt: new Date(),
    });
    await bookPayment(tx, payment.id, { processingFee: 146, settlementCurrency: 'CHF', settlementRate: 1 });
    return payment;
  });
const list = async (client: Client, query: string) =>
  (await client.request('GET', `/v1/requests?${query}`)).json().items;

/** Bezahlte Anfrage samt beiden Seiten. */
async function bought(more: object = {}) {
  const [c, f] = [await creator(), await fan()];
  const type = await offer(c, more);
  const made = await buy(f, c, type.id);
  expect(made.statusCode).toBe(201);
  const payment = await pay(made.json().order_id);
  const [request] = await list(f, 'as=fan');
  const path = `/v1/requests/${request.id}`;
  const transfer = () => h.db.transfers.findFirstOrThrow({ where: { payment_id: payment.id } });
  const refund = () => h.db.refunds.findFirst({ where: { payment_id: payment.id } });
  return { c, f, type, request, path, payment, transfer, refund };
}
/** Hochgeladenes Video, das noch umgewandelt wird. */
const uploading = async (c: Creator) =>
  (
    await h.db.media_assets.create({
      data: {
        creator_id: c.id,
        uploaded_by: c.user.id,
        kind: 'video',
        purpose: 'message',
        status: 'processing',
        file_name: 'gruss.mov',
        mime_type: 'video/quicktime',
        size_bytes: 10,
        storage_key: `uploads/${randomUUID()}`,
      },
    })
  ).id;

describe('Angebote (D-6)', () => {
  it('legt sie an, ändert und löscht sie und zeigt nur veröffentlichte', async () => {
    const c = await creator();
    const draft = await offer(c, { published: false, prices: [] });
    expect(draft).toMatchObject({ status: 'draft', prices: [], delivery_days: 10 });
    const page = async () => (await h.browser().request('GET', `/v1/creators/${c.handle}`)).json();
    expect((await page()).request_offers).toEqual([]);
    const path = `/v1/request-types/${draft.id}`;
    expect(code(await c.request('PUT', path, { ...video, prices: [] }))).toEqual([422, 'invalid_input']);
    expect((await c.request('PUT', path, video)).json()).toMatchObject({
      status: 'published',
      prices: [{ currency: 'CHF', amount_minor: 4000 }],
    });
    expect((await page()).request_offers).toMatchObject([{ id: draft.id, title: 'Persönliches Video' }]);
    expect((await c.request('DELETE', path)).statusCode).toBe(204);
    expect((await c.request('GET', '/v1/request-types')).json()).toEqual({ items: [] });
    expect(await h.db.request_types.count({ where: { id: draft.id } })).toBe(0);
  });

  it('gibt es weder unter 18 noch ohne Auszahlung', async () => {
    const young = await creator({ birth: `${new Date().getUTCFullYear() - 17}-01-01` });
    expect(code(await young.request('POST', '/v1/request-types', video))).toEqual([403, 'age_restricted']);
    const unpaid = await creator({ payouts: false });
    expect(code(await unpaid.request('POST', '/v1/request-types', video))).toEqual([409, 'payout_missing']);
  });
});

it('zeigt nur gewählte Pakete und übernimmt bezahlte Briefings ins Studio', async () => {
  const c = await creator(),
    f = await fan(),
    other = await creator();
  const chosen = await offer(c, { title: 'Gesponserter Beitrag', kind: 'other' });
  const hidden = await offer(c, { title: 'Persönliche Grüsse' });
  const foreign = await offer(other);
  const setup = (id: string) =>
    c.request('PUT', '/v1/ecosystem/setup', {
      ...defaults,
      listed: true,
      pitch: 'Kurzfilme',
      package_ids: [id],
    });
  expect((await setup(foreign.id)).statusCode).toBe(404);
  expect((await setup(chosen.id)).statusCode).toBe(200);
  const kit = await f.request('GET', '/v1/sponsoring/kit?handle=' + c.handle);
  expect(kit.json().packages).toMatchObject([{ id: chosen.id, title: chosen.title, prices: video.prices }]);
  expect(kit.body).not.toContain(hidden.id);
  const jobs = async () => (await c.request('GET', '/v1/ecosystem/studio')).json().jobs;
  const purchase = await buy(f, c, chosen.id);
  expect(await jobs()).toEqual([]);
  await pay(purchase.json().order_id);
  expect(await jobs()).toMatchObject([{ title: 'Gesponserter Beitrag', status: 'open' }]);
});

describe('Kauf', () => {
  it('prüft Formular, Konto und Sperre', async () => {
    const [c, f] = [await creator(), await fan()];
    const { id } = await offer(c);
    expect((await buy(f, c, id, {})).json().errors).toMatchObject([{ field: 'item.answers.wer' }]);
    expect(code(await buy(f, c, id, { wer: 'Lea', link: 'javascript:alert(1)' }))).toEqual([
      422,
      'invalid_input',
    ]);
    expect(code(await buy(h.browser(), c, id))).toEqual([401, 'unauthorized']);
    expect(code(await buy(c, c, id))).toEqual([409, 'own_page']);
    expect(code(await buy(f, c, (await offer(c, { published: false })).id))).toEqual([409, 'not_for_sale']);
    await h.db.conversations.create({
      data: { creator_id: c.id, user_id: f.user.id, blocked_at: new Date() },
    });
    expect(code(await buy(f, c, id))).toEqual([409, 'not_for_sale']);
  });

  it('gilt erst nach der Zahlung und hält Fragen und Preis von damals fest', async () => {
    const [c, f] = [await creator(), await fan()];
    const type = await offer(c);
    const made = await buy(f, c, type.id, { wer: ' Lea ', link: 'example.com/song' });
    expect([...stripe.checkouts.values()].at(-1)).toMatchObject({
      label: 'Persönliches Video, Mira Vale',
      amount: 4000,
      returnUrl: `${ORIGIN}/anfragen/neu/${c.handle}/${type.id}?kasse=${made.json().checkout_token}`,
    });
    expect(await list(c, 'as=creator')).toEqual([]);
    expect(await list(f, 'as=fan&state=done')).toEqual([]);
    const payment = await pay(made.json().order_id);
    expect(payment.item_name).toBe('Persönliches Video');
    await c.request('PUT', `/v1/request-types/${type.id}`, { ...video, title: 'Neu', delivery_days: 1 });
    const [mine] = await list(f, 'as=fan');
    expect(mine).toMatchObject({
      title: 'Persönliches Video',
      status: 'open',
      fan: null,
      answers: [
        { label: 'Für wen?', type: 'short', value: 'Lea' },
        { label: 'Ein Link', type: 'link', value: 'https://example.com/song' },
      ],
      price: { amount_minor: 4000, currency: 'CHF' },
    });
    const days = (at: string) => (Date.parse(at) - Date.now()) / (24 * 3600_000);
    expect(days(mine.decide_by)).toBeCloseTo(7, 1);
    expect(days(mine.due_at)).toBeCloseTo(10, 1);
    expect((await list(c, 'as=creator'))[0].fan.user_id).toBe(f.user.id);
    expect((await c.request('GET', '/v1/studio/home')).json().tasks).toMatchObject([
      { kind: 'request_due', title: 'Eine Wunsch-Anfrage erledigen', due_at: mine.decide_by },
    ]);
    expect((await f.request('GET', '/v1/orders')).json().items[0].items[0].label).toBe('Persönliches Video');
    // Gekaufte Angebote verschwinden nur für neue Fans.
    expect((await c.request('DELETE', `/v1/request-types/${type.id}`)).statusCode).toBe(204);
    expect(await list(f, 'as=fan')).toHaveLength(1);
    // Fremde sehen nichts davon.
    expect((await (await fan()).request('GET', `/v1/requests/${mine.id}`)).statusCode).toBe(404);
  });
});

describe('Ablauf', () => {
  it('gibt das Geld mit der Lieferung frei', async () => {
    const { c, f, request, path, transfer, refund } = await bought();
    expect((await transfer()).status).toBe('awaiting_delivery');
    const talk = `/v1/conversations/${request.conversation_id}/messages`;
    expect((await f.request('POST', `${path}/accept`)).statusCode).toBe(404);
    // Der Creator will hier sonst nur Mitglieder hören.
    await c.request('PUT', '/v1/inbox/settings', {
      who_can_write: 'nobody',
      paid_messages_enabled: false,
      reply_deadline_days: 7,
      prices: [],
    });
    expect(
      (await f.request('POST', talk, await wire(h, f, request.conversation_id, 'Noch etwas'))).statusCode,
    ).toBe(403);
    expect((await c.request('POST', `${path}/accept`)).json().status).toBe('accepted');
    expect(h.jobs.at(-1)).toEqual(['request_accepted', request.id]);
    expect(
      (await f.request('POST', talk, await wire(h, f, request.conversation_id, 'Noch etwas'))).statusCode,
    ).toBe(201);
    // Nach der Zusage gibt es kein Zurück mehr für den Fan.
    expect(code(await f.request('POST', `${path}/cancel`))).toEqual([409, 'request_closed']);

    expect(code(await c.request('POST', `${path}/deliver`, {}))).toEqual([422, 'invalid_input']);
    expect((await f.request('POST', `${path}/deliver`, { body: 'x' })).statusCode).toBe(404);
    const done = await c.request('POST', `${path}/deliver`, { body: 'Hier ist dein Gruss!' });
    expect(done.json()).toMatchObject({ status: 'delivered' });
    expect((await transfer()).status).toBe('scheduled');
    expect((await f.request('GET', talk)).json().items[0]).toMatchObject({ body: 'Hier ist dein Gruss!' });
    expect(code(await c.request('POST', `${path}/deliver`, { body: 'nochmals' }))).toEqual([
      409,
      'request_closed',
    ]);
    expect(await h.db.messages.count({ where: { body: 'nochmals' } })).toBe(0);
    expect(code(await c.request('POST', `${path}/decline`, {}))).toEqual([409, 'request_closed']);
    expect(await refund()).toBeNull();
    expect(await list(f, 'as=fan&state=done')).toHaveLength(1);
  });

  it('wartet mit der Lieferung auf das Video', async () => {
    const { c, f, request, path, transfer } = await bought();
    await c.request('POST', `${path}/accept`);
    let media = await uploading(c);
    const send = () => c.request('POST', `${path}/deliver`, { media_ids: [media] });
    expect((await send()).json().status).toBe('delivering');
    expect((await f.request('GET', path)).json().status).toBe('accepted');
    // Verworfen: Die Anfrage ist wieder offen.
    const { delivered_message_id } = await h.db.requests.findUniqueOrThrow({ where: { id: request.id } });
    expect(await h.db.$transaction((tx) => discardPrepared(tx, delivered_message_id!))).toBe(true);
    expect((await c.request('GET', path)).json().status).toBe('accepted');

    media = await uploading(c);
    await send();
    // Während des Umwandelns läuft keine Frist ab.
    await h.db.requests.update({ where: { id: request.id }, data: { due_at: new Date(Date.now() - 1000) } });
    expect(await expireRequests(h.db, fail)).toEqual([]);
    await h.db.media_assets.update({ where: { id: media }, data: { status: 'ready' } });
    expect(await deliverPrepared(h.db, fail)).toHaveLength(1);
    expect((await f.request('GET', path)).json().status).toBe('delivered');
    expect((await transfer()).status).toBe('scheduled');
  });

  it('erstattet nach einer Absage und wenn der Fan zurückzieht', async () => {
    const first = await bought();
    const said = await first.c.request('POST', `${first.path}/decline`, { note: ' Leider krank ' });
    expect(said.json()).toMatchObject({ status: 'declined', note: 'Leider krank' });
    expect(h.jobs.at(-1)).toEqual(['request_declined', first.request.id]);
    const refund = await first.refund();
    expect(refund).toMatchObject({ reason: 'request_declined', status: 'pending' });
    expect(Number(refund!.amount_minor)).toBe(4000);
    // Stripe bestätigt: Es geht nichts an den Creator, und der Grund bleibt stehen.
    await h.db.$transaction((tx) =>
      applyRefund(tx, refund!.id, { stripeId: `re_${refund!.id}`, status: 'succeeded' }),
    );
    expect((await first.transfer()).status).toBe('canceled');
    expect((await first.f.request('GET', first.path)).json().status).toBe('declined');

    const second = await bought();
    expect((await second.c.request('POST', `${second.path}/cancel`)).statusCode).toBe(404);
    expect((await second.f.request('POST', `${second.path}/cancel`)).json().status).toBe('canceled');
    expect(await second.refund()).toMatchObject({ reason: 'request_canceled' });
  });

  it('erstattet, wenn eine Frist abläuft, und erinnert vorher', async () => {
    const [open, accepted] = [await bought(), await bought()];
    await accepted.c.request('POST', `${accepted.path}/accept`);
    const set = (id: string, data: object) => h.db.requests.update({ where: { id }, data });
    const [soon, past] = [new Date(Date.now() + 3600_000), new Date(Date.now() - 1000)];
    const earlier = new Date(Date.now() - 48 * 3600_000);
    await set(open.request.id, { decide_by: soon, created_at: earlier });
    await set(accepted.request.id, { decide_by: past, due_at: soon, created_at: earlier });
    const due = (await requestsDueSoon(h.db)).map((row) => row.id);
    expect(due.sort()).toEqual([open.request.id, accepted.request.id].sort());
    expect(await requestsDueSoon(h.db)).toEqual([]);
    expect(await expireRequests(h.db, fail)).toEqual([]);

    await set(open.request.id, { decide_by: past });
    expect(code(await open.c.request('POST', `${open.path}/accept`))).toEqual([409, 'request_closed']);
    await set(accepted.request.id, { due_at: past });
    expect((await expireRequests(h.db, fail)).sort()).toEqual(due.sort());
    for (const { f, path, refund } of [open, accepted]) {
      expect((await f.request('GET', path)).json().status).toBe('expired');
      expect(await refund()).toMatchObject({ reason: 'request_expired', initiated_by: null });
    }
    expect(await expireRequests(h.db, fail)).toEqual([]);
  });
});

it('prüft Katalog und Kampagnenpläne mit aktuellen Preisen, Lieferzeiten und Freigaben', async () => {
  const c = await creator(),
    f = await fan();
  const one = await offer(c, {
    title: 'Podcast Bern',
    prices: [
      { currency: 'CHF', amount_minor: 14000 },
      { currency: 'EUR', amount_minor: 10500 },
    ],
  });
  const two = await offer(c, { title: 'Bern Kurzvideo', delivery_days: 12 });
  const other = await offer(c, { title: 'Noch privat' });
  await h.db.creators.update({ where: { id: c.id }, data: { creator_types: ['podcast'] } });
  const search = async (params: string) => {
    const result = await f.request('GET', '/v1/sponsoring/packages?' + params);
    expect(result.statusCode, result.body).toBe(200);
    return result.json().items;
  };
  const market = 'field=podcast&q=bern';
  expect(await search(market)).toEqual([]);
  const grant = await c.request('PUT', '/v1/ecosystem/setup', {
    ...defaults,
    listed: true,
    pitch: 'Aus Bern',
    package_ids: [one.id, two.id],
  });
  expect(grant.statusCode, grant.body).toBe(200);
  expect(await search(market)).toMatchObject([
    { id: two.id, amount_minor: 4000 },
    { id: one.id, amount_minor: 14000 },
  ]);
  expect(await search(market + '&order=time')).toMatchObject([{ id: one.id }, { id: two.id }]);
  expect(await search(market + '&max_minor=4000')).toMatchObject([{ id: two.id }]);
  expect(await search(market + '&max_minor=3999')).toEqual([]);
  expect(await search(market + '&days=10')).toMatchObject([{ id: one.id }]);
  expect(await search(market + '&currency=EUR')).toMatchObject([
    { id: one.id, currency: 'EUR', amount_minor: 10500 },
  ]);
  expect(await search('field=fitness&q=bern')).toEqual([]);
  const plan = 'plan=' + one.id + ':EUR,' + two.id + ':CHF,' + other.id + ':CHF';
  expect(await search(plan)).toMatchObject([
    { id: one.id, currency: 'EUR' },
    { id: two.id, currency: 'CHF' },
  ]);
  for (const bad of [
    'plan=abc',
    'plan=' + one.id + ':CHF,' + one.id + ':EUR',
    'currency=AAA',
    'max_minor=-1',
    plan + '&days=7',
  ])
    expect((await f.request('GET', '/v1/sponsoring/packages?' + bad)).statusCode).toBe(400);
  await h.db.request_type_prices.deleteMany({ where: { request_type_id: one.id, currency: 'EUR' } });
  expect(await search(plan)).toMatchObject([{ id: two.id }]);
  await h.db.payout_accounts.update({ where: { creator_id: c.id }, data: { payouts_enabled: false } });
  expect(await search(plan)).toEqual([]);
  expect(await search(market)).toEqual([]);
});
