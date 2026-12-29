import { signInStaff } from './staff';
import { blank } from '@aera/core/episodes';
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

const manage = (account: Client, body: object) => account.request('POST', '/v1/sponsoring/manage', body);
const board = (account: Client, q = '') => account.request('GET', '/v1/sponsoring/campaigns' + q);
const desk = (account: Client, id: string, thread = '') =>
  account.request('GET', '/v1/me/partnerships?campaign=' + id + (thread ? '&thread=' + thread : ''));
const listing = (title: string) => ({
  brand: 'Lago',
  title,
  brief: 'Wir suchen ein Video über den Frühling im Tessin.',
  deliverables: 'Ein kurzes Video',
  rights: 'Nur organisch, 30 Tage',
  budget: 6500,
  currency: 'CHF',
  field: 'video',
  deadline: new Date(Date.now() + 86400000 * 7).toISOString().slice(0, 10),
});
async function launch(f: Client, title: string, extra: object = {}) {
  const draft = await manage(f, { action: 'save', prior: null, data: { ...listing(title), ...extra } });
  expect(draft.statusCode, draft.body).toBe(200);
  const campaign = draft.json().id;
  expect((await board(f, '?id=' + campaign)).statusCode).toBe(404);
  const res = await manage(f, { action: 'publish', campaign, revision: 1, authorized: true });
  expect(res.statusCode, res.body).toBe(200);
  return campaign as string;
}
async function candidate(c: Creator, campaign: string) {
  const o = await offer(c);
  const setup = await c.request('PUT', '/v1/ecosystem/setup', {
    ...defaults,
    listed: true,
    package_ids: [o.id],
    pitch: 'Video aus Lugano',
  });
  expect(setup.statusCode, setup.body).toBe(200);
  const details = await desk(c, campaign);
  expect(details.json().offers).toHaveLength(1);
  return {
    action: 'apply',
    campaign,
    ...details.json().offers[0],
    pitch: 'Meine private Idee am See für das Video von ' + c.handle,
  };
}
it('trennt Bewerbungen und Rückfragen, sperrt Fristen und reserviert bei zwei gleichzeitigen Zusagen nur verfügbares Budget', async () => {
  const f = await fan(),
    a = await creator(),
    b = await creator(),
    outsider = await fan();
  const campaign = await launch(f, 'Sommer Tessin');
  const listingResult = await board(outsider, '?currency=CHF&minimum=6000&q=Sommer&field=video');
  expect(listingResult.statusCode, listingResult.body).toBe(200);
  expect(listingResult.json().items[0]).toMatchObject({ id: campaign, available: 6500 });
  expect((await manage(outsider, { action: 'close', campaign, revision: 2 })).statusCode).toBe(404);
  const one = await candidate(a, campaign),
    two = await candidate(b, campaign);
  expect((await manage(a, { ...one, amount: 1 })).statusCode).toBe(409);
  expect((await manage(a, { ...one, package_id: two.package_id })).statusCode).toBe(409);
  expect((await manage(a, one)).statusCode).toBe(200);
  expect((await manage(a, one)).statusCode).toBe(409);
  expect((await manage(b, two)).statusCode).toBe(200);
  expect((await desk(outsider, campaign)).json().proposals).toEqual([]);
  expect((await desk(b, campaign)).body).not.toContain(one.pitch);
  const ids = (await desk(f, campaign)).json().proposals.map((p: { id: string }) => p.id) as string[];
  expect(ids).toHaveLength(2);
  const choice = (proposal: string) => ({ proposal, campaign, action: 'select', revision: 1 });
  const results = await Promise.all(ids.map((id) => manage(f, choice(id))));
  expect(results.map((r) => r.statusCode).sort()).toEqual([200, 409]);
  const selected = ids[results.findIndex((r) => r.statusCode === 200)]!;
  const pick = { proposal: selected, campaign, revision: 2 };
  expect((await manage(f, { ...pick, action: 'note', body: 'Vertrauliche Rückfrage' })).statusCode).toBe(200);
  expect((await desk(outsider, campaign, selected)).body).not.toContain('Vertrauliche');
  const shared = await board(f, '?id=' + campaign);
  expect(shared.json().items[0].available).toBe(2500);
  expect(shared.body).not.toMatch(/Vertrauliche|user_id|private Idee|creator_id/);
  expect((await manage(f, { ...pick, action: 'decline' })).statusCode).toBe(409);
  expect((await manage(f, { ...pick, action: 'decline', revision: 3 })).statusCode).toBe(200);
  expect(
    (await manage(outsider, { action: 'report', campaign, reason: 'Prüft bitte die Rechte' })).statusCode,
  ).toBe(200);
  expect((await manage(outsider, { action: 'hide', campaign, revision: 2 })).statusCode).toBe(404);
  await h.db.brand_campaigns.update({ where: { id: campaign }, data: { deadline: new Date('2020-01-01') } });
  expect((await board(f, '?id=' + campaign)).statusCode).toBe(404);
  expect((await desk(outsider, campaign)).statusCode).toBe(404);
  expect((await manage(f, { campaign, action: 'archive', revision: 2 })).statusCode).toBe(200);
  expect((await desk(a, campaign)).json().proposals[0].state).toBe('declined');
});
it('reserviert ganze Laufzeiten, verhindert Überschneidungen und verknüpft jeden Monat separat', async () => {
  const f = await fan(),
    other = await fan(),
    c = await creator();
  const campaign = await launch(f, 'Saison', { months: 2, exclusive: true, budget: 9000 });
  const input = await candidate(c, campaign);
  expect((await manage(c, input)).json().code).toBe('terms_required');
  expect((await manage(c, { ...input, accept_terms: true })).statusCode).toBe(200);
  const proposal = (await desk(c, campaign)).json().proposals[0].id;
  const pair = { campaign, proposal };
  expect((await manage(f, { ...pair, action: 'select', revision: 1 })).statusCode).toBe(200);
  expect((await board(f, '?id=' + campaign)).json().items[0].available).toBe(1000);
  expect((await board(f, '?q=Saison&minimum=1100&currency=CHF')).json().items).toEqual([]);
  const second = await launch(other, 'Neue Saison');
  expect((await manage(c, { ...input, campaign: second })).statusCode).toBe(200);
  const overlapping = (await desk(c, second)).json().proposals[0].id;
  const select = () =>
    manage(other, { action: 'select', campaign: second, proposal: overlapping, revision: 1 });
  expect((await select()).json().code).toBe('category_reserved');
  const book = async () => {
    const order_id = (await buy(f, c, input.package_id)).json().order_id;
    await pay(order_id);
    return (await h.db.requests.findUniqueOrThrow({ where: { order_id } })).id;
  };
  const first = await book();
  const link = (request: string, revision: number) =>
    manage(f, { ...pair, action: 'link', request, revision });
  expect((await link(first, 2)).statusCode).toBe(200);
  expect((await link(first, 3)).statusCode).toBe(409);
  expect((await desk(f, campaign, proposal)).json().proposals[0].bookable).toBe(false);
  const offset = async (days: number) =>
    h.db.brand_proposals.update({
      where: { id: proposal },
      data: { selected_at: new Date(Date.now() - days * 86400000) },
    });
  await offset(33);
  expect((await link(first, 3)).statusCode).toBe(404);
  const followup = await book();
  expect((await link(followup, 3)).statusCode).toBe(200);
  const view = (await desk(f, campaign, proposal)).json();
  expect(view.paid).toBe(8000);
  expect(view.proposals[0]).toMatchObject({
    next_period: null,
    bookable: false,
    followups: [{ id: followup, period: 2 }],
  });
  expect((await link(followup, 4)).statusCode).toBe(409);
  await offset(64);
  expect((await select()).statusCode).toBe(200);
});

