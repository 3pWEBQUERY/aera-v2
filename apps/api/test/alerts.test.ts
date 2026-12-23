import { ALERT_DESIGN, notifyAlert, type AlertShow } from '@aera/core/alerts';
import { recordAlert } from '@aera/db/alerts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { code, createHarness, type Harness } from './harness';

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
});
afterAll(() => h?.close());

let count = 0;
async function creator({ tools = true } = {}) {
  const handle = `stream${++count}`;
  const client = await h.signIn(`${handle}@example.com`);
  const { id } = await h.db.creators.create({
    data: {
      owner_user_id: client.user.id,
      handle,
      name: 'Mira Vale',
      status: 'published',
      onboarding_completed_at: new Date(),
      creator_features: { create: { feature: 'stream_tools', enabled: tools } },
    },
  });
  return { ...client, id };
}
type Creator = Awaited<ReturnType<typeof creator>>;

async function widget(c: Creator, body: object = {}) {
  const made = await c.request('POST', '/v1/alert-widgets', { name: 'OBS', ...body });
  expect(made.statusCode).toBe(201);
  const { widget, source_url } = made.json();
  return { ...widget, token: new URL(source_url).hash.slice(1), source_url };
}
/** Öffnet die Quelle wie OBS und zeigt jeden Alert sofort. */
async function open(token: string, { show = true } = {}) {
  const request: object = {
    socket: { remoteAddress: '127.0.0.1' },
    headers: { 'sec-websocket-protocol': `aera-alerts, ${token}` },
  };
  const got: AlertShow[] = [];
  const socket = await h.app.injectWS('/v1/alert-stream', request, {
    onInit: (ws) =>
      ws.on('message', (data) => {
        const alert = JSON.parse(String(data)) as AlertShow;
        got.push(alert);
        if (show) ws.send(alert.id);
      }),
  });
  const closed = new Promise<number>((resolve) => socket.on('close', resolve));
  return { socket, got, closed };
}
const connected = (c: Creator) =>
  expect
    .poll(async () => (await c.request('GET', '/v1/alert-widgets')).json().items[0]?.connected)
    .toBe(true);
/** Zahlung samt Bestellung, an der ein Alert hängt. */
async function tip(c: Creator, amount_minor = 500, data: object = {}) {
  const alert = {
    creator_id: c.id,
    event: 'tip' as const,
    payment_id: await payment(c),
    display_name: 'Noa',
    amount_minor,
    currency: 'CHF',
    message: 'Weiter so',
    ...data,
  };
  return { alert, id: await recordAlert(h.db, alert) };
}
async function payment(c: Creator) {
  const shared = { creator_id: c.id, user_id: c.user.id, currency: 'CHF' };
  const { id: order_id } = await h.db.orders.create({ data: { ...shared, total_minor: 500 } });
  const data = { ...shared, order_id, status: 'succeeded', method: 'card', gross_minor: 500 };
  return (await h.db.payments.create({ data: { ...data, tax_minor: 0 } })).id;
}

