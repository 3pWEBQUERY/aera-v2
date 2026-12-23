import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { fixtures, type Fixtures } from './fixtures';
import { createHarness, ORIGIN, type Harness } from './harness';

let h: Harness;
let f: Fixtures;
beforeAll(async () => {
  h = await createHarness();
  f = fixtures(h);
});
afterAll(() => h?.close());

type Creator = Awaited<ReturnType<Fixtures['creator']>>;
const at = (day: string) => new Date(`${day}T12:00:00Z`);

async function post(c: Creator, title: string, access: string) {
  return h.db.posts.create({
    data: {
      creator_id: c.id,
      type: 'text',
      title,
      slug: randomUUID(),
      status: 'published',
      published_at: new Date(),
      post_access_rules: { create: { kind: access } },
    },
  });
}
async function sale(
  c: Creator,
  user_id: string,
  gross: number,
  day: string,
  item: { subscription_id: string; is_recovered?: boolean } | { post_id: string; utm?: object },
) {
  const order =
    'post_id' in item
      ? await h.db.orders.create({
          data: {
            creator_id: c.id,
            user_id,
            currency: 'CHF',
            total_minor: gross,
            status: 'paid',
            utm: item.utm,
            order_items: { create: { kind: 'post', post_id: item.post_id, amount_minor: gross } },
          },
        })
      : null;
  return h.db.payments.create({
    data: {
      creator_id: c.id,
      user_id,
      order_id: order?.id,
      ...('subscription_id' in item && item),
      status: 'succeeded',
      method: 'card',
      currency: 'CHF',
      gross_minor: gross,
      processing_fee_minor: 0,
      platform_fee_minor: 0,
      platform_fee_bps: 0,
      creator_net_minor: gross,
      paid_at: at(day),
    },
  });
}

it('rechnet Umsatz, Abos, Kündigungen und gerettete Zahlungen aus', async () => {
  const c = await f.creator();
  const tier = await c.tier('Backstage', 1);
  await h.db.subscription_events.deleteMany({ where: { creator_id: c.id } });
  const life = async (name: string, started: string, canceled?: string) => {
    const fan = await f.fan(c, name);
    const subscription_id = await f.subscribe(c, fan.id, tier);
    await h.db.subscription_events.updateMany({
      where: { subscription_id },
      data: { occurred_at: at(started), mrr_delta_minor: 800 },
    });
    if (canceled)
      await h.db.subscription_events.create({
        data: {
          creator_id: c.id,
          subscription_id,
          type: 'canceled',
          mrr_delta_minor: -800,
          occurred_at: at(canceled),
        },
      });
    return { ...fan, subscription_id };
  };
  const lea = await life('Lea', '2026-01-10');
  const noah = await life('Noah', '2026-01-12', '2026-03-05');
  await life('Ida', '2026-03-10');
  await life('Kurz', '2026-03-11', '2026-03-12');
  const song = await post(c, 'Neues Lied', 'purchase');

  await sale(c, lea.id, 800, '2026-03-01', { subscription_id: lea.subscription_id, is_recovered: true });
  await sale(c, lea.id, 800, '2026-02-01', { subscription_id: lea.subscription_id });
  await sale(c, noah.id, 500, '2026-03-02', { post_id: song.id, utm: { source: 'Instagram' } });
  const back = await sale(c, lea.id, 700, '2026-03-02', { post_id: song.id });
  await h.db.refunds.create({
    data: {
      creator_id: c.id,
      payment_id: back.id,
      amount_minor: 200,
      reason: 'requested',
      status: 'succeeded',
    },
  });
  const dunning = { creator_id: c.id, subscription_id: lea.subscription_id, grace_ends_at: new Date() };
  await h.db.dunning_cases.createMany({
    data: ['recovered', 'lost'].map((status) => ({
      ...dunning,
      status,
      stripe_invoice_id: `in_${randomUUID()}`,
      closed_at: at('2026-03-03'),
    })),
  });
  await h.db.cancellation_feedback.create({
    data: {
      creator_id: c.id,
      subscription_id: noah.subscription_id,
      reason: 'too_expensive',
      created_at: at('2026-03-05'),
    },
  });

  const chf = (amount_minor: number) => [{ amount_minor, currency: 'CHF' }];
  expect(await c.get('/analytics?from=2026-03-01&to=2026-03-31')).toEqual({
    from: '2026-03-01',
    to: '2026-03-31',
    mrr: chf(1600),
    // Einer von zweien, die am 1. März Mitglied waren. Wer im März kam und ging, zählt nicht dazu.
    churn_bps: 5000,
    new_members: 2,
    canceled_members: 2,
    recovered_payments: 1,
    recovered_amount: chf(800),
    recovery_rate_bps: 5000,
    revenue_by_kind: [
      { key: 'post', label: 'post', amount: chf(1000) },
      { key: 'subscription', label: 'subscription', amount: chf(800) },
    ],
    revenue_by_source: [
      { key: 'direct', label: 'direct', amount: chf(1300) },
      { key: 'instagram', label: 'instagram', amount: chf(500) },
    ],
    visits_by_source: [],
    top_posts: [{ key: song.id, label: 'Neues Lied', amount: chf(1000) }],
    cancellation_reasons: [{ key: 'too_expensive', count: 1 }],
    series: [
      { day: '2026-03-01', metric: 'revenue', value: 800, currency: 'CHF' },
      { day: '2026-03-02', metric: 'revenue', value: 1000, currency: 'CHF' },
      { day: '2026-03-10', metric: 'new_members', value: 1, currency: null },
      { day: '2026-03-11', metric: 'new_members', value: 1, currency: null },
    ],
  });
  expect(await c.get('/analytics?from=2026-02-01&to=2026-02-28')).toMatchObject({
    mrr: chf(1600),
    churn_bps: 0,
    recovery_rate_bps: null,
  });
  expect(await (await f.creator()).get('/analytics?from=2026-03-01&to=2026-03-31')).toMatchObject({
    mrr: [],
    churn_bps: null,
    series: [],
  });
  expect((await c.request('GET', '/v1/analytics?from=2026-03-02&to=2026-03-01')).statusCode).toBe(422);
  expect((await c.request('GET', '/v1/analytics?from=2020-03-02&to=2026-03-01')).statusCode).toBe(422);
});

