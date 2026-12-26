import { wire } from './direct';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { creator, fan } from './fans';
import { ago, fixtures } from './fixtures';
import { code, createHarness, type Harness } from './harness';

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
}, 60_000);
afterAll(() => h?.close());

describe('Willkommensablauf (B-8)', () => {
  const path = '/v1/retention/welcome';
  it('speichert Nachrichten nach Zeitpunkt geordnet', async () => {
    const c = await creator(h);
    expect((await c.request('GET', path)).json()).toEqual({ enabled: false, messages: [] });
    const saved = await c.request('PUT', path, {
      enabled: true,
      messages: [
        { delay_hours: 48, text: 'Zwei' },
        { delay_hours: 0, text: '  Eins ' },
      ],
    });
    const flow = {
      enabled: true,
      messages: [
        { delay_hours: 0, text: 'Eins' },
        { delay_hours: 48, text: 'Zwei' },
      ],
    };
    expect(saved.json()).toEqual(flow);
    expect((await c.request('GET', path)).json()).toEqual(flow);
    expect((await c.request('PUT', path, { enabled: false, messages: [] })).statusCode).toBe(200);
    expect(await h.db.automations.count({ where: { creator_id: c.id } })).toBe(1);
  });

  it('lehnt leere und zu viele Nachrichten ab', async () => {
    const c = await creator(h);
    const put = async (body: object) => code(await c.request('PUT', path, body))[0];
    const message = { delay_hours: 0, text: 'Hallo' };
    expect(await put({ enabled: true, messages: [] })).toBe(422);
    expect(await put({ enabled: true, messages: [{ delay_hours: 0, text: '  ' }] })).toBe(422);
    expect(await put({ enabled: true, messages: Array(6).fill(message) })).toBe(422);
    const visitor = await fan(h);
    expect(code(await visitor.request('GET', path))).toEqual([403, 'creator_required']);
  });
});

it('zählt eine automatische Nachricht nicht als Antwort', async () => {
  const c = await creator(h);
  const lea = await fan(h);
  await h.db.creator_features.create({ data: { creator_id: c.id, feature: 'inbox', enabled: true } });
  await h.db.follows.create({ data: { creator_id: c.id, user_id: lea.user.id } });
  const talk = (
    await lea.request('POST', '/v1/conversations', {
      creator_id: c.id,
      ...(await wire(h, lea, { creator_id: c.id, user_id: lea.user.id }, 'Frage?')),
    })
  ).json();
  await h.db.messages.create({
    data: {
      creator_id: c.id,
      conversation_id: talk.id,
      sender_user_id: c.user.id,
      from_creator: true,
      automatic: true,
      body: 'Willkommen',
    },
  });
  const open = async () =>
    (await c.request('GET', '/v1/conversations?as=creator&filter=unanswered')).json().items;
  const attach = async () => (await lea.request('GET', `/v1/creators/${c.handle}/contact`)).json().can_attach;
  expect(await open()).toMatchObject([
    { id: talk.id, last_message: { body: 'Willkommen', automatic: true } },
  ]);
  expect(await attach()).toBe(false);
  await c.request('POST', `/v1/conversations/${talk.id}/messages`, await wire(h, c, talk.id, 'Antwort'));
  expect(await open()).toEqual([]);
  expect(await attach()).toBe(true);
});

