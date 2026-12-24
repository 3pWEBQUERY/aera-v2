import { randomUUID } from 'node:crypto';
import { bookPayment } from '@aera/db/purchases';
import { applyRefund, requestRefund } from '@aera/db/refunds';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { creator as page } from './fans';
import { code, createHarness, type Harness } from './harness';

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
});
afterAll(() => h?.close());

const payout = (creator_id: string) =>
  h.db.payout_accounts.create({
    data: {
      creator_id,
      stripe_account_id: `acct_${randomUUID()}`,
      account_type: 'express',
      country: 'CH',
      payout_currency: 'CHF',
      payouts_enabled: true,
    },
  });
async function creator() {
  const c = await page(h);
  const offer = (to: string, input: object = {}) =>
    c.request('POST', '/v1/splits', { to, scope: 'post', post_id: c.postId, share_bps: 2500, ...input });
  const given = async () => (await c.request('GET', '/v1/splits')).json().items;
  const mine = async () => (await c.request('GET', '/v1/me/splits')).json();
  const accept = (id: string) => c.request('POST', `/v1/me/splits/${id}/accept`);
  return { ...c, offer, given, mine, accept };
}
const field = (response: Awaited<ReturnType<Awaited<ReturnType<typeof creator>>['offer']>>) => [
  response.statusCode,
  response.json().errors?.[0]?.field,
  response.json().errors?.[0]?.code,
];

it('gilt erst, wenn die andere Seite mit eingerichteter Auszahlung zusagt', async () => {
  const [mira, jon, eva] = [await creator(), await creator(), await creator()];
  const asked = await mira.offer(jon.handle, { role: ' Schnitt ' });
  expect(asked.statusCode).toBe(201);
  const { id } = asked.json();
  expect(asked.json()).toMatchObject({
    direction: 'given',
    status: 'invited',
    target: { id: mira.postId, title: 'Hallo' },
    role: 'Schnitt',
    partner: { handle: jon.handle },
    email: null,
  });
  expect(h.jobs.at(-1)).toEqual(['split_invited', id]);
  expect(await jon.mine()).toMatchObject({
    has_page: true,
    payout_ready: false,
    items: [{ id, direction: 'received', partner: { handle: mira.handle } }],
  });
  expect(code(await jon.accept(id))).toEqual([409, 'payout_required']);
  await payout(jon.id);
  await payout(eva.id);
  expect((await eva.accept(id)).statusCode).toBe(404);
  expect((await mira.accept(id)).statusCode).toBe(404);
  expect((await jon.accept(id)).json()).toMatchObject({ status: 'active' });
  expect((await jon.accept(id)).statusCode).toBe(404);
  expect(h.jobs.at(-1)).toEqual(['split_accepted', id]);

  // Beide Seiten können beenden, Fremde nicht.
  expect((await eva.request('DELETE', `/v1/splits/${id}`)).statusCode).toBe(404);
  expect((await eva.request('DELETE', `/v1/me/splits/${id}`)).statusCode).toBe(404);
  expect((await jon.request('DELETE', `/v1/me/splits/${id}`)).statusCode).toBe(204);
  expect(h.jobs.at(-1)).toEqual(['split_ended_by_recipient', id]);
  expect((await mira.request('DELETE', `/v1/splits/${id}`)).statusCode).toBe(404);
  expect([await mira.given(), (await jon.mine()).items]).toEqual([[], []]);
});

it('hängt eine Einladung per E-Mail an die bestätigte Adresse, auch vor der eigenen Seite', async () => {
  const mira = await creator();
  const { id } = (
    await mira.offer('Schnitt@Example.com', { scope: 'page', post_id: undefined, kinds: ['tips'] })
  ).json();
  expect(await mira.given()).toMatchObject([{ email: 'schnitt@example.com', partner: null, target: null }]);
  const person = await h.signIn('schnitt@example.com');
  const list = async () => (await person.request('GET', '/v1/me/splits')).json();
  expect(await list()).toMatchObject({ has_page: false, payout_ready: false, items: [{ id, email: null }] });
  await h.db.sessions.updateMany({
    where: { user_id: person.user.id },
    data: { mfa_verified_at: new Date() },
  });
  expect(code(await person.request('POST', `/v1/me/splits/${id}/accept`))).toEqual([403, 'creator_required']);
  expect(code(await person.request('GET', '/v1/me/split-income'))).toEqual([403, 'creator_required']);

  await h.db.splits.update({
    where: { id },
    data: { invited_at: new Date(Date.now() - 31 * 24 * 3600_000) },
  });
  expect((await list()).items).toEqual([]);
  expect(await mira.given()).toMatchObject([{ status: 'expired' }]);
  await h.db.splits.update({ where: { id }, data: { invited_at: new Date() } });
  expect((await person.request('DELETE', `/v1/me/splits/${id}`)).statusCode).toBe(204);
  expect(h.jobs.at(-1)).toEqual(['split_declined', id]);
  expect(await mira.given()).toMatchObject([{ status: 'declined' }]);
});

