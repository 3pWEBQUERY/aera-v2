import { randomUUID } from 'node:crypto';
import { addDays, fromLocal } from '@aera/core/time';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { today } from '../src/lib/analytics';
import { creator, fan, type Client } from './fans';
import { createHarness, spec, type Harness } from './harness';

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
});
afterAll(() => h?.close());

type Creator = Awaited<ReturnType<typeof creator>>;
const ZONE = 'Europe/Zurich';
/** Mittag vor so vielen Tagen; heute ist es gerade eben. */
const ago = (days: number) =>
  days ? fromLocal(addDays(today(ZONE), -days), '12:00', ZONE) : new Date(Date.now() - 1000);
const get = async (client: Client, path: string) => (await client.request('GET', `/v1/studio${path}`)).json();

async function pay(
  c: Creator,
  user_id: string,
  gross_minor: number,
  days: number,
  item: { kind: string; post_id?: string; course_id?: string } | { subscription_id: string },
  currency: 'CHF' | 'EUR' = 'CHF',
) {
  const order =
    'kind' in item &&
    (await h.db.orders.create({
      data: {
        creator_id: c.id,
        user_id,
        currency,
        total_minor: gross_minor,
        status: 'paid',
        order_items: { create: { ...item, amount_minor: gross_minor } },
      },
    }));
  return h.db.payments.create({
    data: {
      creator_id: c.id,
      user_id,
      ...(order ? { order_id: order.id } : (item as { subscription_id: string })),
      status: 'succeeded',
      method: 'card',
      currency,
      gross_minor,
      paid_at: ago(days),
    },
  });
}
async function subscribe(c: Creator, user_id: string, started: number, canceled?: number) {
  const tier = await h.db.tiers.create({
    data: {
      creator_id: c.id,
      name: 'Atelier',
      rank: await h.db.tiers.count({ where: { creator_id: c.id } }),
      status: 'published',
    },
  });
  const price = await h.db.prices.create({
    data: {
      creator_id: c.id,
      tier_id: tier.id,
      currency: 'CHF',
      amount_minor: 1200,
      billing_interval: 'month',
    },
  });
  const { id } = await h.db.subscriptions.create({
    data: {
      creator_id: c.id,
      user_id,
      tier_id: tier.id,
      price_id: price.id,
      currency: 'CHF',
      stripe_subscription_id: `sub_${randomUUID()}`,
      status: canceled === undefined ? 'active' : 'canceled',
      ended_at: canceled === undefined ? null : ago(canceled),
      subscription_events: {
        create: [
          { type: 'started', occurred_at: ago(started) },
          ...(canceled === undefined ? [] : [{ type: 'canceled', occurred_at: ago(canceled) }]),
        ],
      },
    },
  });
  return id;
}
async function helper(c: Creator, role: string) {
  const client = await fan(h, 'Tom');
  await h.db.creator_plans.upsert({
    where: { creator_id: c.id },
    create: { creator_id: c.id, plan_code: 'pro', status: 'active', stripe_subscription_id: `sub_${c.id}` },
    update: {},
  });
  await h.db.creator_members.create({
    data: {
      creator_id: c.id,
      user_id: client.user.id,
      email: client.user.email,
      roles: [role],
      invited_by: c.user.id,
      accepted_at: new Date(),
    },
  });
  await h.db.sessions.updateMany({
    where: { user_id: client.user.id },
    data: { mfa_verified_at: new Date(), team_creator_id: c.id },
  });
  return client;
}

