import { addDays, toLocal } from '@aera/core/time';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { assistantReport, draftWriter, forecasts } from '../src/lib/creator-assistant';
import { STATS_ZONE } from '../src/lib/daily';
import { creator, fan } from './fans';
import { createHarness, type Harness } from './harness';

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
});
afterAll(() => h?.close());

const input = {
  kind: 'message',
  tone: 'short',
  locale: 'fr',
  brief: 'Merci pour le café',
  consent: true,
} as const;

it('reserviert die Auswertung und Entwürfe für Creator und verlangt eine ausdrückliche Freigabe', async () => {
  const url = '/v1/studio/assistant';
  expect((await h.browser().request('GET', url)).statusCode).toBe(401);
  expect((await (await fan(h)).request('GET', url)).statusCode).toBe(403);
  const c = await creator(h);
  expect((await c.request('GET', url)).json()).toMatchObject({
    ai: false,
    forecasts: [],
    visits: 0,
    buyers: 0,
  });
  for (const body of [
    { ...input, consent: false },
    { ...input, brief: ' ' },
    { ...input, user_id: c.id },
  ]) {
    expect((await c.request('POST', url + '/draft', body)).statusCode).toBe(422);
  }
  expect((await c.request('POST', url + '/draft', input)).statusCode).toBe(409);
});

it('verwendet nur vollständige Zürcher Kalendertage, trennt Testdaten, Konten und Währungen und zieht Erstattungen ab', async () => {
  const c = await creator(h);
  const buyer = await fan(h);
  const today = toLocal(new Date(), STATS_ZONE).day;
  async function pay(days: number, currency = 'CHF', live_mode = false) {
    const who = { creator_id: c.id, user_id: buyer.user.id, currency };
    const { id } = await h.db.orders.create({ data: { ...who, total_minor: 1000, status: 'paid' } });
    return h.db.payments.create({
      data: {
        ...who,
        order_id: id,
        status: 'succeeded',
        method: 'card',
        gross_minor: 1000,
        live_mode,
        processing_fee_minor: 0,
        platform_fee_minor: 0,
        platform_fee_bps: 0,
        creator_net_minor: 1000,
        paid_at: new Date(addDays(today, -days) + 'T12:00:00Z'),
      },
    });
  }
  for (const days of [0, 1, 5, 7, 9, 55, 57]) await pay(days);
  await pay(9, 'EUR');
  await pay(9, 'USD', true);
  const { id } = await pay(56);
  await h.db.payments.update({ where: { id }, data: { status: 'partially_refunded' } });
  await h.db.refunds.create({
    data: { creator_id: c.id, payment_id: id, amount_minor: 200, reason: 'requested', status: 'succeeded' },
  });
  await h.db.analytics_daily.create({
    data: {
      creator_id: c.id,
      day: new Date(addDays(today, -1)),
      metric: 'visits',
      dimension: 'direct',
      value: 70,
    },
  });
  const url = '/v1/studio/assistant';
  expect((await c.request('GET', url)).json()).toMatchObject({
    visits: 70,
    buyers: 1,
    live: false,
    forecasts: [
      { currency: 'CHF', weeks_minor: [1800, 0, 0, 0, 0, 0, 1000, 3000], payments: 6, estimate_minor: 3267 },
      { currency: 'EUR', payments: 1, estimate_minor: null },
    ],
  });
  expect((await assistantReport(h.db, c.id, true, false)).forecasts).toMatchObject([
    { currency: 'USD', payments: 1 },
  ]);
  expect((await (await creator(h)).request('GET', url)).json()).toMatchObject({
    forecasts: [],
    visits: 0,
    buyers: 0,
  });
});

it('schätzt weder aus einer einzelnen Spitze noch aus veralteten Umsätzen', () => {
  const row = { currency: 'CHF', amount: 500n, payments: 12 };
  for (const weeks of [[7], [0, 1, 2, 3]]) {
    expect(forecasts(weeks.map((week) => ({ ...row, week })))[0]?.estimate_minor).toBeNull();
  }
});

it('übermittelt nur Stichworte und Auswahl, ohne Speicherung, und verwirft abgeschnittene Antworten', async () => {
  const usage = {
    input_tokens: 20,
    output_tokens: 9,
    input_tokens_details: { cached_tokens: 4 },
    output_tokens_details: { reasoning_tokens: 3 },
  };
  const finish = vi.fn(async (_status: string, _usage?: unknown) => {});
  const send = vi.fn(async (_url: unknown, _init?: RequestInit) =>
    Response.json({
      id: 'resp_fake',
      object: 'response',
      status: 'completed',
      usage,
      output: [{ type: 'message', content: [{ type: 'output_text', text: 'Merci !' }] }],
    }),
  );
  vi.stubGlobal('fetch', send);
  try {
    const write = draftWriter('dummy', 'test', 'http://127.0.0.1:1/v1');
    await expect(write(input, finish)).resolves.toEqual({ text: 'Merci !' });
    expect(finish).toHaveBeenCalledWith('success', usage);
    const sent = JSON.parse(String(send.mock.calls[0]?.[1]?.body));
    expect(sent).toMatchObject({ model: 'test', input: input.brief, store: false });
    expect(sent.instructions).toContain('Français');
    send.mockResolvedValueOnce(
      Response.json({ object: 'response', status: 'incomplete', output: [], usage }),
    );
    await expect(write(input, finish)).rejects.toThrow();
    expect(finish).toHaveBeenLastCalledWith('failed', usage);
    expect(finish).toHaveBeenCalledTimes(2);
  } finally {
    vi.unstubAllGlobals();
  }
});

it('begrenzt KI-Anfragen auch bei Ausfällen und gibt keine Details des Anbieters zurück', async () => {
  let sandbox: Harness | undefined;
  const calls = vi.fn(async () =>
    Response.json({ error: { message: 'interner Anbieterdetailtext' } }, { status: 500 }),
  );
  try {
    vi.stubGlobal('fetch', calls);
    sandbox = await createHarness({ draftAI: true });
    const mine = await creator(sandbox);
    const other = await creator(sandbox);
    const path = '/v1/studio/assistant';
    const report = await mine.request('GET', path);
    expect(report.headers['cache-control']).toBe('private, no-store');
    expect(report.json().ai).toBe(true);
    expect((await mine.request('POST', path + '/draft', { ...input, consent: false })).statusCode).toBe(422);
    expect(calls).not.toHaveBeenCalled();
    for (let i = 0; i < 4; i++) {
      const response = await mine.request('POST', path + '/draft', input);
      expect(response.statusCode).toBe(503);
      expect(response.body).not.toContain(input.brief);
      expect(response.body).not.toContain('Anbieterdetailtext');
    }
    expect((await mine.request('POST', path + '/draft', input)).statusCode).toBe(429);
    expect(calls).toHaveBeenCalledTimes(4);
    expect((await other.request('POST', path + '/draft', input)).statusCode).toBe(503);
  } finally {
    vi.unstubAllGlobals();
    await sandbox?.close();
  }
});