it('ordnet nur eine passende bezahlte Anfrage zu und folgt dem tatsächlichen Auftrag', async () => {
  const f = await fan(),
    c = await creator(),
    stranger = await fan();
  const campaign = await launch(f, 'Wochenende in Bern');
  const input = await candidate(c, campaign);
  expect((await manage(c, input)).statusCode).toBe(200);
  const proposal = (await desk(c, campaign)).json().proposals[0].id;
  const pair = { campaign, proposal };
  const activity = async (person: Client) =>
    (await person.request('GET', '/v1/me/partnerships/activity')).json();
  expect(await activity(f)).toEqual({ brand: true, creator: false });
  expect(await activity(stranger)).toEqual({ brand: false, creator: false });
  expect((await manage(stranger, { ...pair, revision: 1, action: 'read' })).statusCode).toBe(404);
  expect((await manage(f, { ...pair, revision: 1, action: 'read' })).statusCode).toBe(200);
  expect(await activity(f)).toEqual({ brand: false, creator: false });
  expect((await manage(f, { ...pair, revision: 1, action: 'shortlist' })).statusCode).toBe(200);
  expect((await manage(c, { ...pair, revision: 1, action: 'read' })).statusCode).toBe(409);
  expect(await activity(c)).toEqual({ brand: false, creator: true });
  await h.db.request_type_prices.updateMany({
    where: { request_type_id: input.package_id },
    data: { amount_minor: 4100 },
  });
  const select = { ...pair, revision: 2, action: 'select' };
  expect((await manage(f, select)).statusCode).toBe(409);
  await h.db.request_type_prices.updateMany({
    where: { request_type_id: input.package_id },
    data: { amount_minor: 4000 },
  });
  expect((await manage(f, select)).statusCode).toBe(200);
  const created = await buy(f, c, input.package_id);
  expect(created.statusCode, created.body).toBe(201);
  const order_id = created.json().order_id;
  const request = (await h.db.requests.findUniqueOrThrow({ where: { order_id } })).id;
  const link = { ...pair, action: 'link', revision: 3, request };
  expect((await manage(f, link)).statusCode).toBe(404);
  await pay(order_id);
  expect((await manage(stranger, link)).statusCode).toBe(404);
  expect((await manage(c, link)).statusCode).toBe(404);
  expect((await desk(f, campaign, proposal)).json().proposals[0].candidates[0].id).toBe(request);
  const linked = await manage(f, link);
  expect(linked.statusCode, linked.body).toBe(200);
  expect((await manage(c, { ...pair, revision: 4, action: 'withdraw' })).statusCode).toBe(409);
  expect((await desk(c, campaign)).json().proposals[0].order).toMatchObject({ id: request, state: 'open' });
  expect((await manage(f, { action: 'close', revision: 2, campaign })).statusCode).toBe(200);
  expect((await manage(f, { action: 'archive', revision: 3, campaign })).statusCode).toBe(409);
  expect((await c.request('POST', '/v1/requests/' + request + '/accept', {})).statusCode).toBe(200);
  expect((await desk(f, campaign)).json().proposals[0].order.state).toBe('accepted');
});

