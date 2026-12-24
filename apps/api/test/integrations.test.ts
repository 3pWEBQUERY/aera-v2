import { type AlertShow } from '@aera/core/alerts';
import { createFakePlatforms } from '@aera/core/testing-channels';
import { checkChannels, processNotice, syncChannel } from '@aera/db/channels';
import { createChannels } from '@aera/core/integrations';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { code, createHarness, ORIGIN, type Harness } from './harness';

const env = {
  WEB_ORIGIN: ORIGIN,
  TWITCH_CLIENT_ID: 'twitch-id',
  TWITCH_CLIENT_SECRET: 'twitch-geheim',
  YOUTUBE_CLIENT_ID: 'youtube-id',
  YOUTUBE_CLIENT_SECRET: 'youtube-geheim',
  KICK_CLIENT_ID: 'kick-id',
  KICK_CLIENT_SECRET: 'kick-geheim',
};
const fake = createFakePlatforms();
const channels = createChannels(env, fake.fetch);
let h: Harness;
beforeAll(async () => {
  h = await createHarness({ channels });
});
afterAll(() => h?.close());
beforeEach(async () => {
  await h.db.integration_accounts.deleteMany();
  Object.assign(fake.state, {
    channel: { twitch: 'mira', kick: 'mira', youtube: 'mira' },
    live: {},
    subscriptions: [],
    said: [],
    revoked: [],
    withdrawn: false,
    refreshes: 0,
    twitchScopes: null,
    stalled: null,
    youtubeLiveOff: false,
  });
  h.jobs.length = 0;
});

let count = 0;
async function creator() {
  const handle = `kanal${++count}`;
  const client = await h.signIn(`${handle}@example.com`);
  const { id } = await h.db.creators.create({
    data: {
      owner_user_id: client.user.id,
      handle,
      name: 'Mira Vale',
      status: 'published',
      onboarding_completed_at: new Date(),
      creator_features: { create: { feature: 'stream_tools', enabled: true } },
      themes: { create: {} },
      pages: { create: { kind: 'home' } },
    },
  });
  return { ...client, id, handle };
}
type Creator = Awaited<ReturnType<typeof creator>>;

async function link(c: Creator, platform = 'twitch', query = '') {
  const start = await c.request('GET', `/v1/integrations/${platform}/start${query}`);
  expect(start.statusCode).toBe(302);
  const target = new URL(start.headers.location!);
  fake.grant(target.href);
  const state = target.searchParams.get('state');
  const done = await c.request('GET', `/v1/integrations/${platform}/callback?code=abc&state=${state}`);
  expect(done.statusCode).toBe(302);
  const back = new URL(done.headers.location!);
  return { target, back, id: back.searchParams.get('verknuepft')!, error: back.searchParams.get('fehler') };
}
const list = async (c: Creator) => (await c.request('GET', '/v1/integrations')).json();
const deps = () => ({
  db: h.db,
  channels,
  webOrigin: ORIGIN,
  notifyAlert: async () => {},
  isNewFollow: async (person: string, eventId: string) => {
    const known = await h.redis.set(`folgt:${person}`, eventId, 'EX', 60, 'NX', 'GET');
    return known === null || known === eventId;
  },
});
const hook = async (platform: string, { payload, headers }: { payload: string; headers: object }) =>
  h.browser().request('POST', `/webhooks/${platform}`, payload, {
    origin: undefined,
    ...(headers as Record<string, string>),
  });
/** Verarbeitet, was der Worker in der Warteschlange fände. */
async function work() {
  for (const [name, id] of h.jobs.splice(0)) {
    if (name === 'channel_sync') await syncChannel(h.db, channels, id);
    if (name === 'channel_notice') await processNotice(deps(), id);
  }
}
const row = (id: string) => h.db.integration_accounts.findUniqueOrThrow({ where: { id } });
const check = () => checkChannels(h.db, channels, ORIGIN, (err) => expect.unreachable(String(err)));

