import { createDiscord } from '@aera/core/discord';
import { createFakeDiscord } from '@aera/core/testing-discord';
import { syncDiscord } from '@aera/db/discord';
import { anonymizeAccount } from '@aera/db/deletion';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { creator, fan, type Client } from './fans';
import { createHarness, ORIGIN, type Harness } from './harness';

const fake = createFakeDiscord();
const start = structuredClone(fake.state);
const discord = createDiscord(
  { WEB_ORIGIN: ORIGIN, DISCORD_CLIENT_ID: 'app', DISCORD_CLIENT_SECRET: 'geheim', DISCORD_BOT_TOKEN: 'bot' },
  fake.fetch,
);
let h: Harness;
beforeAll(async () => {
  h = await createHarness({ discord });
}, 60_000);
afterAll(() => h?.close());
beforeEach(async () => {
  await h.db.discord_servers.deleteMany();
  await h.db.discord_accounts.deleteMany();
  Object.assign(fake.state, structuredClone(start));
});

const GOLD = '10003';
const SILVER = '10004';
const problems: unknown[] = [];
const sync = () => syncDiscord(h.db, discord, (err) => problems.push(err));

/** Geht zu Discord und kommt mit einem Code zurück. */
async function visit(client: Client, path: string, answer = 'code=abc') {
  const go = await client.request('GET', `/v1/discord/${path}`);
  if (go.statusCode !== 302) return `${go.statusCode}`;
  const target = new URL(go.headers.location!);
  const back = await client.request(
    'GET',
    `/v1/discord/callback?${answer}&state=${target.searchParams.get('state')}`,
  );
  const url = new URL(back.headers.location!);
  return `${url.pathname} ${url.searchParams.get('discord')}`;
}
async function setup() {
  const c = await creator(h);
  const [silver, gold] = await Promise.all(
    [1, 2].map((rank) =>
      h.db.tiers.create({ data: { creator_id: c.id, name: `Stufe ${rank}`, rank, status: 'published' } }),
    ),
  );
  expect(await visit(c, 'start')).toBe('/studio/discord verbunden');
  const saved = await c.request('PUT', '/v1/discord/roles', {
    items: [
      { tier_id: silver!.id, role_id: SILVER },
      { tier_id: gold!.id, role_id: GOLD },
    ],
  });
  expect(saved.statusCode).toBe(200);
  return { c, silver: silver!, gold: gold! };
}
const give = (creator_id: string, client: Client, tier: { id: string }) =>
  h.db.entitlements.create({
    data: {
      user_id: client.user.id,
      creator_id,
      resource_type: 'tier',
      resource_id: tier.id,
      source_type: 'manual',
      starts_at: new Date(Date.now() - 1000),
    },
  });