it('beschränkt die Prüfung von Kampagnen auf Moderation mit zweitem Faktor und lässt Bewerbungen privat', async () => {
  const brand = await creator(),
    c = await creator(),
    reporter = await fan();
  const staff = await signInStaff(h, 'moderator');
  const campaign = await launch(brand, 'Meldung aus Bern');
  const application = await candidate(c, campaign);
  expect((await manage(brand, application)).statusCode).toBe(404);
  expect((await manage(c, application)).statusCode).toBe(200);
  const report = { action: 'report', campaign, reason: 'Bitte den Markennamen prüfen' };
  expect((await manage(reporter, report)).statusCode).toBe(200);
  expect((await manage(reporter, report)).statusCode).toBe(409);
  const path = '/v1/me/partnerships?tab=review';
  expect((await brand.request('GET', path)).statusCode).toBe(404);
  const inbox = await staff.request('GET', path);
  expect(inbox.statusCode, inbox.body).toBe(200);
  expect(inbox.body).toContain(report.reason);
  expect(inbox.body).not.toContain(application.pitch);
  expect((await manage(staff, { action: 'hide', campaign, revision: 2 })).statusCode).toBe(200);
  expect((await board(reporter, '?id=' + campaign)).statusCode).toBe(404);
  expect((await desk(c, campaign)).json().proposals[0].state).toBe('declined');
  expect((await staff.request('GET', path)).body).not.toContain(report.reason);
});

