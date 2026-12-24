import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { creator as anyCreator, fan } from './fans';
import { code, createHarness, type Harness } from './harness';

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
});
afterAll(() => h?.close());

async function creator() {
  const c = await anyCreator(h);
  await h.db.creator_features.createMany({
    data: ['tips', 'stream_tools'].map((feature) => ({ creator_id: c.id, feature, enabled: true })),
  });
  await h.db.pages.create({ data: { creator_id: c.id, kind: 'home', slug: '' } });
  await h.db.payout_accounts.create({
    data: {
      creator_id: c.id,
      stripe_account_id: `acct_${c.handle}`,
      account_type: 'express',
      country: 'CH',
      payout_currency: 'CHF',
      payouts_enabled: true,
    },
  });
  return c;
}
type Creator = Awaited<ReturnType<typeof creator>>;
type Fan = Awaited<ReturnType<typeof fan>>;

async function pay(
  c: Creator,
  by: Fan,
  gross_minor: number,
  data: { kind?: string; currency?: string; at?: Date; status?: string } = {},
) {
  const { kind = 'tip', currency = 'CHF', at = new Date(), status = 'succeeded' } = data;
  const shared = { creator_id: c.id, user_id: by.user.id, currency };
  const order = await h.db.orders.create({
    data: {
      ...shared,
      total_minor: gross_minor,
      order_items: {
        create: { kind, amount_minor: gross_minor, post_id: kind === 'post' ? c.postId : null },
      },
    },
  });
  return h.db.payments.create({
    data: { ...shared, order_id: order.id, status, method: 'card', gross_minor, paid_at: at },
  });
}
const MIC = { title: 'Neues Mikrofon', text: 'Damit die Aufnahmen besser klingen.', target_minor: 100_000 };
const start = async (c: Creator, body: object = {}) => {
  const made = await c.request('POST', '/v1/funding-goals', { ...MIC, ...body });
  expect(made.statusCode).toBe(201);
  return made.json();
};
const progress = async (c: Creator) => {
  const { raised_minor, supporters } = (await c.request('GET', '/v1/funding-goals')).json().items[0];
  return [raised_minor, supporters];
};
const publicGoal = async (c: Creator, query = '') =>
  (await h.app.inject({ method: 'GET', url: `/v1/creators/${c.handle}${query}` })).json().funding_goal;