it('verbindet einen Server und ordnet Stufen Rollen zu', async () => {
  const c = await creator(h);
  expect((await c.request('GET', '/v1/discord')).json()).toEqual({ available: true, server: null });
  const go = new URL((await c.request('GET', '/v1/discord/start')).headers.location!);
  expect(go.origin + go.pathname).toBe('https://discord.com/oauth2/authorize');
  expect(Object.fromEntries(go.searchParams)).toMatchObject({
    client_id: 'app',
    scope: 'identify bot',
    permissions: '268435457',
    redirect_uri: `${ORIGIN}/v1/discord/callback`,
  });
  expect(await visit(c, 'start', 'error=access_denied')).toBe('/studio/discord abgebrochen');
  expect(await visit(c, 'start')).toBe('/studio/discord verbunden');
  // Verwaltete Rollen und jene für alle fehlen, die höhere lässt sich nicht vergeben.
  const { server } = (await c.request('GET', '/v1/discord')).json();
  expect(server).toMatchObject({ name: 'Miras Runde', status: 'active', mappings: [], member_count: 0 });
  expect(server.roles.map((r: { name: string; assignable: boolean }) => [r.name, r.assignable])).toEqual([
    ['Moderation', false],
    ['Gold', true],
    ['Silber', true],
  ]);
  const tier = await h.db.tiers.create({ data: { creator_id: c.id, name: 'Gold', rank: 1 } });
  const put = async (role_id: string, tier_id = tier.id) => {
    const response = await c.request('PUT', '/v1/discord/roles', { items: [{ tier_id, role_id }] });
    return [response.statusCode, response.json().code ?? 'ok'];
  };
  expect(await put('10001')).toEqual([422, 'role_too_high']);
  expect((await put('99999'))[0]).toBe(422);
  expect(await put(GOLD)).toEqual([200, 'ok']);

  // Ein Server gehört nur zu einer Seite.
  const other = await creator(h);
  expect(await visit(other, 'start')).toBe('/studio/discord vergeben');
  expect(
    (await other.request('PUT', '/v1/discord/roles', { items: [{ tier_id: tier.id, role_id: GOLD }] }))
      .statusCode,
  ).toBe(422);

  // Der Bot ist hinausgeworfen; nach dem erneuten Verbinden gilt die Zuordnung weiter.
  fake.state.kicked = true;
  expect((await c.request('GET', '/v1/discord')).json().server).toMatchObject({
    status: 'disconnected',
    roles: null,
  });
  fake.state.kicked = false;
  expect(await visit(c, 'start')).toBe('/studio/discord verbunden');
  expect((await c.request('GET', '/v1/discord')).json().server.mappings).toMatchObject([
    { role_id: GOLD, failed: false },
  ]);
  expect((await c.request('DELETE', '/v1/discord')).statusCode).toBe(204);
  expect(fake.state.left).toEqual(['90001']);
});

it('lässt Mitglieder hinein und hält ihre Rollen nach', async () => {
  const { c, silver, gold } = await setup();
  const lea = await fan(h, 'Lea');
  expect((await lea.request('GET', '/v1/me/discord')).json()).toEqual({ account: null, items: [] });
  // Ohne passende Stufe führt kein Weg hinein.
  expect(await visit(lea, `join/${c.handle}`)).toBe('404');
  const first = await give(c.id, lea, silver);
  expect(await visit(lea, `join/${c.handle}`)).toBe('/mitgliedschaften beigetreten');
  expect(fake.state.members).toEqual({ 70001: [SILVER] });
  // Einmal beim Verbinden, einmal beim Beitritt.
  expect(fake.state.revoked).toEqual(['zugang', 'zugang']);
  expect((await lea.request('GET', '/v1/me/discord')).json()).toMatchObject({
    account: { name: 'lea' },
    items: [{ creator: { handle: c.handle }, server: 'Miras Runde', joined: true }],
  });
  expect((await c.request('GET', '/v1/discord')).json().server.member_count).toBe(1);

  // Wechsel der Stufe. Eine Rolle, die nicht von uns kommt, bleibt.
  fake.state.members['70001']!.push('10009');
  await h.db.entitlements.update({
    where: { id: first.id },
    data: { revoked_at: new Date(), revoke_reason: 'manual' },
  });
  const second = await give(c.id, lea, gold);
  await sync();
  expect(fake.state.members['70001']!.sort()).toEqual([GOLD, '10009']);
  const before = fake.state.requests.length;
  await sync();
  expect(fake.state.requests.length).toBe(before);

  // Nach dem Ende verschwindet die Rolle, die Person bleibt auf dem Server.
  await h.db.entitlements.update({ where: { id: second.id }, data: { ends_at: new Date() } });
  await sync();
  expect(fake.state.members['70001']).toEqual(['10009']);

  // Dasselbe Konto bei Discord geht nur an eine Person.
  const tom = await fan(h, 'Tom');
  await give(c.id, tom, gold);
  expect(await visit(tom, `join/${c.handle}`)).toBe('/mitgliedschaften konto_vergeben');
});