describe('Verknüpfen (SA-1)', () => {
  it('verknüpft einen Kanal und speichert die Tokens verschlüsselt', async () => {
    const c = await creator();
    expect(await list(c)).toEqual({ platforms: ['twitch', 'youtube', 'kick'], items: [] });
    const { target, back, id } = await link(c);
    expect(target.origin + target.pathname).toBe('https://id.twitch.tv/oauth2/authorize');
    expect(Object.fromEntries(target.searchParams)).toMatchObject({
      redirect_uri: `${ORIGIN}/v1/integrations/twitch/callback`,
      scope: 'moderator:read:followers channel:read:subscriptions bits:read',
    });
    expect(back.pathname).toBe('/studio/kanaele');
    expect((await list(c)).items).toMatchObject([
      {
        id,
        platform: 'twitch',
        title: 'MIRA',
        url: 'https://www.twitch.tv/mira',
        status: 'active',
        live: null,
      },
    ]);
    const saved = await row(id);
    expect(Buffer.from(saved.access_token_encrypted!).toString()).not.toContain('zugang');
    await work();
    expect(fake.state.subscriptions.map((s) => s.type)).toEqual([
      'stream.online',
      'stream.offline',
      'channel.follow',
      'channel.subscribe',
      'channel.subscription.gift',
      'channel.subscription.message',
      'channel.cheer',
    ]);
    // Nochmals anmelden ändert nichts.
    await syncChannel(h.db, channels, id);
    expect(fake.state.subscriptions).toHaveLength(7);
  });

  it('nimmt mehrere Kanäle, aber keinen zweimal', async () => {
    const [c, other] = [await creator(), await creator()];
    const first = await link(c);
    expect((await link(c)).id).toBe(first.id);
    await link(c, 'kick');
    await link(c, 'youtube');
    fake.state.channel.twitch = 'zweite';
    await link(c);
    expect((await list(c)).items).toHaveLength(4);
    expect((await link(other)).error).toBe('vergeben');
    expect((await list(other)).items).toEqual([]);
  });

  it('erklärt, warum es nicht ging', async () => {
    const c = await creator();
    fake.state.channel.youtube = null;
    expect((await link(c, 'youtube')).error).toBe('kein_kanal');
    fake.state.youtubeScope = 'openid';
    expect((await link(c, 'youtube')).error).toBe('rechte');
    fake.state.youtubeScope = 'https://www.googleapis.com/auth/youtube.readonly';
    const back = async (query: string) =>
      new URL((await c.request('GET', `/v1/integrations/twitch/callback?${query}`)).headers.location!).search;
    expect(await back('code=abc&state=fremd')).toContain('abgelaufen');
    const start = await c.request('GET', '/v1/integrations/twitch/start');
    const state = new URL(start.headers.location!).searchParams.get('state');
    expect(await back(`error=access_denied&state=${state}`)).toContain('abgebrochen');
  });

  it('gilt nur für die Person, die begonnen hat', async () => {
    const [c, other] = [await creator(), await creator()];
    const start = await c.request('GET', '/v1/integrations/twitch/start');
    const state = new URL(start.headers.location!).searchParams.get('state')!;
    other.cookies.channel_state = state;
    const done = await other.request('GET', `/v1/integrations/twitch/callback?code=abc&state=${state}`);
    expect(done.headers.location).toContain('fehler=abgelaufen');
  });

  it('gibt beim Trennen den Zugang zurück und löscht alles', async () => {
    const c = await creator();
    const { id } = await link(c);
    await work();
    await hook('twitch', fake.twitchHook('channel.follow', { user_id: '7', user_name: 'Noa' }));
    expect((await (await creator()).request('DELETE', `/v1/integrations/${id}`)).statusCode).toBe(404);
    expect((await c.request('DELETE', `/v1/integrations/${id}`)).statusCode).toBe(204);
    expect(fake.state.subscriptions).toEqual([]);
    expect(fake.state.revoked).toHaveLength(1);
    expect(await h.db.integration_events.count()).toBe(0);
  });

  it('trennt auch, wenn die Plattform nicht antwortet', async () => {
    const c = await creator();
    const { id } = await link(c);
    let answer = () => {};
    fake.state.stalled = new Promise((resolve) => (answer = resolve));
    expect((await c.request('DELETE', `/v1/integrations/${id}`)).statusCode).toBe(204);
    expect((await list(c)).items).toEqual([]);
    expect(fake.state.revoked).toEqual([]);
    answer();
    await expect.poll(() => fake.state.revoked).toHaveLength(1);
  });

  it('erneuert ein abgelaufenes Token und merkt, wenn der Zugang entzogen ist', async () => {
    const c = await creator();
    const { id } = await link(c, 'kick');
    await h.db.integration_accounts.update({ where: { id }, data: { access_token_expires_at: new Date(0) } });
    await Promise.all([syncChannel(h.db, channels, id), syncChannel(h.db, channels, id)]);
    expect(fake.state.refreshes).toBe(1);
    fake.state.withdrawn = true;
    await expect(syncChannel(h.db, channels, id)).rejects.toThrow();
    expect((await list(c)).items[0].status).toBe('disconnected');
    fake.state.withdrawn = false;
    expect((await link(c, 'kick')).id).toBe(id);
    expect((await list(c)).items[0].status).toBe('active');
  });
});