describe('Quellen (SW-1)', () => {
  it('legt eine Quelle mit Startwerten an und zeigt den Link nur einmal', async () => {
    const [c, other] = [await creator(), await creator()];
    const made = await widget(c);
    expect(made.source_url).toMatch(/^https:\/\/aera\.example\/stream-alerts#[\w-]{43}$/);
    expect(made).toMatchObject({ design: ALERT_DESIGN, connected: false, last_shown_at: null });
    expect(made.rules.map((r: { event: string }) => r.event)).toEqual(['tip', 'new_member', 'purchase']);
    const list = await c.request('GET', '/v1/alert-widgets');
    expect(list.body).not.toContain(made.token);

    const rules = [{ ...made.rules[0], message_template: 'Danke {name}!', duration_ms: 3000 }];
    const body = { name: 'Stream', design: { ...ALERT_DESIGN, background: null, volume: 0 }, rules };
    const path = `/v1/alert-widgets/${made.id}`;
    expect((await c.request('PUT', path, body)).json()).toMatchObject(body);
    expect((await c.request('PUT', path, { name: 'Nur Name' })).json()).toMatchObject({
      ...body,
      name: 'Nur Name',
    });
    expect((await other.request('PUT', path, body)).statusCode).toBe(404);
    expect((await other.request('POST', `${path}/rotate-token`)).statusCode).toBe(404);
    expect((await other.request('POST', `${path}/test`, { event: 'tip' })).statusCode).toBe(404);
    expect((await other.request('DELETE', path)).statusCode).toBe(404);
    expect((await c.request('DELETE', path)).statusCode).toBe(204);
    expect((await c.request('GET', '/v1/alert-widgets')).json().items).toEqual([]);
  });

  it('nimmt nur eigene Töne und Bilder', async () => {
    const [c, other] = [await creator(), await creator()];
    const { rules } = await widget(c);
    const upload = { kind: 'audio', purpose: 'alert_sound', file_name: 'ton.mp3', mime_type: 'audio/mpeg' };
    const media = await c.request('POST', '/v1/media', { ...upload, size_bytes: 1000 });
    expect(media.statusCode).toBe(201);
    const big = await c.request('POST', '/v1/media', { ...upload, size_bytes: 11 * 1024 * 1024 });
    expect(code(big)).toEqual([422, 'invalid_input']);
    const sound_media_id = media.json().media_id;
    const body = { name: 'Mit Ton', rules: [{ ...rules[0], sound_media_id }] };
    expect(code(await c.request('POST', '/v1/alert-widgets', body))).toEqual([422, 'invalid_input']);
    await h.db.media_assets.update({ where: { id: sound_media_id }, data: { status: 'ready' } });
    expect((await c.request('POST', '/v1/alert-widgets', body)).statusCode).toBe(201);
    expect(code(await other.request('POST', '/v1/alert-widgets', body))).toEqual([422, 'invalid_input']);
  });
});

describe('Alerts', () => {
  it('zeigt den Testalarm in der verbundenen Quelle', async () => {
    const c = await creator();
    const { id, token } = await widget(c);
    const test = () => c.request('POST', `/v1/alert-widgets/${id}/test`, { event: 'tip' });
    expect(code(await test())).toEqual([409, 'alert_offline']);
    const source = await open(token);
    await connected(c);
    expect((await test()).statusCode).toBe(202);
    await expect
      .poll(() => source.got)
      .toMatchObject([
        { text: 'Noa gibt CHF\u00a05 Trinkgeld', message: 'Toller Stream!', sound_url: null, again: true },
      ]);
    await expect
      .poll(async () => (await c.request('GET', '/v1/alert-widgets')).json().items[0].last_shown_at)
      .not.toBeNull();
    expect((await c.request('GET', '/v1/alert-events')).json().items).toEqual([]);
    source.socket.terminate();
  });

  it('zeigt eine Zahlung einmal, auch nach einem Abbruch', async () => {
    const c = await creator();
    const { token } = await widget(c);
    const missed = await tip(c);
    expect(await recordAlert(h.db, missed.alert)).toBeNull();
    // Ohne Verbindung entstanden: Die Quelle holt ihn nach.
    const first = await open(token);
    await expect.poll(() => first.got.map((a) => a.id)).toEqual([missed.id]);
    const live = await tip(c, 1250);
    await connected(c);
    await notifyAlert(h.redis, c.id, live.id!);
    await expect.poll(() => first.got.map((a) => a.text)).toHaveLength(2);
    expect(first.got[1]).toMatchObject({ text: 'Noa gibt CHF\u00a012.50 Trinkgeld', message: 'Weiter so' });
    await expect.poll(() => h.db.alert_events.count({ where: { creator_id: c.id, shown_at: null } })).toBe(0);
    first.socket.terminate();

    const second = await open(token);
    await connected(c);
    const { items } = (await c.request('GET', '/v1/alert-events')).json();
    expect(items).toMatchObject([
      { id: live.id, amount: { amount_minor: 1250, currency: 'CHF' } },
      { id: missed.id },
    ]);
    const repeat = (client: Creator) => client.request('POST', `/v1/alert-events/${live.id}/repeat`);
    expect((await repeat(c)).statusCode).toBe(202);
    await expect.poll(() => second.got.map((a) => [a.id, a.again])).toEqual([[live.id, true]]);
    expect((await repeat(await creator())).statusCode).toBe(404);
    second.socket.terminate();
  });

  it('hält sich an Mindestbetrag, Schalter und Nachricht', async () => {
    const c = await creator();
    const made = await widget(c);
    const rules = [
      { ...made.rules[0], min_amounts: [{ currency: 'CHF', amount_minor: 1000 }] },
      { ...made.rules[1], enabled: false },
    ];
    await c.request('PUT', `/v1/alert-widgets/${made.id}`, {
      name: 'OBS',
      rules,
      design: { ...ALERT_DESIGN, show_message: false },
    });
    await tip(c, 900);
    await tip(c, 2000, { event: 'new_member' });
    const shown = await tip(c, 1000, { display_name: '' });
    const source = await open(made.token);
    await expect.poll(() => source.got).toMatchObject([{ id: shown.id, message: null }]);
    expect(source.got[0]!.text).toMatch(/^Jemand/);
    source.socket.terminate();
  });

  it('hält nichts fest, solange es keine Quelle gibt oder die Werkzeuge aus sind', async () => {
    const none = await creator();
    expect((await tip(none)).id).toBeNull();
    const off = await creator({ tools: false });
    await widget(off);
    expect((await tip(off)).id).toBeNull();
  });

  it('trennt die Quelle, wenn der Link erneuert oder gelöscht wird', async () => {
    const c = await creator();
    const { id, token } = await widget(c);
    const old = await open(token);
    await connected(c);
    const renewed = await c.request('POST', `/v1/alert-widgets/${id}/rotate-token`);
    expect(await old.closed).toBe(4401);
    await expect(open(token)).rejects.toThrow('401');
    await expect(open('')).rejects.toThrow('401');
    const next = await open(new URL(renewed.json().source_url).hash.slice(1));
    await connected(c);
    await c.request('DELETE', `/v1/alert-widgets/${id}`);
    expect(await next.closed).toBe(4401);
  });
});
