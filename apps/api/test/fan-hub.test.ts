import { randomUUID } from 'node:crypto';
import type { FanHub } from '@aera/core/fan-hub';
import { blank } from '@aera/core/episodes';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { creator, fan, type Client } from './fans';
import { createHarness, type Harness } from './harness';

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
}, 60_000);
afterAll(() => h?.close());
const path = '/v1/me/fan-hub';
async function load(client: Client): Promise<FanHub> {
  const response = await client.request('GET', path);
  expect(response.statusCode, response.body).toBe(200);
  expect(response.headers['cache-control']).toContain('no-store');
  return response.json();
}
const empty = {
  courses: [],
  exclusive: [],
  appointments: [],
  announcements: [],
  live: [],
  orders: [],
  memberships: [],
  pass: { saved: 0, rewards: 0 },
};
const later = (minutes: number) => new Date(Date.now() + minutes * 60_000);

it('zeigt nur eigene, noch gültige Freischaltungen und verrät gesperrte Titel nicht', async () => {
  expect((await h.app.inject({ method: 'GET', url: path })).statusCode).toBe(401);
  const c = await creator(h),
    lea = await fan(h),
    other = await fan(h);
  const creator_id = c.id,
    user_id = lea.user.id;
  const tier = await h.db.tiers.create({
    data: { creator_id, name: 'Plus', rank: 1, status: 'published', benefits: ['Proben besuchen'] },
  });
  const post = await h.db.posts.create({
    data: {
      creator_id,
      type: 'text',
      title: 'Exklusiv',
      slug: 'extra',
      status: 'published',
      published_at: later(-1),
      post_access_rules: { create: { kind: 'tier', tiers: { connect: { id: tier.id } } } },
    },
  });
  const granted = await h.db.entitlements.create({
    data: {
      creator_id,
      user_id,
      resource_type: 'tier',
      resource_id: tier.id,
      source_type: 'subscription',
      source_id: randomUUID(),
    },
  });
  const hub = await load(lea);
  expect(hub.exclusive).toMatchObject([{ id: post.id, slug: 'extra' }]);
  expect(hub.memberships).toMatchObject([{ title: 'Plus', benefits: ['Proben besuchen'] }]);
  expect(await load(other)).toEqual(empty);
  expect(await load(c)).toEqual(empty);
  await h.db.follows.create({ data: { user_id, creator_id } });
  await h.db.entitlements.update({
    where: { id: granted.id },
    data: { revoked_at: new Date(), revoke_reason: 'refund' },
  });
  expect(await load(lea)).toEqual(empty);
});

it('setzt nur offene Kurse mit jetzt verfügbarer, unfertiger Lektion fort', async () => {
  const c = await creator(h),
    lea = await fan(h);
  const creator_id = c.id,
    user_id = lea.user.id;
  const { id: course_id } = await h.db.courses.create({
    data: { creator_id, name: 'Zeichnen', slug: 'zeichnen', status: 'published', published_at: later(-10) },
  });
  const { id: module_id } = await h.db.modules.create({
    data: { creator_id, course_id, title: 'Aufbau', position: 0 },
  });
  const { id: lesson_id } = await h.db.lessons.create({
    data: { creator_id, course_id, module_id, title: 'Linien', position: 0, kind: 'text' },
  });
  await h.db.entitlements.create({
    data: {
      creator_id,
      user_id,
      resource_type: 'course',
      resource_id: course_id,
      source_type: 'order',
      source_id: randomUUID(),
    },
  });
  expect((await load(lea)).courses).toEqual([]);
  await h.db.lesson_progress.create({ data: { user_id, creator_id, course_id, lesson_id } });
  expect((await load(lea)).courses).toMatchObject([{ id: course_id, lessons: 1, done: 0 }]);
  await h.db.modules.update({ where: { id: module_id }, data: { release_at: later(60) } });
  expect((await load(lea)).courses).toEqual([]);
  await h.db.modules.update({ where: { id: module_id }, data: { release_at: null } });
  await h.db.lesson_progress.update({
    where: { user_id_lesson_id: { user_id, lesson_id } },
    data: { completed_at: new Date() },
  });
  expect((await load(lea)).courses).toEqual([]);
});

