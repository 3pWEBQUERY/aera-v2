import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { cohorts } from '../src/lib/analytics';
import { fixtures, type Fixtures } from './fixtures';
import { createHarness, type Harness } from './harness';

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
  await sale(c, noah.id, 500, '2026-03-02', { post_id: song.id, utm: { utm_source: 'Instagram' } });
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
      { day: '2026-03-01', metric: 'active_members', value: 2, currency: null },
      { day: '2026-03-01', metric: 'mrr', value: 1600, currency: 'CHF' },
      { day: '2026-03-01', metric: 'recovered_payments', value: 1, currency: null },
      { day: '2026-03-02', metric: 'revenue', value: 1000, currency: 'CHF' },
      { day: '2026-03-05', metric: 'active_members', value: 1, currency: null },
      { day: '2026-03-05', metric: 'mrr', value: 800, currency: 'CHF' },
      { day: '2026-03-05', metric: 'churn_bps', value: 5000, currency: null },
      { day: '2026-03-10', metric: 'new_members', value: 1, currency: null },
      { day: '2026-03-10', metric: 'active_members', value: 2, currency: null },
      { day: '2026-03-10', metric: 'mrr', value: 1600, currency: 'CHF' },
      { day: '2026-03-11', metric: 'new_members', value: 1, currency: null },
      { day: '2026-03-11', metric: 'active_members', value: 3, currency: null },
      { day: '2026-03-11', metric: 'mrr', value: 2400, currency: 'CHF' },
      { day: '2026-03-12', metric: 'active_members', value: 2, currency: null },
      { day: '2026-03-12', metric: 'mrr', value: 1600, currency: 'CHF' },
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

it('liest gezählte Besuche und den Kaufanteil der Vorschau', async () => {
  const c = await f.creator();
  const [open, shut] = [await post(c, 'Offen', 'public'), await post(c, 'Zu', 'follower')];
  const lea = await f.fan(c, 'Lea');
  const day = new Date(new Date().toISOString().slice(0, 10));
  const visits = (dimension: string, value: number) => ({
    creator_id: c.id,
    day,
    metric: 'visits',
    dimension,
    value,
  });
  await h.db.analytics_daily.createMany({
    data: [visits('newsletter', 1), visits('instagram', 3), { ...visits('', 9), metric: 'page_views' }],
  });
  const views = (post_id: string, source: string, preview_views: number) => ({
    creator_id: c.id,
    post_id,
    day,
    source,
    views: 1,
    preview_views,
  });
  await h.db.post_stats_daily.createMany({
    data: [views(open.id, 'page', 0), views(shut.id, 'instagram', 1), views(shut.id, 'newsletter', 1)],
  });
  const today = day.toISOString().slice(0, 10);
  expect(await c.get(`/analytics?from=${today}&to=${today}`)).toMatchObject({
    visits_by_source: [
      { key: 'instagram', count: 3 },
      { key: 'newsletter', count: 1 },
    ],
    series: [
      { day: today, metric: 'visits', value: 4 },
      { day: today, metric: 'post_views', value: 3 },
    ],
  });

  await sale(c, lea.id, 400, today, { post_id: shut.id });
  expect(await c.get(`/posts/${shut.id}/stats`)).toMatchObject({
    views: 2,
    preview_views: 2,
    purchases: 1,
    conversion_bps: 5000,
    revenue: [{ amount_minor: 400, currency: 'CHF' }],
  });
  expect((await c.get(`/posts/${shut.id}/stats`)).sources).toContainEqual({
    source: 'direct',
    views: 0,
    purchases: 1,
  });
  expect(await c.get(`/posts/${open.id}/stats`)).toMatchObject({
    views: 1,
    preview_views: 0,
    conversion_bps: null,
  });
  expect((await (await f.creator()).request('GET', `/v1/posts/${open.id}/stats`)).statusCode).toBe(404);
});