describe('Sinkende Aktivität (B-7)', () => {
  const daysAgo = (n: number) =>
    new Date(new Date(Date.now() - n * 24 * 3600_000).toISOString().slice(0, 10));
  const names = (list: { items: { name: string }[] }) => list.items.map((m) => m.name).sort();

  it('findet Mitglieder, die seltener da sind, und vergisst sie nach einer Nachricht in den Aufgaben', async () => {
    const f = fixtures(h);
    const c = await f.creator();
    const tier = await c.tier('Backstage', 1);
    const member = async (name: string, days: number[], options = {}) => {
      const { id } = await f.fan(c, name, { since: ago(4) });
      const subscription = await f.subscribe(c, id, tier, { months: 4, ...options });
      await h.db.member_activity.createMany({
        data: days.map((n) => ({ creator_id: c.id, user_id: id, day: daysAgo(n) })),
      });
      return { id, subscription };
    };
    const lea = await member('Lea', [5, 32, 35, 40]);
    await member('Weg', [60, 65, 70]);
    await member('Treu', [2, 5, 9, 32, 35, 40]);
    await member('Neu', [2, 40, 45]);
    await member('Ende', [32, 35, 40], { status: 'canceled', ended_at: ago(0.1) });
    const leaving = await member('Kündigt', [32, 35, 40]);
    await h.db.subscriptions.update({
      where: { id: leaving.subscription },
      data: { cancel_at_period_end: true },
    });

    expect(names(await c.get('/members?at_risk=true'))).toEqual(['Lea', 'Weg']);
    expect((await c.get(`/members/${lea.id}`)).member.at_risk).toBe(true);
    const segment = await c.request('POST', '/v1/segments', { name: 'Seltener', filter: { at_risk: true } });
    expect(segment.json()).toMatchObject({ filter: { at_risk: true }, member_count: 2 });
    const task = async () =>
      (await c.get('/studio/home')).tasks.find((t: { kind: string }) => t.kind === 'members_fading');
    expect(await task()).toMatchObject({
      title: '2 Mitglieder sind seltener da als früher',
      target_path: '/studio/mitglieder?sinkt=true',
    });

    const sent = await c.request(
      'POST',
      `/v1/members/${lea.id}/messages`,
      await wire(h, c, { creator_id: c.id, user_id: lea.id }, 'Alles gut bei dir?'),
    );
    expect(sent.statusCode).toBe(201);
    expect(sent.json()).toMatchObject({
      fan_name: 'Lea',
      last_message: { body: null, seal: expect.any(String) },
    });
    expect(await task()).toMatchObject({ title: 'Ein Mitglied ist seltener da als früher' });
  });

  it('schreibt nur Mitgliedern zuerst und nicht in gesperrte Gespräche', async () => {
    const f = fixtures(h);
    const c = await f.creator();
    const tier = await c.tier('Backstage', 1);
    const { id: user_id } = await f.fan(c, 'Noah');
    const write = async () =>
      code(
        await c.request(
          'POST',
          `/v1/members/${user_id}/messages`,
          await wire(h, c, { creator_id: c.id, user_id }, 'Hallo'),
        ),
      )[0];
    expect(await write()).toBe(404);
    await f.subscribe(c, user_id, tier);
    expect(await write()).toBe(201);
    await h.db.conversations.updateMany({ where: { user_id }, data: { blocked_at: new Date() } });
    expect(await write()).toBe(409);
  });

  it('hält nur Tage von Mitgliedern fest', async () => {
    const f = fixtures(h);
    const c = await f.creator();
    const tier = await c.tier('Backstage', 1);
    const { handle } = await h.db.creators.findUniqueOrThrow({ where: { id: c.id } });
    const reader = await h.signIn(`leserin-${c.id.slice(-8)}@example.com`);
    const visit = async () => {
      expect((await reader.request('POST', '/v1/visits', { handle })).statusCode).toBe(204);
      return h.db.member_activity.count({ where: { creator_id: c.id } });
    };
    expect(await visit()).toBe(0);
    await f.subscribe(c, reader.user.id, tier);
    expect(await visit()).toBe(1);
    expect(await visit()).toBe(1);
    expect((await c.request('POST', '/v1/visits', { handle })).statusCode).toBe(204);
    expect(await h.db.member_activity.count({ where: { creator_id: c.id } })).toBe(1);
  });
});

it('schaltet das Angebot zum Jahresabo ein und aus (B-6)', async () => {
  const c = await creator(h);
  const path = '/v1/retention/offers';
  expect((await c.request('GET', path)).json()).toEqual({ annual: true });
  expect((await c.request('PUT', path, { annual: false })).json()).toEqual({ annual: false });
  expect((await c.request('GET', path)).json()).toEqual({ annual: false });
});

it('speichert die Angebote zur Rückkehr je Zeitpunkt (B-4)', async () => {
  const c = await creator(h);
  const path = '/v1/retention/win-back';
  const put = (steps: object[]) => c.request('PUT', path, { steps });
  expect((await c.request('GET', path)).json()).toEqual({ steps: [] });
  const steps = [
    { days: 30, percent: 10, months: 1 },
    { days: 90, percent: 50, months: 3 },
  ];
  expect((await put(steps.toReversed())).json()).toEqual({ steps });
  expect((await put([steps[0]!, steps[0]!])).statusCode).toBe(422);
  expect((await put([{ days: 45, percent: 10, months: 1 }])).statusCode).toBe(422);
  expect((await put([])).json()).toEqual({ steps: [] });
});