describe('Finanzierungsziel (E-11)', () => {
  it('zählt Trinkgeld seit dem Start, ohne Erstattetes, Älteres und Fremdes', async () => {
    const [c, other, lea, noa] = [await creator(), await creator(), await fan(h, 'Lea'), await fan(h, 'Noa')];
    await pay(c, lea, 9000, { at: new Date(Date.now() - 60_000) });
    expect(await start(c)).toMatchObject({ ...MIC, currency: 'CHF', counts: 'tips', raised_minor: 0 });
    await pay(c, lea, 500);
    await pay(c, lea, 700);
    await pay(c, noa, 1000, { kind: 'post' });
    await pay(other, noa, 1300);
    await pay(c, noa, 1500, { status: 'disputed' });
    const part = await pay(c, noa, 2000, { status: 'partially_refunded' });
    await h.db.refunds.createMany({
      data: [
        ['succeeded', 800],
        ['failed', 100],
      ].map(([status, amount_minor]) => ({
        creator_id: c.id,
        payment_id: part.id,
        amount_minor: amount_minor as number,
        reason: 'requested',
        status: status as string,
      })),
    });
    expect(await progress(c)).toEqual([2400, 2]);
    const { id } = (await c.request('GET', '/v1/funding-goals')).json().items[0];
    await c.request('PATCH', `/v1/funding-goals/${id}`, { counts: 'all' });
    expect(await progress(c)).toEqual([3400, 2]);
    expect(await publicGoal(c)).toMatchObject({ raised_minor: 3400, supporters: 2, state: 'running' });
    expect(await publicGoal(c)).not.toHaveProperty('starts_at');
  });

  it('rechnet andere Währungen zum Kurs am Tag der Zahlung um', async () => {
    const [c, lea, noa] = [await creator(), await fan(h, 'Lea'), await fan(h, 'Noa')];
    const { id } = await start(c);
    await pay(c, lea, 1000, { currency: 'EUR' });
    // Ohne Kurs zählt die Zahlung noch nicht, und auch die Person nicht.
    expect(await progress(c)).toEqual([0, 0]);
    const day = (offset: number) => new Date(Date.now() + offset * 24 * 3600_000);
    await h.db.fx_rates.createMany({
      data: [
        { base: 'EUR', quote: 'CHF', rate: 0.5, source: 'test', as_of: day(-1) },
        { base: 'EUR', quote: 'USD', rate: 2, source: 'test', as_of: day(-1) },
        // Ein späterer Kurs ändert den Stand nicht mehr.
        { base: 'EUR', quote: 'CHF', rate: 5, source: 'test', as_of: day(2) },
      ],
    });
    await pay(c, noa, 1200, { currency: 'USD' });
    expect(await progress(c)).toEqual([800, 2]);
    await h.db.fx_rates.deleteMany({ where: { source: 'test' } });
    expect((await c.request('DELETE', `/v1/funding-goals/${id}`)).statusCode).toBe(204);
    expect(await h.db.payments.count({ where: { creator_id: c.id } })).toBe(2);
  });

  it('lässt nur ein Ziel laufen, beendet es und öffnet es wieder', async () => {
    const [c, other, lea] = [await creator(), await creator(), await fan(h)];
    const first = await start(c);
    const path = `/v1/funding-goals/${first.id}`;
    expect(code(await c.request('POST', '/v1/funding-goals', MIC))).toEqual([409, 'goal_running']);
    expect((await other.request('PATCH', path, { title: 'Fremd' })).statusCode).toBe(404);
    expect((await other.request('DELETE', path)).statusCode).toBe(404);
    expect((await c.request('PATCH', path, { ends_at: '2020-01-01T00:00:00Z' })).statusCode).toBe(422);
    expect((await c.request('POST', '/v1/funding-goals', { ...MIC, target_minor: 999 })).statusCode).toBe(
      422,
    );

    expect((await c.request('PATCH', path, { closed: true })).json()).toMatchObject({ state: 'ended' });
    await pay(c, lea, 500);
    expect(await progress(c)).toEqual([0, 0]);
    expect(await publicGoal(c)).toBeNull();
    const second = await start(c, { title: 'Zweites' });
    expect(code(await c.request('PATCH', path, { closed: false }))).toEqual([409, 'goal_running']);
    expect((await c.request('DELETE', `/v1/funding-goals/${second.id}`)).statusCode).toBe(204);
    expect((await c.request('PATCH', path, { closed: false })).json()).toMatchObject({
      state: 'running',
      closed_at: null,
      raised_minor: 500,
    });

    // Nach dem letzten Tag bleibt das Ziel mit seinem Stand stehen, bis ein neues kommt.
    const ends_at = new Date(Date.now() - 1000);
    await h.db.payments.updateMany({
      where: { creator_id: c.id },
      data: { paid_at: new Date(Date.now() - 600_000) },
    });
    await h.db.funding_goals.update({
      where: { id: first.id },
      data: { starts_at: new Date(Date.now() - 3600_000), ends_at },
    });
    await pay(c, lea, 300);
    expect(await publicGoal(c)).toMatchObject({ state: 'ended', raised_minor: 500 });
    expect((await c.request('PATCH', path, { title: 'Danke', ends_at })).statusCode).toBe(200);
    await start(c, { title: 'Drittes' });
    expect(await publicGoal(c)).toMatchObject({ title: 'Drittes', state: 'running' });
  });

  it('erscheint erst mit bestätigter Auszahlung und in der Sprache der Seite', async () => {
    const c = await creator();
    await start(c);
    const german = (await c.request('GET', '/v1/creators/me/translation')).json();
    const texts = [
      { source: MIC.title, text: 'New microphone' },
      { source: MIC.text, text: 'For better recordings.' },
    ];
    expect(german.texts).toEqual(
      expect.arrayContaining(texts.map(({ source }) => ({ source, group: 'home', text: null }))),
    );
    await c.request('PUT', '/v1/creators/me/translation', { is_published: true, texts });
    expect(await publicGoal(c, '?locale=en')).toMatchObject({
      title: 'New microphone',
      text: 'For better recordings.',
    });
    await h.db.payout_accounts.updateMany({
      where: { creator_id: c.id },
      data: { payouts_enabled: false },
    });
    expect(await publicGoal(c)).toBeNull();
    const preview = await c.request('GET', `/v1/creators/${c.handle}?preview_as=visitor`);
    expect(preview.json().funding_goal).toMatchObject({ title: MIC.title });
  });

  it('steht als Overlay im Stream, auf Wunsch ohne Beträge', async () => {
    const [c, lea] = [await creator(), await fan(h)];
    const made = (await c.request('POST', '/v1/overlay-widgets', { kind: 'goal', name: 'Ziel' })).json();
    const show = async () =>
      (
        await h.app.inject({
          method: 'GET',
          url: '/v1/stream-overlay',
          headers: { 'x-overlay-token': new URL(made.source_url).hash.slice(1) },
        })
      ).json();
    expect(await show()).toMatchObject({ kind: 'goal', goal: null, items: [] });
    await start(c);
    await pay(c, lea, 25_050);
    expect((await show()).goal).toEqual({
      title: MIC.title,
      percent: 25,
      supporters: 1,
      state: 'running',
      amounts: { raised_minor: 25_050, target_minor: 100_000, currency: 'CHF' },
    });
    await c.request('PUT', `/v1/overlay-widgets/${made.overlay.id}`, {
      kind: 'goal',
      name: 'Ziel',
      design: { background: null, color: '#ffffff', show_amount: false },
    });
    expect((await show()).goal).toMatchObject({ percent: 25, amounts: null });
  });
});