it('zählt in der Liste der Beiträge Aufrufe, Likes und Kommentare', async () => {
  const c = await f.creator();
  const seen = await post(c, 'Gesehen', 'public');
  await post(c, 'Neu', 'public');
  const [ada, ben] = [await f.fan(c, 'Ada'), await f.fan(c, 'Ben')];
  const of = { creator_id: c.id, post_id: seen.id };
  const views = (day: string, source: string, count: number) => ({
    ...of,
    day: new Date(day),
    source,
    views: count,
  });
  await h.db.post_stats_daily.createMany({
    data: [
      views('2026-01-01', 'direct', 3),
      views('2026-01-02', 'direct', 4),
      views('2026-01-02', 'page', 5),
    ],
  });
  await h.db.reactions.createMany({
    data: [
      { ...of, user_id: ada.id, emoji: '❤️' },
      { ...of, user_id: ben.id, emoji: '🔥' },
    ],
  });
  await h.db.comments.createMany({
    data: [
      { ...of, user_id: ada.id, body: 'Schön' },
      { ...of, user_id: ben.id, body: 'Verborgen', status: 'hidden' },
    ],
  });
  const draft = await post(c, 'Entwurf', 'public');
  await h.db.posts.update({ where: { id: draft.id }, data: { status: 'draft', published_at: null } });
  const { items } = await c.get('/posts');
  const counts = items.map((p: { title: string; counts: unknown }) => [p.title, p.counts]);
  expect(Object.fromEntries(counts)).toEqual({
    Gesehen: { views: 12, likes: 2, comments: 1 },
    Neu: { views: 0, likes: 0, comments: 0 },
    Entwurf: null,
  });
});

it('zeigt je Eintrittsmonat, wie viele geblieben sind', async () => {
  const c = await f.creator();
  const tier = await c.tier('Backstage', 1);
  await h.db.subscription_events.deleteMany({ where: { creator_id: c.id } });
  const event = (subscription_id: string, type: string, day: string) =>
    h.db.subscription_events.create({
      data: { creator_id: c.id, subscription_id, type, occurred_at: at(day) },
    });
  const join = async (name: string, started: string, canceled?: string) => {
    const fan = await f.fan(c, name);
    const subscription_id = await f.subscribe(c, fan.id, tier);
    await h.db.subscription_events.deleteMany({ where: { subscription_id } });
    await event(subscription_id, 'started', started);
    if (canceled) await event(subscription_id, 'canceled', canceled);
    return { ...fan, subscription_id };
  };
  const lea = await join('Lea', '2026-01-10');
  await join('Noah', '2026-01-31', '2026-03-05');
  await join('Kurz', '2026-01-12', '2026-02-01');
  await join('Neu', '2026-04-20');
  // Zu lange her für die Auswertung.
  await join('Alt', '2025-03-31');
  // Geht und kommt wieder: zählt nur im ersten Monat und fehlt dazwischen.
  const ida = await join('Ida', '2026-01-05', '2026-02-20');
  await h.db.subscriptions.update({
    where: { id: ida.subscription_id },
    data: { ended_at: at('2026-02-20') },
  });
  const again = await f.subscribe(c, ida.id, tier);
  await h.db.subscription_events.deleteMany({ where: { subscription_id: again } });
  await event(again, 'started', '2026-04-01');
  await sale(c, lea.id, 800, '2026-01-10', { subscription_id: lea.subscription_id });
  await sale(c, lea.id, 800, '2026-02-10', { subscription_id: lea.subscription_id });

  expect(await cohorts(h.db, c.id, 'Europe/Zurich', at('2026-05-15'))).toEqual([
    { month: '2026-04', members: 1, retained: [], revenue: [] },
    {
      month: '2026-01',
      members: 4,
      // Nach einem Monat fehlt Kurz, nach zweien auch Noah und Ida, nach dreien ist Ida zurück.
      retained: [3, 1, 2],
      revenue: [{ amount_minor: 1600, currency: 'CHF' }],
    },
  ]);
  expect(await (await f.creator()).get('/analytics/cohorts')).toEqual({ items: [] });
});