it('weist Unbekanntes, sich selbst, Doppeltes und zu viel ab', async () => {
  const [mira, jon, eva] = [await creator(), await creator(), await creator()];
  expect(field(await mira.offer('gibtesnicht'))).toEqual([422, 'to', 'not_found']);
  expect(field(await mira.offer(mira.handle))).toEqual([422, 'to', 'own_page']);
  expect(field(await mira.offer(`${mira.handle}@example.com`))).toEqual([422, 'to', 'own_page']);
  expect(field(await mira.offer(jon.handle, { post_id: jon.postId }))).toEqual([422, 'post_id', 'not_found']);
  for (const wrong of [
    { share_bps: 9001 },
    { share_bps: 50 },
    { scope: 'page' },
    { scope: 'page', post_id: undefined, kinds: [] },
    { kinds: ['tips'] },
  ])
    expect((await mira.offer(jon.handle, wrong)).statusCode).toBeGreaterThanOrEqual(400);

  expect((await mira.offer(jon.handle, { share_bps: 6000 })).statusCode).toBe(201);
  expect(field(await mira.offer(jon.handle))).toEqual([422, 'to', 'taken']);
  expect(field(await mira.offer(eva.handle, { share_bps: 3001 }))).toEqual([422, 'share_bps', 'too_much']);
  expect((await mira.offer(eva.handle, { share_bps: 3000 })).statusCode).toBe(201);

  const course = await h.db.courses.create({ data: { creator_id: mira.id, name: 'Licht', slug: 'licht' } });
  const learn = { scope: 'course', post_id: undefined, course_id: course.id };
  expect((await mira.offer(jon.handle, learn)).json()).toMatchObject({
    scope: 'course',
    target: { id: course.id, title: 'Licht' },
  });
  expect(field(await jon.offer(mira.handle, learn))).toEqual([422, 'course_id', 'not_found']);

  // An der ganzen Seite zählt jede Einnahmeart für sich.
  const whole = (kinds: string[], share_bps: number) => ({
    scope: 'page',
    post_id: undefined,
    kinds,
    share_bps,
  });
  expect((await mira.offer(jon.handle, whole(['tips'], 9000))).statusCode).toBe(201);
  expect((await mira.offer(eva.handle, whole(['posts', 'products'], 9000))).statusCode).toBe(201);
  expect(field(await mira.offer('neu@example.com', whole(['posts', 'contact'], 100)))).toEqual([
    422,
    'share_bps',
    'too_much',
  ]);
});

it('zeigt beiden Seiten, was eine Zahlung verteilt, ohne den Fan zu verraten', async () => {
  const [mira, jon] = [await creator(), await creator()];
  await payout(jon.id);
  await jon.accept((await mira.offer(jon.handle, { role: 'Schnitt' })).json().id);
  const fan = await h.db.users.create({
    data: { email: `${randomUUID()}@example.com`, display_name: 'Lea' },
  });
  const order = await h.db.orders.create({
    data: {
      creator_id: mira.id,
      user_id: fan.id,
      status: 'paid',
      currency: 'CHF',
      total_minor: 1000,
    },
  });
  await h.db.order_items.create({
    data: { creator_id: mira.id, order_id: order.id, kind: 'post', post_id: mira.postId, amount_minor: 1000 },
  });
  const { id: payment } = await h.db.payments.create({
    data: {
      creator_id: mira.id,
      user_id: fan.id,
      order_id: order.id,
      status: 'succeeded',
      method: 'card',
      currency: 'CHF',
      gross_minor: 1000,
      paid_at: new Date(),
    },
  });
  await h.db.$transaction((tx) =>
    bookPayment(tx, payment, { processingFee: 60, settlementCurrency: 'CHF', settlementRate: 1 }),
  );
  const both = async () => [
    (await mira.request('GET', '/v1/payments')).json().items[0],
    (await jon.request('GET', '/v1/me/split-income')).json().items[0],
  ];
  const [sale, share] = await both();
  expect(sale).toMatchObject({ creator_net_minor: 890, shared_minor: 222, creator_returned_minor: 0 });
  expect(share).toMatchObject({
    creator_name: 'Mira Vale',
    label: 'Hallo',
    role: 'Schnitt',
    amount_minor: 222,
    returned_minor: 0,
    transfer_status: 'scheduled',
  });
  expect(JSON.stringify(share)).not.toContain('Lea');

  const { id } = await requestRefund(h.db, { paymentId: payment, reason: 'requested', amount: 500 });
  await h.db.$transaction((tx) => applyRefund(tx, id, { stripeId: 're_1', status: 'succeeded' }));
  const [after, less] = await both();
  expect(after).toMatchObject({ shared_minor: 111, creator_returned_minor: 445 });
  expect(less).toMatchObject({ amount_minor: 222, returned_minor: 111 });
});
