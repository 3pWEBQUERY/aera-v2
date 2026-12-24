import type { AlertShow } from '@aera/core/alerts';
import { recordAlert } from '@aera/db/alerts';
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
  await h.db.creator_features.create({
    data: { creator_id: c.id, feature: 'stream_tools', enabled: true },
  });
  return c;
}
type Creator = Awaited<ReturnType<typeof creator>>;
type Fan = Awaited<ReturnType<typeof fan>>;

async function pay(
  c: Creator,
  by: Fan,
  gross_minor: number,
  data: { kind?: string; currency?: string; at?: Date } = {},
) {
  const { kind = 'tip', currency = 'CHF', at = new Date() } = data;
  const shared = { creator_id: c.id, user_id: by.user.id, currency };
  const order = await h.db.orders.create({
    data: {
      ...shared,
      total_minor: gross_minor,
      order_items: { create: { kind, amount_minor: gross_minor } },
    },
  });
  return h.db.payments.create({
    data: { ...shared, order_id: order.id, status: 'succeeded', method: 'card', gross_minor, paid_at: at },
  });
}
const tip = async (c: Creator, message: string | null, amount_minor = 500) => {
  const lea = await fan(h);
  const { id } = await pay(c, lea, amount_minor);
  return recordAlert(h.db, {
    creator_id: c.id,
    event: 'tip',
    payment_id: id,
    display_name: 'Lea',
    amount_minor,
    currency: 'CHF',
    message,
  });
};
const tokenOf = (url: string) => new URL(url).hash.slice(1);