describe('Live-Status (SA-2)', () => {
  const live = async (c: Creator) =>
    (await h.browser().request('GET', `/v1/creators/${c.handle}`)).json().live;

  it('zeigt einen Stream auf der Seite, solange er läuft', async () => {
    const c = await creator();
    const { id } = await link(c);
    expect(await live(c)).toEqual([]);
    await hook('twitch', fake.twitchHook('stream.online', { started_at: new Date().toISOString() }));
    await work();
    expect(await live(c)).toMatchObject([
      {
        platform: 'twitch',
        channel: 'MIRA',
        title: null,
        player_url: 'https://player.twitch.tv/?channel=mira&autoplay=true',
      },
    ]);
    // Die Liste von Twitch kennt den Stream erst nach einer Weile.
    await h.db.integration_accounts.updateMany({ data: { live_checked_at: new Date(0) } });
    await check();
    expect(await live(c)).toHaveLength(1);
    fake.state.live['100'] = 'Wir malen';
    await h.db.integration_accounts.updateMany({ data: { live_checked_at: new Date(0) } });
    await check();
    expect(await live(c)).toMatchObject([{ title: 'Wir malen' }]);
    await c.request('PATCH', `/v1/integrations/${id}`, { show_live: false });
    expect(await live(c)).toEqual([]);
    await c.request('PATCH', `/v1/integrations/${id}`, { show_live: true });
    await hook('twitch', fake.twitchHook('stream.offline', {}));
    await work();
    expect(await live(c)).toEqual([]);
  });

  it('zeigt verknüpfte Kanäle auch ohne laufenden Stream', async () => {
    const c = await creator();
    const { id } = await link(c);
    const shown = async () => (await h.browser().request('GET', `/v1/creators/${c.handle}`)).json().channels;
    const channel = { platform: 'twitch', channel: 'MIRA', url: 'https://www.twitch.tv/mira' };
    expect(await live(c)).toEqual([]);
    expect(await shown()).toEqual([channel]);
    await h.db.integration_accounts.update({ where: { id }, data: { status: 'disconnected' } });
    expect(await shown()).toEqual([channel]);
    await c.request('PATCH', `/v1/integrations/${id}`, { show_live: false });
    expect(await shown()).toEqual([]);
    await c.request('PATCH', `/v1/integrations/${id}`, { show_live: true });
    await h.db.creator_features.updateMany({ where: { creator_id: c.id }, data: { enabled: false } });
    expect(await shown()).toEqual([]);
  });

  it('erkennt, dass YouTube keine Livestreams freigeschaltet hat', async () => {
    const c = await creator();
    const { id } = await link(c, 'youtube');
    fake.state.youtubeLiveOff = true;
    const answer = await c.request('POST', `/v1/integrations/${id}/check`);
    expect(code(answer)).toEqual([409, 'live_not_enabled']);
    const reports: unknown[] = [];
    await checkChannels(h.db, channels, ORIGIN, (err) => reports.push(err));
    expect(reports).toEqual([]);
    expect((await list(c)).items[0]).toMatchObject({ status: 'active', live: null });
    expect((await list(c)).items[0].checked_at).not.toBeNull();
  });

  it('fragt YouTube ab, auch auf Wunsch sofort', async () => {
    const c = await creator();
    const { id } = await link(c, 'youtube');
    fake.state.live.youtube = 'Probe';
    const now = await c.request('POST', `/v1/integrations/${id}/check`);
    expect(now.json().live).toMatchObject({
      title: 'Probe',
      player_url: 'https://www.youtube-nocookie.com/embed/abcdefghijk?autoplay=1&rel=0',
    });
    delete fake.state.live.youtube;
    await h.db.integration_accounts.updateMany({ data: { live_checked_at: new Date(0) } });
    await check();
    expect(await live(c)).toEqual([]);
    const calls = () => fake.state.requests.filter((r) => r.includes('liveBroadcasts')).length;
    const before = calls();
    await check();
    expect(calls()).toBe(before);
  });
});