it('gibt nur eigene angenommene Aufträge beidseitig frei, trennt Fan-Daten und beendet die Nennung bei Änderungen', async () => {
  const owner = await fan(),
    c = await creator(),
    other = await creator(),
    viewer = await fan();
  const campaign = await launch(owner, 'Werkstattwochen', { destination: 'https://lago.example/sommer' });
  const input = { ...(await candidate(c, campaign)), accept_terms: true };
  expect((await manage(c, input)).statusCode).toBe(200);
  const proposal = (await desk(c, campaign)).json().proposals[0].id;
  const target = { campaign, proposal };
  const detail = async (person: Client) => (await desk(person, campaign, proposal)).json().proposals[0];
  const content = {
    ...blank('art'),
    title: 'Leinen bedrucken',
    question: 'Welche Farbe?',
    choices: ['Rot', 'Blau'],
    steps: [{ title: 'Drucken', note: '', link: '', image: null, amount: 0, unit: '', seconds: 0 }],
  };
  const save = async (person: Client, title: string, publish = true, prior: object | null = null) => {
    const res = await person.request('POST', '/v1/episodes/save', {
      publish,
      prior,
      content: { ...content, title },
    });
    expect(res.statusCode, res.body).toBe(200);
    return res.json().id;
  };
  const episode = await save(c, content.title);
  const draft = await save(c, 'Privater Entwurf', false);
  const foreign = await save(other, 'Fremde Folge');
  const suggest = { ...target, action: 'suggestEpisode', episode, version: 1, revision: 3 };
  const approve = { ...suggest, action: 'approveEpisode', revision: 4 };
  const remove = { ...target, action: 'removeEpisode', episode, revision: 5 };
  const read = async () =>
    (await viewer.request('GET', '/v1/episodes/read?handle=' + c.handle + '&id=' + episode)).json().episode;
  expect((await manage(owner, { ...target, action: 'select', revision: 1 })).statusCode).toBe(200);
  expect((await manage(c, { ...suggest, revision: 2 })).statusCode).toBe(404);
  const order_id = (await buy(owner, c, input.package_id)).json().order_id;
  await pay(order_id);
  const request = (await h.db.requests.findUniqueOrThrow({ where: { order_id } })).id;
  expect((await manage(owner, { ...target, revision: 2, action: 'link', request })).statusCode).toBe(200);
  expect((await manage(c, suggest)).statusCode).toBe(409);
  expect((await c.request('POST', '/v1/requests/' + request + '/accept', {})).statusCode).toBe(200);
  expect((await detail(c)).placement.options.map((x: { id: string }) => x.id)).toEqual([episode]);
  expect((await detail(owner)).placement.options).toEqual([]);
  for (const id of [draft, foreign])
    expect((await manage(c, { ...suggest, episode: id })).statusCode).toBe(404);
  expect((await manage(owner, suggest)).statusCode).toBe(404);
  expect((await manage(c, suggest)).statusCode).toBe(200);
  expect((await read()).sponsor).toBeUndefined();
  const report = (actor: Client, lang = 'de') =>
    actor.request(
      'GET',
      '/v1/me/partnerships/report.pdf?episode=' + episode + '&proposal=' + proposal + '&lang=' + lang,
    );
  expect((await report(owner)).statusCode).toBe(404);
  expect((await detail(owner)).placement.linked).toMatchObject({
    id: episode,
    title: content.title,
    totals: null,
  });
  expect((await manage(c, approve)).statusCode).toBe(404);
  expect((await manage(viewer, approve)).statusCode).toBe(404);
  expect((await manage(owner, { ...approve, version: 7 })).statusCode).toBe(409);
  const attempts = await Promise.all([manage(owner, approve), manage(owner, approve)]);
  expect(attempts.map((r) => r.statusCode).sort()).toEqual([200, 409]);
  expect((await read()).sponsor).toBe('Lago');
  const { since, destination } = (await read()).credit;
  expect(destination).toBe('https://lago.example/sommer');
  const event = (event: string, stamp = since) =>
    viewer.request('POST', '/v1/episodes/credit', { episode, since: stamp, event });
  expect((await event('view', '2026-01-01T00:00:00.000Z')).statusCode).toBe(404);
  expect((await c.request('POST', '/v1/episodes/credit', { episode, since, event: 'view' })).statusCode).toBe(
    204,
  );
  expect(
    (await viewer.request('POST', '/v1/episodes/credit', { episode, since, event: 'view' }, { dnt: '1' }))
      .statusCode,
  ).toBe(204);
  expect((await event('view')).statusCode).toBe(204);
  expect((await event('click')).statusCode).toBe(204);
  expect((await desk(owner, campaign)).json().results).toEqual({ episodes: 1, impressions: 1, clicks: 1 });
  expect((await desk(viewer, campaign)).json()).not.toHaveProperty('results');
  expect(
    (await viewer.request('POST', '/v1/episodes/vote', { id: episode, choice: 1, version: 1 })).statusCode,
  ).toBe(200);
  expect(
    (
      await viewer.request('POST', '/v1/episodes/progress', {
        id: episode,
        version: 1,
        revision: 0,
        done: [0],
        servings: 2,
        planned_on: null,
        note: 'Geheime Farbmischung',
      })
    ).statusCode,
  ).toBe(200);
  expect((await detail(owner)).placement.linked.totals).toEqual({
    impressions: 1,
    clicks: 1,
    active: 1,
    completed: 1,
    saved: 1,
    goal: null,
    votes: 1,
  });
  expect((await desk(owner, campaign, proposal)).body).not.toMatch(/Geheime Farbmischung|Privater Entwurf/);
  expect(await detail(viewer)).toBeUndefined();
  for (const reply of [await report(owner), await report(c, 'en')]) {
    expect(reply.statusCode).toBe(200);
    expect(reply.headers['cache-control']).toContain('no-store');
    expect(reply.rawPayload.subarray(0, 5).toString()).toBe('%PDF-');
  }
  expect((await report(other)).statusCode).toBe(404);
  expect((await report(viewer)).statusCode).toBe(404);
  expect((await manage(other, remove)).statusCode).toBe(404);
  expect((await manage(owner, remove)).statusCode).toBe(200);
  expect((await event('click')).statusCode).toBe(404);
  expect((await report(owner)).statusCode).toBe(404);
  expect((await read()).sponsor).toBeUndefined();
  expect((await manage(c, { ...suggest, revision: 6 })).statusCode).toBe(200);
  expect((await manage(owner, { ...approve, revision: 7 })).statusCode).toBe(200);
  await save(c, 'Geänderter Titel', true, { id: episode, version: 1 });
  expect((await read()).sponsor).toBeUndefined();
  expect((await detail(c)).placement.linked).toBeNull();
  expect((await manage(c, { ...suggest, version: 2, revision: 9 })).statusCode).toBe(200);
  expect((await manage(owner, { ...approve, version: 2, revision: 10 })).statusCode).toBe(200);
  await c.request('PATCH', '/v1/creators/me/features/stream_tools', { enabled: true });
  expect(
    (await c.request('POST', '/v1/episodes/control', { id: episode, version: 2, action: 'start' }))
      .statusCode,
  ).toBe(200);
  expect(
    (
      await c.request('POST', '/v1/episodes/panel', {
        id: episode,
        version: 3,
        revision: 0,
        action: 'display',
        mode: 'goal',
      })
    ).statusCode,
  ).toBe(409);
  expect(
    (
      await c.request('POST', '/v1/episodes/panel', {
        id: episode,
        version: 3,
        revision: 0,
        action: 'display',
        mode: 'poll',
      })
    ).statusCode,
  ).toBe(200);
  const panel = async () =>
    (await viewer.request('GET', '/v1/episodes/panel?handle=' + c.handle)).json().panel;
  const remote = async () => (await c.request('GET', '/v1/episodes/studio?view=remote')).json().items[0];
  expect(await remote()).toMatchObject({ id: episode, sponsor: 'Lago' });
  expect(await panel()).toMatchObject({ sponsor: 'Lago', mode: 'poll' });
  await h.db.brand_campaigns.update({ where: { id: campaign }, data: { state: 'hidden' } });
  expect((await panel()).sponsor).toBeUndefined();
  expect((await remote()).sponsor).toBeUndefined();
  expect((await detail(owner)).placement.linked).toMatchObject({ id: episode, title: '', totals: null });
  expect((await report(owner)).statusCode).toBe(404);
  expect((await manage(c, { ...remove, revision: 11 })).statusCode).toBe(200);
  expect((await detail(c)).order.state).toBe('accepted');
});