it('nimmt die Rollen weg, wenn jemand das Konto trennt oder löscht', async () => {
  const { c, gold } = await setup();
  for (const leaveBy of ['trennen', 'löschen']) {
    const lea = await fan(h, 'Lea');
    await give(c.id, lea, gold);
    expect(await visit(lea, `join/${c.handle}`)).toBe('/mitgliedschaften beigetreten');
    expect(fake.state.members['70001']).toEqual([GOLD]);
    if (leaveBy === 'trennen') expect((await lea.request('DELETE', '/v1/me/discord')).statusCode).toBe(204);
    else await h.db.$transaction((tx) => anonymizeAccount(tx, lea.user.id, new Date()));
    expect(await h.db.discord_accounts.count()).toBe(0);
    await sync();
    expect(fake.state.members['70001']).toEqual([]);
    expect(await h.db.discord_members.count()).toBe(0);
  }
});

it('kommt mit dem zurecht, was bei Discord schiefgeht', async () => {
  const { c, silver, gold } = await setup();
  const lea = await fan(h, 'Lea');
  const access = await give(c.id, lea, gold);
  fake.state.refuse = { status: 403, code: 40007 };
  expect(await visit(lea, `join/${c.handle}`)).toBe('/mitgliedschaften gesperrt');
  expect(await h.db.discord_members.count()).toBe(0);
  fake.state.refuse = null;
  await visit(lea, `join/${c.handle}`);

  // Die Rolle steht inzwischen zu hoch: Der Creator erfährt es, und erst nach einer Stunde versuchen wir es wieder.
  await h.db.entitlements.update({
    where: { id: access.id },
    data: { revoked_at: new Date(), revoke_reason: 'manual' },
  });
  await give(c.id, lea, silver);
  fake.state.roles.find((r) => r.id === SILVER)!.position = 8;
  await sync();
  expect(fake.state.members['70001']).toEqual([]);
  const mappings = async () =>
    (await c.request('GET', '/v1/discord'))
      .json()
      .server.mappings.filter((m: { failed: boolean }) => m.failed);
  expect(await mappings()).toMatchObject([{ tier_id: silver.id }]);
  fake.state.roles.find((r) => r.id === SILVER)!.position = 2;
  await sync();
  expect(fake.state.members['70001']).toEqual([]);
  await h.db.discord_members.updateMany({ data: { retry_at: new Date() } });
  await sync();
  expect(fake.state.members['70001']).toEqual([SILVER]);
  expect(await mappings()).toEqual([]);

  // Bremst Discord, bleibt alles, wie es ist.
  await h.db.entitlements.updateMany({
    where: { user_id: lea.user.id },
    data: { revoked_at: new Date(), revoke_reason: 'manual' },
  });
  fake.state.refuse = { status: 429, code: 0 };
  await sync();
  expect(await h.db.discord_members.findFirst()).toMatchObject({ role_ids: [SILVER], retry_at: null });
  fake.state.refuse = null;

  // Wer den Server verlassen hat, kann später nochmals beitreten.
  fake.state.members = {};
  await sync();
  expect(await h.db.discord_members.count()).toBe(0);
  await give(c.id, lea, silver);
  await visit(lea, `join/${c.handle}`);
  expect(fake.state.members['70001']).toEqual([SILVER]);

  // Fliegt der Bot vom Server, gilt die Verbindung als getrennt.
  await h.db.entitlements.updateMany({
    where: { user_id: lea.user.id },
    data: { revoked_at: new Date(), revoke_reason: 'manual' },
  });
  fake.state.kicked = true;
  await sync();
  expect(await h.db.discord_servers.findFirst()).toMatchObject({ status: 'disconnected' });
});

it('nimmt keine fremde Rückkehr an', async () => {
  const c = await creator(h);
  const go = await c.request('GET', '/v1/discord/start');
  const state = new URL(go.headers.location!).searchParams.get('state');
  const other = await creator(h);
  const back = await other.request('GET', `/v1/discord/callback?code=abc&state=${state}`);
  expect(back.headers.location).toBe(`${ORIGIN}/studio/discord?discord=abgelaufen`);
  expect(await h.db.discord_servers.count()).toBe(0);
});