describe('Meldungen (SA-3)', () => {
  it('verarbeitet nur echte Meldungen und jede einmal', async () => {
    const c = await creator();
    await link(c);
    await h.db.alert_widgets.create({
      data: { creator_id: c.id, name: 'OBS', token_hash: Buffer.from(c.id) },
    });
    h.jobs.length = 0;
    const cheer = { user_id: '7', user_name: 'Noa', bits: 100, message: 'Weiter so', is_anonymous: false };
    const real = fake.twitchHook('channel.cheer', cheer);
    const forged = { ...real, payload: real.payload.replace('100}', '999}').replace('Noa', 'Eva') };
    expect(code(await hook('twitch', forged))).toEqual([403, 'signature_invalid']);
    const old = fake.twitchHook('channel.cheer', cheer, { at: new Date(Date.now() - 3_600_000) });
    expect((await hook('twitch', old)).statusCode).toBe(403);
    expect((await hook('twitch', real)).statusCode).toBe(204);
    expect((await hook('twitch', real)).statusCode).toBe(204);
    expect(h.jobs).toHaveLength(1);
    await work();
    expect((await c.request('GET', '/v1/alert-events')).json().items).toMatchObject([
      {
        event: 'channel_cheer',
        platform: 'twitch',
        quantity: 100,
        display_name: 'Noa',
        message: 'Weiter so',
      },
    ]);
  });

  it('beantwortet die Prüfung der Adresse durch Twitch', async () => {
    const test = { kind: 'webhook_callback_verification', extra: { challenge: 'geheimnis' } };
    const answer = await hook('twitch', fake.twitchHook('stream.online', {}, test));
    expect([answer.statusCode, answer.body]).toEqual([200, 'geheimnis']);
  });

  it('versteht Kick, zählt wiederholtes Folgen einmal und lässt Ungenannte ungenannt', async () => {
    const c = await creator();
    await link(c, 'kick');
    await h.db.alert_widgets.create({
      data: { creator_id: c.id, name: 'OBS', token_hash: Buffer.from(c.id) },
    });
    const follow = { follower: { user_id: 7, username: 'Noa' } };
    await hook('kick', fake.kickHook('channel.followed', follow));
    await hook('kick', fake.kickHook('channel.followed', follow));
    await hook(
      'kick',
      fake.kickHook('channel.subscription.gifts', {
        gifter: { is_anonymous: true, user_id: null, username: null },
        giftees: [{}, {}, {}],
      }),
    );
    const wrong = fake.kickHook('channel.followed', follow);
    wrong.headers['kick-event-type'] = 'kicks.gifted';
    await hook('kick', { ...wrong, payload: `${wrong.payload} ` });
    await work();
    expect((await c.request('GET', '/v1/alert-events')).json().items).toMatchObject([
      { event: 'channel_gift', quantity: 3, display_name: '' },
      { event: 'channel_follow', display_name: 'Noa' },
    ]);
  });

  it('zeigt sie in der Quelle ab der gewählten Menge', async () => {
    const c = await creator();
    await link(c);
    const made = (await c.request('POST', '/v1/alert-widgets', { name: 'OBS' })).json();
    const rules = made.widget.rules.map((r: { event: string }) =>
      r.event === 'channel_cheer'
        ? { ...r, min_count: 50, message_template: '{name}: {anzahl} auf {plattform}' }
        : r,
    );
    await c.request('PUT', `/v1/alert-widgets/${made.widget.id}`, { name: 'OBS', rules });
    for (const bits of [20, 50])
      await hook('twitch', fake.twitchHook('channel.cheer', { user_name: 'Noa', bits, message: '' }));
    await work();
    const got: AlertShow[] = [];
    const token = new URL(made.source_url).hash.slice(1);
    const socket = await h.app.injectWS(
      '/v1/alert-stream',
      {
        headers: { 'sec-websocket-protocol': `aera-alerts, ${token}` },
        socket: { remoteAddress: '127.0.0.1' },
      } as object,
      { onInit: (ws) => ws.on('message', (data) => got.push(JSON.parse(String(data)))) },
    );
    await expect.poll(() => got.map((a) => a.text)).toEqual(['Noa: 50 Bits auf Twitch']);
    socket.terminate();
  });
});