it('synchronisiert private Sponsorpläne, sperrt parallele Überschreibungen und hält gelöschte Daten gelöscht', async () => {
  const brand = await fan(),
    outsider = await fan();
  const path = '/v1/me/partnerships/plan';
  const get = async (who: Client) => (await who.request('GET', path)).json();
  const plan = {
    currency: 'EUR',
    parts: 2,
    limits: { EUR: 25000, CHF: 1000 },
    packages: [{ id: randomUUID(), currency: 'EUR' }],
  };
  expect(await get(brand)).toEqual({ plan: null, revision: 0 });
  const save = (revision: number, data: object | null) =>
    brand.request('POST', path, { revision, plan: data });
  expect((await save(0, { ...plan, limits: { EUR: -1 } })).statusCode).toBe(422);
  expect((await save(0, { ...plan, packages: [...plan.packages, ...plan.packages] })).statusCode).toBe(422);
  const both = await Promise.all([save(0, plan), save(0, plan)]);
  expect(both.map((x) => x.statusCode).sort()).toEqual([200, 409]);
  expect(await get(brand)).toEqual({ plan, revision: 1 });
  expect(await get(outsider)).toEqual({ plan: null, revision: 0 });
  expect((await save(1, null)).json()).toEqual({ plan: null, revision: 2 });
  expect((await save(1, plan)).statusCode).toBe(409);
  expect(await get(brand)).toEqual({ plan: null, revision: 2 });
});