it('liefert Umsatz, Mitglieder und Aufrufe je Tag samt Vorperiode', async () => {
  const c = await creator(h);
  const [lea, noah] = [await fan(h, 'Lea'), await fan(h, 'Noah')];
  expect(await get(c, '/overview')).toMatchObject({
    from: addDays(today(ZONE), -13),
    to: today(ZONE),
    days: 7,
    revenue: [],
    members: Array(14).fill(0),
    post_views: Array(14).fill(0),
  });

  await subscribe(c, lea.user.id, 40);
  // Ging und kam wieder: zählt an jedem Tag höchstens einmal.
  await subscribe(c, noah.user.id, 3, 1);
  await subscribe(c, noah.user.id, 1);
  await pay(c, lea.user.id, 500, 0, { kind: 'tip' });
  await pay(c, lea.user.id, 900, 4, { kind: 'tip' });
  await pay(c, lea.user.id, 300, 2, { kind: 'tip' }, 'EUR');
  const refunded = await pay(c, lea.user.id, 700, 4, { kind: 'tip' });
  await h.db.refunds.create({
    data: {
      creator_id: c.id,
      payment_id: refunded.id,
      amount_minor: 200,
      reason: 'requested',
      status: 'succeeded',
    },
  });
  const views = { creator_id: c.id, post_id: c.postId };
  await h.db.post_stats_daily.createMany({
    data: [
      { ...views, day: new Date(today(ZONE)), source: 'direct', views: 5, preview_views: 2 },
      { ...views, day: new Date(today(ZONE)), source: 'instagram', views: 3 },
      { ...views, day: new Date(addDays(today(ZONE), -2)), views: 4 },
    ],
  });

  const all = await get(c, '/overview?days=2');
  expect(all).toEqual({
    from: addDays(today(ZONE), -3),
    to: today(ZONE),
    days: 2,
    revenue: [
      { currency: 'CHF', values: [0, 0, 0, 500] },
      { currency: 'EUR', values: [0, 300, 0, 0] },
    ],
    members: [2, 2, 2, 2],
    post_views: [0, 4, 0, 8],
  });
  const week = await get(c, '/overview?days=3');
  expect(week.revenue[0].values).toEqual([0, 1400, 0, 0, 0, 500]);
  expect(week.members).toEqual([1, 1, 2, 2, 2, 2]);
  expect((await c.request('GET', '/v1/studio/overview?days=91')).statusCode).toBe(400);

  // Das Team sieht nur, was zu seiner Rolle gehört.
  expect(await get(await helper(c, 'moderation'), '/overview?days=2')).toMatchObject({
    revenue: null,
    members: [2, 2, 2, 2],
    post_views: null,
  });
  expect(await get(await helper(c, 'editorial'), '/overview?days=2')).toMatchObject({
    revenue: null,
    post_views: [0, 4, 0, 8],
  });
});