it('verwaltet Treue-Belohnungen und zeigt Abzeichen (B-5)', async () => {
  const [c, other, lea] = [await creator(h), await creator(h), await fan(h)];
  const path = '/v1/retention/loyalty';
  const post = await h.db.posts.create({
    data: {
      creator_id: c.id,
      type: 'text',
      title: 'Bonus',
      slug: 'bonus',
      status: 'published',
      published_at: new Date(),
    },
  });
  const rule = { months: 3, message: ' Danke, {name}! ', reward: { type: 'post', post_id: post.id } };
  const add = await c.request('POST', path, rule);
  expect(add.statusCode).toBe(201);
  const [saved] = add.json().rules;
  expect(saved).toEqual({ ...rule, id: saved.id, message: 'Danke, {name}!', title: 'Bonus', granted: 0 });
  // Fremde Beiträge und Regeln bleiben fremd.
  expect((await other.request('POST', path, rule)).statusCode).toBe(422);
  const badge = { months: 6, message: null, reward: { type: 'badge', badge: 'Treu' } };
  expect((await other.request('PUT', `${path}/${saved.id}`, badge)).statusCode).toBe(404);
  expect((await other.request('DELETE', `${path}/${saved.id}`)).statusCode).toBe(404);
  expect(
    (await c.request('POST', path, { ...badge, reward: { type: 'badge', badge: ' ' } })).statusCode,
  ).toBe(422);
  const changed = (await c.request('PUT', `${path}/${saved.id}`, badge)).json().rules;
  expect(changed).toEqual([{ ...badge, id: saved.id, title: 'Treu', granted: 0 }]);

  const tier = await h.db.tiers.create({ data: { creator_id: c.id, name: 'Eins', rank: 1 } });
  const price = await h.db.prices.create({
    data: {
      creator_id: c.id,
      tier_id: tier.id,
      currency: 'CHF',
      billing_interval: 'month',
      amount_minor: 900,
    },
  });
  await h.db.subscriptions.create({
    data: {
      creator_id: c.id,
      user_id: lea.user.id,
      tier_id: tier.id,
      price_id: price.id,
      currency: 'CHF',
      status: 'active',
      created_at: new Date(Date.now() - 200 * 24 * 3600_000),
      current_period_start: new Date(),
      current_period_end: new Date(Date.now() + 9 * 24 * 3600_000),
      stripe_subscription_id: 'sub_treu',
    },
  });
  const reach = async (months: number) =>
    (await c.request('GET', `${path}/reach?months=${months}`)).json().members;
  expect([await reach(6), await reach(7)]).toEqual([1, 0]);
  await h.db.loyalty_grants.create({
    data: { rule_id: saved.id, user_id: lea.user.id, creator_id: c.id },
  });
  const badges = async () => (await lea.request('GET', '/v1/subscriptions')).json().items[0].badges;
  expect(await badges()).toEqual(['Treu']);
  // Dasselbe steht neben Kommentaren, im Chat und im Profil (C-4).
  await h.db.post_access_rules.create({ data: { creator_id: c.id, post_id: post.id, kind: 'public' } });
  await h.db.follows.create({ data: { creator_id: c.id, user_id: lea.user.id } });
  const comment = await lea.request('POST', `/v1/posts/${post.id}/comments`, { body: 'Hallo' });
  expect(comment.json().author).toMatchObject({ is_creator: false, loyalty: ['Treu'] });
  const chat = (await c.request('POST', '/v1/forums', { kind: 'chat', name: 'Runde' })).json();
  const message = await lea.request('POST', `/v1/chats/${chat.id}/messages`, {
    blocks: [{ kind: 'paragraph', content: { text: 'Hallo' } }],
  });
  expect(message.json().author.loyalty).toEqual(['Treu']);
  const profile = await c.request('GET', `/v1/creators/${c.handle}/community/members/${lea.user.id}`);
  expect(profile.json().loyalty).toEqual(['Treu']);
  expect((await c.request('GET', path)).json().rules[0].granted).toBe(1);
  expect((await c.request('DELETE', `${path}/${saved.id}`)).statusCode).toBe(204);
  expect((await c.request('GET', path)).json()).toEqual({ rules: [] });
  expect(await badges()).toEqual([]);
});