it('teilt nur mit beiden Partnern einen Kalender und bucht bezahlte Kampagnenaufträge genau einmal je Monat', async () => {
  const brand = await fan(),
    c = await creator(),
    other = await fan();
  const campaign = await launch(brand, 'Tour im Herbst', { months: 2, budget: 9000 });
  const input = await candidate(c, campaign);
  await manage(c, { ...input, accept_terms: true });
  const proposal = (await desk(c, campaign)).json().proposals[0].id;
  const detail = async (who: Client) => (await desk(who, campaign, proposal)).json().proposals[0];
  const task = (who: Client, body: object) =>
    who.request('POST', '/v1/me/partnerships/milestones', { proposal, ...body });
  const add = { action: 'add', title: 'Interne Freigabe', day: '2028-02-29' };
  expect((await task(c, add)).statusCode).toBe(404);
  expect((await manage(brand, { action: 'select', campaign, proposal, revision: 1 })).statusCode).toBe(200);
  expect((await task(other, add)).statusCode).toBe(404);
  expect((await task(c, add)).statusCode).toBe(200);
  const entry = (await detail(brand)).milestones[0];
  expect(entry).toMatchObject({ creator_side: true, title: add.title, day: add.day, done: false });
  expect((await desk(other, campaign, proposal)).body).not.toContain(add.title);
  const change = { action: 'set', revision: 1, id: entry.id, done: true };
  expect((await task(brand, change)).statusCode).toBe(200);
  expect((await task(c, change)).statusCode).toBe(409);
  expect((await detail(c)).milestones[0].done).toBe(true);
  const remove = { action: 'remove', revision: 2, id: entry.id };
  expect((await task(brand, remove)).statusCode).toBe(409);
  expect((await task(c, remove)).statusCode).toBe(200);
  const checkout = (buyer: Client, period: number) =>
    buyer.request(
      'POST',
      '/v1/checkout',
      {
        creator_id: c.id,
        currency: 'CHF',
        age_confirmed: true,
        withdrawal_waiver: true,
        item: {
          kind: 'request',
          id: input.package_id,
          answers: { wer: 'Lago' },
          partnership: { proposal, period },
        },
      },
      { 'idempotency-key': randomUUID() },
    );
  expect((await checkout(other, 1)).statusCode).toBe(409);
  expect((await checkout(brand, 2)).statusCode).toBe(409);
  const first = await checkout(brand, 1);
  expect(first.statusCode, first.body).toBe(201);
  expect((await detail(c)).state).toBe('selected');
  const order = first.json().order_id;
  await pay(order);
  expect(await h.db.$transaction((tx) => completeOrder(tx, order, new Date()))).toBeNull();
  const view = await detail(c);
  expect(view.state).toBe('ordered');
  expect(view.invoices).toMatchObject([
    { period: 1, paid: 4000, status: 'paid' },
    { period: 2, paid: 0, status: 'unpaid' },
  ]);
  expect((await checkout(brand, 1)).statusCode).toBe(409);
  expect((await checkout(brand, 2)).statusCode).toBe(409);
  await h.db.brand_proposals.update({
    where: { id: proposal },
    data: { selected_at: new Date(Date.now() - 33 * 86400000) },
  });
  const second = await checkout(brand, 2);
  expect(second.statusCode, second.body).toBe(201);
  await pay(second.json().order_id);
  const complete = await detail(brand);
  expect(complete.followups).toHaveLength(1);
  expect(complete.invoices[1]).toMatchObject({ period: 2, paid: 4000, status: 'paid' });
  expect((await checkout(brand, 2)).statusCode).toBe(409);
  const request = complete.followups[0].id;
  await c.request('POST', '/v1/requests/' + request + '/decline', { note: 'Termin abgesagt' });
  const refund = await h.db.refunds.findFirstOrThrow({
    where: { payments: { order_id: second.json().order_id } },
  });
  await h.db.$transaction((tx) =>
    applyRefund(tx, refund.id, { stripeId: 're_' + refund.id, status: 'succeeded' }),
  );
  expect((await detail(c)).invoices[1]).toMatchObject({ paid: 0, refunded: 4000, status: 'refund' });
  expect((await desk(brand, campaign)).json().paid).toBe(4000);
});