describe('Chat-Befehl (SA-5)', () => {
  const message = (text: string) =>
    fake.twitchHook('channel.chat.message', { message_id: 'm1', message: { text } });
  const chat = { enabled: true, command: '!hilfe', text: 'Mehr von mir:' };

  it('verlangt das Recht erst beim Einschalten und antwortet mit der eigenen Seite', async () => {
    const c = await creator();
    const { id } = await link(c);
    const path = `/v1/integrations/${id}`;
    expect(code(await c.request('PATCH', path, { chat }))).toEqual([409, 'chat_not_allowed']);
    expect((await link(c, 'twitch', '?chat=1')).target.searchParams.get('scope')).toContain(
      'user:write:chat',
    );
    expect((await c.request('PATCH', path, { chat })).json().chat).toMatchObject({ ...chat, allowed: true });
    await work();
    expect(fake.state.subscriptions.at(-1)!.type).toBe('channel.chat.message');

    await hook('twitch', message('Hallo zusammen'));
    expect(await h.db.integration_events.count()).toBe(0);
    await hook('twitch', message('!HILFE bitte'));
    await hook('twitch', message('!hilfe'));
    await work();
    expect(fake.state.said).toMatchObject([
      { platform: 'twitch', text: `Mehr von mir: https://${c.handle}.aera.example/?von=twitch` },
    ]);
    expect(JSON.stringify(await h.db.integration_events.findMany())).not.toContain('bitte');

    await c.request('PATCH', path, { chat: { ...chat, enabled: false } });
    await work();
    expect(fake.state.subscriptions.map((s) => s.type)).not.toContain('channel.chat.message');
  });

  it('nimmt keine Links und keinen Chat bei YouTube', async () => {
    const c = await creator();
    const twitch = await link(c, 'twitch', '?chat=1');
    const text = 'Live auf youtube.com/mira';
    const linked = await c.request('PATCH', `/v1/integrations/${twitch.id}`, { chat: { ...chat, text } });
    expect(linked.json().errors).toMatchObject([{ field: 'chat.text', code: 'has_link' }]);
    const youtube = await link(c, 'youtube', '?chat=1');
    expect(code(await c.request('PATCH', `/v1/integrations/${youtube.id}`, { chat }))[0]).toBe(422);
  });
});

it('schlägt das Verknüpfen in der Checkliste vor (MB-10)', async () => {
  const c = await creator();
  const item = async () =>
    (await c.request('GET', '/v1/creators/me/publish-state'))
      .json()
      .checklist.find((i: { key: string }) => i.key === 'link_channel');
  expect(await item()).toEqual({
    key: 'link_channel',
    done: false,
    required: false,
    target_path: '/studio/kanaele',
  });
  await link(c);
  expect((await item()).done).toBe(true);
});