it('begrenzt Live und Ankündigungen auf veröffentlichte, sichtbare Quellen und hält Notizen privat', async () => {
  const c = await creator(h),
    lea = await fan(h);
  const creator_id = c.id,
    user_id = lea.user.id;
  await h.db.follows.create({ data: { user_id, creator_id } });
  await h.db.creator_features.create({ data: { creator_id, feature: 'stream_tools', enabled: true } });
  const { id } = await h.db.integration_accounts.create({
    data: {
      creator_id,
      platform: 'twitch',
      login: 'atelier',
      external_id: '12',
      title: 'Atelier',
      live_started_at: later(-5),
      chat_command: '!atelier',
      chat_text: 'Intern',
    },
  });
  const { id: episode_id } = await h.db.creator_episodes.create({
    data: {
      creator_id,
      content: { ...blank('cooking'), title: 'Pasta' },
      published_at: later(-2),
      started_at: later(-1),
    },
  });
  await h.db.episode_progress.create({
    data: { episode_id, user_id, note: 'Privat', guide: 'test', servings: 1 },
  });
  const date = later(3000).toISOString().slice(0, 10);
  const { id: page_id } = await h.db.pages.create({ data: { creator_id, kind: 'links' } });
  await h.db.page_sections.createMany({
    data: [
      {
        creator_id,
        page_id,
        kind: 'dates',
        position: 1,
        content: {
          items: [
            { date, title: 'Kochstream' },
            { date: '2000-01-01', title: 'Alt' },
          ],
        },
      },
      {
        creator_id,
        page_id,
        kind: 'dates',
        position: 2,
        content: { from: later(50).toISOString(), items: [{ date, title: 'Später' }] },
      },
      {
        creator_id,
        page_id,
        kind: 'dates',
        position: 3,
        is_visible: false,
        content: { items: [{ date, title: 'Versteckt' }] },
      },
    ],
  });
  const initial = await load(lea);
  expect(initial.live).toMatchObject([{ title: 'Pasta' }, { url: 'https://www.twitch.tv/atelier' }]);
  expect(initial.pass).toEqual({ saved: 1, rewards: 0 });
  expect(initial.announcements).toMatchObject([{ title: 'Kochstream', date }]);
  expect(JSON.stringify(initial)).not.toMatch(/Privat|Intern/);
  expect(await load(await fan(h))).toEqual(empty);
  const streamFeature = { creator_id, feature: 'stream_tools' };
  await h.db.creator_features.updateMany({ where: streamFeature, data: { enabled: false } });
  expect((await load(lea)).live).toEqual([]);
  await h.db.creator_features.updateMany({ where: streamFeature, data: { enabled: true } });
  await h.db.integration_accounts.update({ where: { id }, data: { show_live: false } });
  expect((await load(lea)).live).toMatchObject([{ title: 'Pasta' }]);
  await h.db.creator_episodes.update({ where: { id: episode_id }, data: { ended_at: new Date() } });
  expect((await load(lea)).live).toEqual([]);
});

it('sortiert nur gebuchte, laufende oder kommende Termine und öffnet bezahlte, unerledigte Sendungen', async () => {
  const c = await creator(h),
    lea = await fan(h);
  const creator_id = c.id,
    user_id = lea.user.id;
  const order = () =>
    h.db.orders.create({
      data: { creator_id, user_id, status: 'paid', currency: 'CHF', total_minor: 1200, paid_at: new Date() },
    });
  const { id: booking_type_id } = await h.db.booking_types.create({
    data: { creator_id, title: 'Privatstunde', minutes: 30 },
  });
  const meeting = { creator_id, cancel_hours: 24 };
  const call = await h.db.bookings.create({
    data: {
      ...meeting,
      user_id,
      order_id: (await order()).id,
      booking_type_id,
      title: 'Training',
      minutes: 30,
      status: 'booked',
      starts_at: later(120),
      ends_at: later(150),
      topic: 'Privat',
    },
  });
  const group = await h.db.group_sessions.create({
    data: {
      ...meeting,
      title: 'Workshop',
      status: 'published',
      seats: 10,
      starts_at: later(-1),
      ends_at: later(30),
    },
  });
  const seat = await h.db.group_seats.create({
    data: { ...meeting, user_id, session_id: group.id, order_id: (await order()).id, status: 'booked' },
  });
  const shipment = async (status: string) =>
    h.db.shipments.create({
      data: {
        creator_id,
        order_id: (await order()).id,
        status,
        postage: 0,
        details: { pickup: true, lines: [{ name: 'Shirt' }], address: { name: 'Privat' } },
      },
    });
  const open = await shipment('ready');
  const done = await shipment('done');
  const hub = await load(lea);
  expect(hub.appointments).toMatchObject([
    { id: group.id, kind: 'group' },
    { id: call.id, kind: 'call' },
  ]);
  expect(hub.orders).toMatchObject([
    { id: open.order_id, title: 'Shirt', pickup: true, before: done.order_id },
  ]);
  expect(JSON.stringify(hub)).not.toContain('Privat');
  expect(await load(await fan(h))).toEqual(empty);
  await h.db.group_seats.update({ where: { id: seat.id }, data: { removed_at: new Date() } });
  await h.db.bookings.update({ where: { id: call.id }, data: { closed_at: new Date() } });
  expect((await load(lea)).appointments).toEqual([]);
});