it('weist nur freigegebene, bezahlte Verkäufe der beworbenen Angebote ab Freigabe aus', async () => {
  const brand = await fan(),
    c = await creator(),
    buyer = await fan();
  const campaign = await launch(brand, 'Workshop-Serie');
  const input = await candidate(c, campaign);
  await manage(c, input);
  const proposal = (await desk(c, campaign)).json().proposals[0].id;
  const detail = async (who: Client) => (await desk(who, campaign, proposal)).json().proposals[0];
  const target = { campaign, proposal };
  await manage(brand, { ...target, action: 'select', revision: 1 });
  const order = (await buy(brand, c, input.package_id)).json().order_id;
  await pay(order);
  const request = (await h.db.requests.findUniqueOrThrow({ where: { order_id: order } })).id;
  await manage(brand, { ...target, action: 'link', request, revision: 2 });
  await c.request('POST', '/v1/requests/' + request + '/accept', {});
  const product = await h.db.products.create({
    data: { creator_id: c.id, kind: 'file', slug: 'druck', name: 'Druckvorlage', status: 'published' },
  });
  const episode = await h.db.creator_episodes.create({
    data: {
      creator_id: c.id,
      published_at: new Date(),
      content: { ...blank('art'), title: 'Druckwerkstatt', offers: [product.id] },
    },
  });
  const link = { ...target, episode: episode.id, version: 1 };
  const suggest = async (revision: number, share_sales: boolean) => {
    expect((await manage(c, { ...link, action: 'suggestEpisode', share_sales, revision })).statusCode).toBe(
      200,
    );
    expect(
      (await manage(brand, { ...link, action: 'approveEpisode', revision: revision + 1 })).statusCode,
    ).toBe(200);
  };
  const sale = async (amount: number, currency = 'CHF', medium = product.id) => {
    const o = await h.db.orders.create({
      data: {
        user_id: buyer.user.id,
        creator_id: c.id,
        status: 'paid',
        paid_at: new Date(),
        currency,
        total_minor: amount,
        utm: { utm_campaign: episode.id, utm_source: 'ovateo-live', utm_medium: medium },
        order_items: { create: { kind: 'product', product_id: product.id, amount_minor: amount } },
      },
    });
    return h.db.payments.create({
      data: {
        order_id: o.id,
        user_id: o.user_id,
        creator_id: c.id,
        status: 'succeeded',
        currency,
        method: 'card',
        gross_minor: amount,
        tax_minor: 0,
        paid_at: new Date(),
      },
    });
  };
  await suggest(3, false);
  await sale(1400);
  expect(await detail(brand)).not.toHaveProperty('sales');
  expect((await detail(c)).sales).toEqual([{ currency: 'CHF', amount: 1400, count: 1 }]);
  await manage(c, { ...target, episode: episode.id, revision: 5, action: 'removeEpisode' });
  await suggest(6, true);
  await sale(9999, 'CHF', randomUUID());
  const payment = await sale(600);
  await h.db.refunds.create({
    data: {
      payment_id: payment.id,
      creator_id: c.id,
      reason: 'requested',
      status: 'succeeded',
      amount_minor: 100,
    },
  });
  await h.db.payments.update({ where: { id: payment.id }, data: { status: 'partially_refunded' } });
  await sale(400, 'EUR');
  expect((await detail(brand)).sales).toEqual([
    { currency: 'CHF', amount: 500, count: 1 },
    { currency: 'EUR', amount: 400, count: 1 },
  ]);
  expect((await desk(brand, campaign, proposal)).body).not.toContain(buyer.user.id);
  expect(await detail(buyer)).toBeUndefined();
});