it('zählt Aufrufe als Tageswerte ohne Person und den Kaufanteil der Vorschau', async () => {
  const c = await f.creator();
  const { handle } = await h.db.creators.findUniqueOrThrow({ where: { id: c.id } });
  const [open, shut] = [await post(c, 'Offen', 'public'), await post(c, 'Zu', 'follower')];
  const lea = await f.fan(c, 'Lea');
  const visitor = h.browser();
  const page = { path: `/c/${handle}`, referrer: 'https://l.instagram.com/' };
  const visit = (body: object, client: Pick<Creator, 'request'> = visitor) =>
    client.request('POST', '/v1/visits', { ...page, ...body }, { origin: ORIGIN });
  expect((await visit({})).statusCode).toBe(204);
  await visit({ post_id: open.id });
  await visit({ post_id: shut.id });
  await visit({ post_id: shut.id, utm: { source: 'newsletter' } });
  // Eigene Aufrufe zählen nicht, fremde Beiträge gibt es hier nicht.
  expect((await visit({ post_id: shut.id }, c)).statusCode).toBe(204);
  expect((await visit({ post_id: randomUUID() })).statusCode).toBe(404);
  expect((await visit({ path: '/c/gibt-es-nicht' })).statusCode).toBe(404);

  await sale(c, lea.id, 400, new Date().toISOString().slice(0, 10), { post_id: shut.id });
  expect(await c.get(`/posts/${shut.id}/stats`)).toEqual({
    views: 2,
    preview_views: 2,
    purchases: 1,
    conversion_bps: 5000,
    revenue: [{ amount_minor: 400, currency: 'CHF' }],
    sources: [
      { source: 'instagram', views: 1, purchases: 0 },
      { source: 'newsletter', views: 1, purchases: 0 },
      { source: 'direct', views: 0, purchases: 1 },
    ],
  });
  expect(await c.get(`/posts/${open.id}/stats`)).toMatchObject({
    views: 1,
    preview_views: 0,
    conversion_bps: null,
  });
  expect((await (await f.creator()).request('GET', `/v1/posts/${open.id}/stats`)).statusCode).toBe(404);

  // Erfundene Quellen füllen die Tabelle nicht endlos.
  for (let i = 0; i < 45; i++) await visit({ utm: { source: `quelle-${i}` } });
  const rows = await h.db.analytics_daily.findMany({ where: { creator_id: c.id } });
  expect(rows).toHaveLength(41);
  expect(Number(rows.find((r) => r.dimension === 'other')!.value)).toBe(7);
});