describe('Overlays (SW-2)', () => {
  const show = (token: string) =>
    h.app.inject({ method: 'GET', url: '/v1/stream-overlay', headers: { 'x-overlay-token': token } });

  it('zeigt die letzten Unterstützer, ohne Privates und Erstattetes', async () => {
    const [c, other, lea, noa, nobody] = [
      await creator(),
      await creator(),
      await fan(h, 'Lea'),
      await fan(h, 'Noa'),
      await fan(h, null),
    ];
    const ago = (minutes: number) => ({ at: new Date(Date.now() - minutes * 60_000) });
    await pay(c, lea, 500, ago(5));
    await pay(c, nobody, 700, ago(4));
    await pay(c, noa, 900, { ...ago(3), kind: 'paid_message' });
    const back = await pay(c, noa, 1100, ago(2));
    await h.db.refunds.create({
      data: {
        creator_id: c.id,
        payment_id: back.id,
        amount_minor: 1100,
        reason: 'requested',
        status: 'succeeded',
      },
    });
    await pay(other, noa, 1300);

    const made = await c.request('POST', '/v1/overlay-widgets', { kind: 'recent', name: 'Zuletzt' });
    expect(made.statusCode).toBe(201);
    const { overlay, source_url } = made.json();
    expect(source_url).toMatch(/^https:\/\/aera\.example\/stream-overlay#[\w-]{43}$/);
    const token = tokenOf(source_url);
    expect((await show(token)).json()).toMatchObject({
      kind: 'recent',
      items: [
        { name: '', amount: { amount_minor: 700, currency: 'CHF' } },
        { name: 'Lea', amount: { amount_minor: 500, currency: 'CHF' } },
      ],
    });
    expect((await c.request('GET', '/v1/overlay-widgets')).body).not.toContain(token);

    const path = `/v1/overlay-widgets/${overlay.id}`;
    const design = { background: null, color: '#14161b', show_amount: false };
    const body = { kind: 'recent', name: 'Neu', item_count: 1, period: 'all', design };
    expect((await c.request('PUT', path, body)).json()).toMatchObject(body);
    expect((await show(token)).json().items).toEqual([{ name: '', amount: null }]);
    expect((await other.request('PUT', path, body)).statusCode).toBe(404);

    const renewed = (await c.request('POST', `${path}/rotate-token`)).json();
    expect((await show(token)).statusCode).toBe(401);
    expect((await show(tokenOf(renewed.source_url))).statusCode).toBe(200);
    expect((await c.request('DELETE', path)).statusCode).toBe(204);
    expect((await show(tokenOf(renewed.source_url))).statusCode).toBe(401);
  });

  it('rechnet die Bestenliste in der Währung des Creators und im Zeitraum', async () => {
    const [c, lea, noa, nobody] = [
      await creator(),
      await fan(h, 'Lea'),
      await fan(h, 'Noa'),
      await fan(h, null),
    ];
    const as_of = new Date('2099-01-01');
    await h.db.fx_rates.createMany({
      data: [
        { base: 'EUR', quote: 'CHF', rate: 0.5, source: 'test', as_of },
        { base: 'EUR', quote: 'USD', rate: 2, source: 'test', as_of },
      ],
    });
    await pay(c, lea, 300);
    await pay(c, lea, 400);
    await pay(c, lea, 9000, { at: new Date(Date.now() - 40 * 24 * 3600_000) });
    await pay(c, noa, 1000, { currency: 'EUR' });
    await pay(c, noa, 1200, { currency: 'USD' });
    await pay(c, nobody, 5000);
    const add = async (period: string) =>
      tokenOf(
        (await c.request('POST', '/v1/overlay-widgets', { kind: 'top', name: 'Top', period })).json()
          .source_url,
      );
    const list = async (period: string) =>
      (await show(await add(period)))
        .json()
        .items.map((i: { name: string; amount: { amount_minor: number } }) => [
          i.name,
          i.amount.amount_minor,
        ]);
    // EUR 10 sind hier CHF 5, USD 12 sind CHF 3.
    expect(await list('month')).toEqual([
      ['Noa', 800],
      ['Lea', 700],
    ]);
    expect(await list('all')).toEqual([
      ['Lea', 9700],
      ['Noa', 800],
    ]);
    await h.db.fx_rates.deleteMany({ where: { as_of } });
  });
});

describe('Bezahlte Nachricht im Stream (SW-3)', () => {
  const moderate = (token: string, path = '', approve?: boolean) =>
    h.app.inject({
      method: approve === undefined ? 'GET' : 'POST',
      url: `/v1/stream-moderation${path}`,
      headers: { 'x-moderation-token': token, origin: 'https://aera.example' },
      ...(approve !== undefined && { payload: { approve } }),
    });
  const settings = (c: Creator, body: object = {}) =>
    c.request('PUT', '/v1/stream-messages/settings', {
      approval: true,
      read_aloud: true,
      min_amounts: [{ currency: 'CHF', amount_minor: 300 }],
      ...body,
    });
  const source = async (c: Creator) => {
    const made = await c.request('POST', '/v1/alert-widgets', { name: 'OBS' });
    const got: AlertShow[] = [];
    const request: object = {
      socket: { remoteAddress: '127.0.0.1' },
      headers: { 'sec-websocket-protocol': `aera-alerts, ${tokenOf(made.json().source_url)}` },
    };
    const socket = await h.app.injectWS('/v1/alert-stream', request, {
      onInit: (ws) => ws.on('message', (data) => void got.push(JSON.parse(String(data)))),
    });
    await expect
      .poll(async () => (await c.request('GET', '/v1/alert-widgets')).json().items[0].connected)
      .toBe(true);
    return { got, socket };
  };
  const waiting = async (c: Creator) => (await c.request('GET', '/v1/stream-messages')).json().pending;

  it('hält Nachrichten zurück, bis jemand entscheidet, und liest sie dann vor', async () => {
    const [c, other] = [await creator(), await creator()];
    const { got, socket } = await source(c);
    // Ohne Einstellung erscheint die Nachricht wie bisher sofort und ohne Stimme.
    expect(await tip(c, 'Sofort')).not.toBeNull();
    expect((await settings(c)).json().settings).toMatchObject({ approval: true, moderator_link: false });

    expect(await tip(c, 'Hallo https://example.com', 500)).toBeNull();
    expect(await tip(c, 'Zu wenig', 200)).not.toBeNull();
    const [first, ...rest] = await waiting(c);
    expect(rest).toEqual([]);
    expect(first).toMatchObject({
      display_name: 'Lea',
      message: 'Hallo https://example.com',
      amount: { amount_minor: 500, currency: 'CHF' },
    });
    const log = (await c.request('GET', '/v1/alert-events')).json().items;
    expect(log.map((e: { message: string | null }) => e.message)).toEqual([null, 'Sofort']);
    const held = await h.db.alert_events.findFirstOrThrow({ where: { creator_id: c.id, released_at: null } });
    expect((await c.request('POST', `/v1/alert-events/${held.id}/repeat`)).statusCode).toBe(404);

    const path = `/v1/stream-messages/${first.id}/decision`;
    expect((await other.request('POST', path, { approve: true })).statusCode).toBe(404);
    expect((await c.request('POST', path, { approve: true })).statusCode).toBe(204);
    expect(code(await c.request('POST', path, { approve: false }))).toEqual([409, 'already_decided']);
    await expect.poll(() => got.at(-1)?.id).toBe(held.id);
    expect(got.at(-1)).toMatchObject({
      message: 'Hallo https://example.com',
      speech: {
        text: 'Hallo Link',
        locale: 'de',
        audio: Buffer.from('WAV de Hallo Link').toString('base64'),
      },
    });
    socket.terminate();
  });

  it('lässt die Moderation über den geheimen Link entscheiden', async () => {
    const [c, other] = [await creator(), await creator()];
    const { got, socket } = await source(c);
    await settings(c);
    const link = (await c.request('POST', '/v1/stream-messages/moderator-link')).json();
    expect(link.url).toMatch(/^https:\/\/aera\.example\/stream-freigabe#[\w-]{43}$/);
    const token = tokenOf(link.url);
    await tip(c, 'Unfreundlich');
    const seen = (await moderate(token)).json();
    expect(seen).toMatchObject({ creator_name: 'Mira Vale', pending: [{ message: 'Unfreundlich' }] });
    const id = seen.pending[0].id;

    const strange = tokenOf((await other.request('POST', '/v1/stream-messages/moderator-link')).json().url);
    expect((await moderate(strange, `/${id}/decision`, true)).statusCode).toBe(404);
    expect((await moderate(token, `/${id}/decision`, false)).statusCode).toBe(204);
    // Das Trinkgeld ist bezahlt, darum läuft der Alert ohne die Nachricht.
    await expect.poll(() => got.length).toBe(1);
    expect(got[0]).toMatchObject({ message: null, speech: null });
    expect(await waiting(c)).toEqual([]);

    expect((await c.request('DELETE', '/v1/stream-messages/moderator-link')).statusCode).toBe(204);
    expect((await moderate(token)).statusCode).toBe(401);
    expect((await moderate('')).statusCode).toBe(401);
    socket.terminate();
  });
});