it('reiht auf, was Fans getan haben, je Rolle und seitenweise', async () => {
  const c = await creator(h);
  const [lea, noah] = [await fan(h, 'Lea'), await fan(h, 'Noah')];
  const subscription_id = await subscribe(c, lea.user.id, 9);
  await h.db.follows.create({ data: { creator_id: c.id, user_id: noah.user.id, created_at: ago(8) } });
  await pay(c, lea.user.id, 1200, 7, { subscription_id });
  await pay(c, lea.user.id, 1200, 6, { subscription_id });
  await pay(c, noah.user.id, 500, 5, { kind: 'post', post_id: c.postId });
  const course = await h.db.courses.create({
    data: { creator_id: c.id, name: 'Songwriting', slug: 'songwriting' },
  });
  await pay(c, noah.user.id, 4900, 3, { kind: 'course', course_id: course.id });
  const comment = { creator_id: c.id, post_id: c.postId, body: 'Schön' };
  await h.db.comments.createMany({
    data: [
      { ...comment, user_id: noah.user.id, created_at: ago(4) },
      { ...comment, user_id: c.user.id, created_at: ago(3) },
      { ...comment, user_id: noah.user.id, created_at: ago(3), status: 'hidden' },
    ],
  });
  const { id: conversation_id } = await h.db.conversations.create({
    data: { creator_id: c.id, user_id: noah.user.id, last_message_at: ago(1) },
  });
  const message = { creator_id: c.id, conversation_id };
  await h.db.messages.createMany({
    data: [2, 1].map((days) => ({
      ...message,
      sender_user_id: noah.user.id,
      from_creator: false,
      body: 'Hallo',
      created_at: ago(days),
    })),
  });

  // Nur Lea hat im Konto ein Profilbild gewählt.
  const { id: media_id } = await h.db.media_assets.create({
    data: {
      uploaded_by: lea.user.id,
      kind: 'image',
      purpose: 'avatar',
      status: 'ready',
      storage_key: randomUUID(),
      file_name: 'lea.png',
      mime_type: 'image/png',
      size_bytes: 10,
    },
  });
  await h.db.users.update({ where: { id: lea.user.id }, data: { avatar_media_id: media_id } });

  const all = await get(c, '/activity');
  expect(all.next_cursor).toBeNull();
  expect(all.items).toMatchObject([
    { kind: 'message', fan_name: 'Noah', fan_avatar: null, needs_reply: true, conversation_id, amount: null },
    { kind: 'course', label: 'Songwriting', amount: { amount_minor: 4900, currency: 'CHF' } },
    { kind: 'comment', fan_name: 'Noah', label: 'Hallo' },
    { kind: 'post', label: 'Hallo', amount: { amount_minor: 500, currency: 'CHF' } },
    { kind: 'renewed', fan_name: 'Lea', fan_avatar: { media_id }, label: 'Atelier' },
    { kind: 'joined', fan_name: 'Lea', label: 'Atelier', user_id: lea.user.id },
    { kind: 'follow', fan_name: 'Noah' },
  ]);

  const paged = [];
  let cursor = '';
  do {
    const page = await get(c, `/activity?limit=2${cursor && `&cursor=${cursor}`}`);
    paged.push(...page.items);
    cursor = page.next_cursor ?? '';
  } while (cursor);
  expect(paged).toEqual(all.items);
  expect((await c.request('GET', '/v1/studio/activity?cursor=quatsch')).statusCode).toBe(400);

  await h.db.messages.create({
    data: { ...message, sender_user_id: c.user.id, from_creator: true, body: 'Danke' },
  });
  expect((await get(c, '/activity?limit=1')).items).toMatchObject([{ kind: 'message', needs_reply: false }]);

  const kinds = async (role: string) =>
    (await get(await helper(c, role), '/activity')).items.map((item: { kind: string }) => item.kind);
  expect(await kinds('editorial')).toEqual([]);
  expect(await kinds('moderation')).toEqual(['comment']);
  expect(await kinds('inbox')).toEqual(['message']);
  expect(await kinds('finance')).toEqual(['course', 'post', 'renewed', 'joined']);

  // Ohne zweiten Faktor bleibt verborgen, wer bezahlt hat oder folgt.
  await h.db.passkeys.deleteMany({ where: { user_id: c.user.id } });
  await h.db.sessions.updateMany({ where: { user_id: c.user.id }, data: { mfa_verified_at: null } });
  const hidden = await get(c, '/activity');
  expect(hidden.items.map((item: { fan_name: string | null }) => item.fan_name)).toEqual([
    'Noah',
    null,
    'Noah',
    null,
    null,
    null,
    null,
  ]);
  expect(hidden.items.every((item: { fan_avatar: unknown }) => item.fan_avatar === null)).toBe(true);
});

it('kennt jede Art von Kauf', async () => {
  const [{ rule }] = await h.db.$queryRaw<[{ rule: string }]>`
    select pg_get_constraintdef(oid) as rule from pg_constraint where conname = 'order_items_kind_check'`;
  const kinds = [...rule.matchAll(/'(\w+)'::text/g)].map(([, kind]) => kind);
  expect(kinds).toContain('post');
  // Fehlt eine im Schema, fehlt im Web auch ihr Text, und die Übersicht stürzt ab.
  expect(spec.components.schemas.StudioActivity.properties.kind.enum).toEqual(expect.arrayContaining(kinds));
});
