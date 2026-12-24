import { createHmac, randomUUID } from 'node:crypto';
import { bookingsDueSoon, settleBookings } from '@aera/db/bookings';
import { bookPayment, completeOrder, recordPayment } from '@aera/db/purchases';
import { applyRefund } from '@aera/db/refunds';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { iceServers } from '../src/lib/calls';
import { code, createFakeBilling, createHarness, ORIGIN, type Harness } from './harness';

let h: Harness;
const { state: stripe, billing } = createFakeBilling();
beforeAll(async () => {
  h = await createHarness({ billing });
}, 60_000);
afterAll(() => h?.close());

const HOUR = 3600_000;
let count = 0;
type Client = Awaited<ReturnType<Harness['signIn']>>;
const fan = () => h.signIn(`call-fan${++count}@example.com`);
const fail = (err: unknown) => {
  throw err;
};

async function creator({ birth = '1996-03-14', payouts = true } = {}) {
  const handle = `call${++count}`;
  const client = await h.signIn(`${handle}@example.com`);
  await h.db.users.update({ where: { id: client.user.id }, data: { birth_date: new Date(birth) } });
  const { id } = await h.db.creators.create({
    data: {
      owner_user_id: client.user.id,
      handle,
      name: 'Mira Vale',
      status: 'published',
      onboarding_completed_at: new Date(),
      themes: { create: {} },
      pages: { create: { kind: 'home' } },
      creator_features: { create: { feature: 'inbox', enabled: true } },
      payout_accounts: {
        create: {
          stripe_account_id: `acct_${handle}`,
          account_type: 'express',
          country: 'CH',
          payout_currency: 'CHF',
          payouts_enabled: payouts,
        },
      },
    },
  });
  return { ...client, id, handle };
}
type Creator = Awaited<ReturnType<typeof creator>>;

const coaching = {
  title: 'Coaching',
  description: 'Wir schauen dein Video an.',
  minutes: 30,
  prices: [{ currency: 'CHF', amount_minor: 6000 }],
  published: true,
};
const settings = {
  hours: [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, from: '09:00', to: '12:00' })),
  gap_minutes: 0,
  notice_hours: 1,
  ahead_days: 14,
  cancel_hours: 24,
};
const saveSettings = async (c: Creator, more: object = {}) => {
  const response = await c.request('PUT', '/v1/booking-settings', { ...settings, ...more });
  expect(response.statusCode).toBe(200);
  return response.json();
};
async function open(more: object = {}) {
  const c = await creator();
  await saveSettings(c, more);
  const made = await c.request('POST', '/v1/booking-types', coaching);
  expect(made.statusCode).toBe(201);
  return { c, type: made.json() };
}
const slotsOf = async (typeId: string): Promise<string[]> =>
  (await h.browser().request('GET', `/v1/booking-types/${typeId}/slots`)).json().slots;
/** Eine Zeit, die mehr als zwei Tage entfernt ist. */
const later = (slots: string[], days = 2) =>
  slots.find((slot) => Date.parse(slot) > Date.now() + days * 24 * HOUR)!;

const buy = (client: Pick<Client, 'request'>, c: Creator, id: string, start: string) =>
  client.request(
    'POST',
    '/v1/checkout',
    {
      creator_id: c.id,
      item: { kind: 'booking', id, start, topic: ' Mein Auftritt ' },
      currency: 'CHF',
      age_confirmed: true,
      withdrawal_waiver: true,
    },
    { 'idempotency-key': randomUUID() },
  );
/** Was der Worker nach der Zahlung festhält. */
const pay = (orderId: string) =>
  h.db.$transaction(async (tx) => {
    const order = await completeOrder(tx, orderId, new Date());
    const payment = await recordPayment(tx, {
      creatorId: order!.creator_id,
      userId: order!.user_id,
      for: { orderId },
      method: 'card',
      currency: 'CHF',
      gross: Number(order!.total_minor),
      tax: 0,
      chargeId: `ch_${orderId}`,
      paidAt: new Date(),
    });
    await bookPayment(tx, payment.id, { processingFee: 204, settlementCurrency: 'CHF', settlementRate: 1 });
    return payment;
  });
const list = async (client: Client, query: string) =>
  (await client.request('GET', `/v1/bookings?${query}`)).json().items;

/** Bezahlter Call samt beiden Seiten. */
async function booked(more: object = {}) {
  const [{ c, type }, f] = [await open(more), await fan()];
  const start = later(await slotsOf(type.id));
  const made = await buy(f, c, type.id, start);
  expect(made.statusCode).toBe(201);
  const payment = await pay(made.json().order_id);
  const [call] = await list(f, 'as=fan');
  const path = `/v1/bookings/${call.id}`;
  const transfer = () => h.db.transfers.findFirstOrThrow({ where: { payment_id: payment.id } });
  const refund = () => h.db.refunds.findFirst({ where: { payment_id: payment.id } });
  /** Rückt den Call so, dass er vor so vielen Minuten begann. */
  const began = (minutes: number, data: object = {}) => {
    const starts_at = new Date(Date.now() - minutes * 60_000);
    return h.db.bookings.update({
      where: { id: call.id },
      data: { starts_at, ends_at: new Date(starts_at.getTime() + 30 * 60_000), ...data },
    });
  };
  return { c, f, type, call, path, payment, transfer, refund, began };
}

describe('Angebote und Zeiten (D-7)', () => {
  it('zeigt Angebote erst mit Zeiten, Preis und Auszahlung', async () => {
    const c = await creator();
    const first = await c.request('GET', '/v1/booking-settings');
    expect(first.json()).toMatchObject({ hours: [], gap_minutes: 15, cancel_hours: 24, calendar: null });
    const made = await c.request('POST', '/v1/booking-types', { ...coaching, prices: [], published: false });
    const draft = made.json();
    expect(draft).toMatchObject({ status: 'draft', minutes: 30 });
    const path = `/v1/booking-types/${draft.id}`;
    expect(code(await c.request('PUT', path, { ...coaching, prices: [] }))).toEqual([422, 'invalid_input']);
    expect(code(await c.request('PUT', path, { ...coaching, minutes: 7 }))).toEqual([422, 'invalid_input']);
    expect((await c.request('PUT', path, coaching)).json().status).toBe('published');
    const offers = async () =>
      (await h.browser().request('GET', `/v1/creators/${c.handle}`)).json().call_offers;
    expect(await offers()).toEqual([]);
    expect((await h.browser().request('GET', `${path}/slots`)).statusCode).toBe(404);
    await saveSettings(c);
    expect(await offers()).toMatchObject([{ id: draft.id, title: 'Coaching', minutes: 30 }]);
    expect((await c.request('DELETE', path)).statusCode).toBe(204);
    expect((await c.request('GET', '/v1/booking-types')).json()).toEqual({ items: [] });

    const young = await creator({ birth: `${new Date().getUTCFullYear() - 17}-01-01` });
    expect(code(await young.request('POST', '/v1/booking-types', coaching))).toEqual([403, 'age_restricted']);
    const unpaid = await creator({ payouts: false });
    expect(code(await unpaid.request('POST', '/v1/booking-types', coaching))).toEqual([
      409,
      'payout_missing',
    ]);
  });

  it('rechnet freie Zeiten mit Puffer, Pause und den Terminen der Link-Seite', async () => {
    const { c, type } = await open({ gap_minutes: 15 });
    const slots = await slotsOf(type.id);
    const start = later(slots);
    // 09:00, 09:45, 10:30 und 11:15 in der Zeitzone des Creators.
    const day = slots.filter((slot) => slot.slice(0, 10) === start.slice(0, 10));
    expect(day).toHaveLength(4);
    await h.db.link_bookings.create({
      data: {
        creator_id: c.id,
        title: 'Kennenlernen',
        name: 'Lea',
        email: 'lea@example.com',
        starts_at: new Date(Date.parse(day[1]!) + 40 * 60_000),
        ends_at: new Date(Date.parse(day[1]!) + 60 * 60_000),
        time_zone: 'Europe/Zurich',
      },
    });
    const left = (await slotsOf(type.id)).filter((slot) => day.includes(slot));
    expect(left).toEqual([day[0], day[3]]);

    const away = { away_from: start.slice(0, 10), away_until: start.slice(0, 10) };
    expect(await saveSettings(c, { gap_minutes: 15, ...away })).toMatchObject(away);
    expect((await slotsOf(type.id)).some((slot) => day.includes(slot))).toBe(false);
    const wrong = { ...settings, away_from: '2027-02-02', away_until: '2027-02-01' };
    expect(code(await c.request('PUT', '/v1/booking-settings', wrong))).toEqual([422, 'invalid_input']);
    const turned = { ...settings, hours: [{ weekday: 1, from: '12:00', to: '09:00' }] };
    expect(code(await c.request('PUT', '/v1/booking-settings', turned))).toEqual([422, 'invalid_input']);
  });

  it('verbindet Kalender, ohne die geheime Adresse wieder zu nennen', async () => {
    const { c, call } = await booked();
    const connect = (url: string | null) => c.request('PUT', '/v1/booking-settings/calendar', { url });
    const secret = 'webcal://calendar.example.com/geheim/basic.ics';
    const connected = await connect(secret);
    expect(connected.json().calendar).toEqual({
      host: 'calendar.example.com',
      status: 'pending',
      synced_at: null,
    });
    expect(connected.body).not.toContain('geheim');
    const row = await h.db.booking_settings.findUniqueOrThrow({ where: { creator_id: c.id } });
    expect(row.calendar_url).toBe('https://calendar.example.com/geheim/basic.ics');
    // Zeiten zu speichern, trennt den Kalender nicht.
    expect((await saveSettings(c)).calendar.host).toBe('calendar.example.com');
    expect(code(await connect('http://calendar.example.com/'))).toEqual([422, 'invalid_input']);
    expect((await connect(null)).json().calendar).toBeNull();

    const { url } = (await c.request('POST', '/v1/booking-settings/feed')).json();
    const feed = url.slice(ORIGIN.length);
    const file = await h.browser().request('GET', feed);
    expect(file.headers['content-type']).toContain('text/calendar');
    expect(file.body).toContain(`UID:${call.id}@aera`);
    await c.request('POST', '/v1/booking-settings/feed');
    expect((await h.browser().request('GET', feed)).statusCode).toBe(404);
    expect((await c.request('GET', '/v1/booking-settings')).json().feed_active).toBe(true);
    expect((await c.request('DELETE', '/v1/booking-settings/feed')).statusCode).toBe(204);
    expect((await c.request('GET', '/v1/booking-settings')).json().feed_active).toBe(false);
  });
});

describe('Buchen', () => {
  it('reserviert die Zeit bis zur Zahlung und vergibt sie nur einmal', async () => {
    const [{ c, type }, f, other] = [await open(), await fan(), await fan()];
    const slots = await slotsOf(type.id);
    const [start, second] = [later(slots), later(slots, 3)];
    expect(code(await buy(h.browser(), c, type.id, start))).toEqual([401, 'unauthorized']);
    expect(code(await buy(c, c, type.id, start))).toEqual([409, 'own_page']);
    expect(code(await buy(f, c, type.id, new Date(Date.parse(start) + 60_000).toISOString()))).toEqual([
      409,
      'slot_taken',
    ]);
    const made = await buy(f, c, type.id, start);
    expect([...stripe.checkouts.values()].at(-1)).toMatchObject({
      label: 'Coaching, Mira Vale',
      amount: 6000,
      returnUrl: `${ORIGIN}/calls/neu/${c.handle}/${type.id}?kasse=${made.json().checkout_token}`,
    });
    expect(await slotsOf(type.id)).not.toContain(start);
    expect(code(await buy(other, c, type.id, start))).toEqual([409, 'slot_taken']);
    // Dieselbe Person wählt um: Die erste Zeit ist wieder frei.
    const again = await buy(f, c, type.id, second);
    expect(again.statusCode).toBe(201);
    expect(await slotsOf(type.id)).toContain(start);
    expect(await list(f, 'as=fan')).toEqual([]);

    const payment = await pay(again.json().order_id);
    expect(payment.item_name).toBe('Coaching');
    await c.request('PUT', `/v1/booking-types/${type.id}`, { ...coaching, title: 'Neu', minutes: 60 });
    const [mine] = await list(f, 'as=fan');
    expect(mine).toMatchObject({
      title: 'Coaching',
      topic: 'Mein Auftritt',
      minutes: 30,
      starts_at: second,
      status: 'booked',
      fan: null,
      can_cancel: true,
      can_move: true,
      price: { amount_minor: 6000, currency: 'CHF' },
    });
    expect(Date.parse(second) - Date.parse(mine.free_until)).toBe(24 * HOUR);
    expect((await list(c, 'as=creator'))[0].fan.user_id).toBe(f.user.id);
    expect((await f.request('GET', '/v1/orders')).json().items[0].items[0].label).toBe('Coaching');
    expect((await other.request('GET', `/v1/bookings/${mine.id}`)).statusCode).toBe(404);
    // Verkaufte Angebote verschwinden nur für neue Fans.
    expect((await c.request('DELETE', `/v1/booking-types/${type.id}`)).statusCode).toBe(204);
    expect(await list(f, 'as=fan')).toHaveLength(1);
  });

  it('gibt derselben Zeit bei gleichzeitigen Käufen nur eine Person', async () => {
    const [{ c, type }, ...fans] = [await open(), await fan(), await fan(), await fan()];
    const start = later(await slotsOf(type.id));
    const answers = await Promise.all(fans.map((f) => buy(f, c, type.id, start)));
    expect(answers.map((a) => a.statusCode).sort()).toEqual([201, 409, 409]);
  });
});

describe('Absagen und verschieben', () => {
  it('lässt den Fan bis zu seiner Frist verschieben und absagen', async () => {
    const { f, c, call, path, refund, transfer } = await booked();
    expect((await transfer()).status).toBe('awaiting_delivery');
    const { slots } = (await f.request('GET', `${path}/slots`)).json();
    expect(slots).not.toContain(call.starts_at);
    expect((await c.request('POST', `${path}/move`, { start: slots[0] })).statusCode).toBe(404);
    const start = later(slots, 4);
    expect(
      code(await f.request('POST', `${path}/move`, { start: call.starts_at.replace(':00.', ':01.') })),
    ).toEqual([409, 'slot_taken']);
    const moved = await f.request('POST', `${path}/move`, { start });
    expect(moved.json()).toMatchObject({ starts_at: start, can_move: true });
    expect(h.jobs.slice(-2)).toEqual([
      ['call_moved_fan', call.id],
      ['call_moved_creator', call.id],
    ]);
    await h.db.bookings.update({ where: { id: call.id }, data: { moves: 3 } });
    expect(code(await f.request('POST', `${path}/move`, { start: call.starts_at }))).toEqual([
      409,
      'too_late',
    ]);

    const canceled = await f.request('POST', `${path}/cancel`, {});
    expect(canceled.json()).toMatchObject({ status: 'canceled', canceled_by: 'fan' });
    expect(h.jobs.at(-1)).toEqual(['call_canceled_creator', call.id]);
    expect(await refund()).toMatchObject({ reason: 'booking_canceled', amount_minor: 6000n });
    expect(code(await f.request('POST', `${path}/cancel`, {}))).toEqual([409, 'booking_closed']);
    // Stripe bestätigt: Es geht nichts an den Creator, und der Stand bleibt stehen.
    const { id } = (await refund())!;
    await h.db.$transaction((tx) => applyRefund(tx, id, { stripeId: `re_${id}`, status: 'succeeded' }));
    expect((await transfer()).status).toBe('canceled');
    expect((await f.request('GET', path)).json().status).toBe('canceled');
  });

  it('hält den Fan nach der Frist fest, ausser der Creator bittet um eine andere Zeit', async () => {
    const { f, c, call, path, refund, began } = await booked();
    await began(-120);
    expect((await f.request('GET', path)).json()).toMatchObject({ can_cancel: false, can_move: false });
    expect(code(await f.request('POST', `${path}/cancel`, {}))).toEqual([409, 'too_late']);
    expect((await f.request('POST', `${path}/ask-to-move`, {})).statusCode).toBe(404);
    const asked = await c.request('POST', `${path}/ask-to-move`, { note: ' Zahnarzt ' });
    expect(asked.json()).toMatchObject({ move_asked: true, can_move: false, note: 'Zahnarzt' });
    expect(h.jobs.at(-1)).toEqual(['call_move_asked_fan', call.id]);
    const { slots } = (await f.request('GET', `${path}/slots`)).json();
    await h.db.bookings.update({ where: { id: call.id }, data: { moves: 3 } });
    const moved = await f.request('POST', `${path}/move`, { start: later(slots) });
    // Auf Bitte des Creators zählt es nicht zu den eigenen Versuchen.
    expect(moved.json()).toMatchObject({ move_asked: false, note: null, status: 'booked' });

    expect((await c.request('POST', `${path}/cancel`, { note: 'Leider krank' })).json()).toMatchObject({
      status: 'canceled',
      canceled_by: 'creator',
      note: 'Leider krank',
    });
    expect(h.jobs.at(-1)).toEqual(['call_canceled_fan', call.id]);
    expect(await refund()).toMatchObject({ reason: 'booking_canceled', initiated_by: c.user.id });
  });
});

describe('Nach dem Call', () => {
  it('gibt das Geld frei, wenn der Creator da war, sonst geht es zurück', async () => {
    const [held, missed, late] = [await booked(), await booked(), await booked()];
    const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000);
    await held.began(40, { creator_joined_at: ago(38) });
    await missed.began(40, { fan_joined_at: ago(40) });
    await late.began(40, { creator_joined_at: ago(20) });
    const refunded = await settleBookings(h.db, fail);
    expect(refunded.map(({ id, event }) => [id, event]).sort()).toEqual(
      [
        [missed.call.id, 'missed'],
        [late.call.id, 'missed'],
      ].sort(),
    );
    expect(await settleBookings(h.db, fail)).toEqual([]);
    expect((await held.transfer()).status).toBe('scheduled');
    expect(await held.refund()).toBeNull();
    expect((await held.f.request('GET', held.path)).json().status).toBe('completed');
    expect(await missed.refund()).toMatchObject({ reason: 'booking_missed', initiated_by: null });
    expect(await list(missed.f, 'as=fan&state=done')).toMatchObject([{ status: 'missed' }]);
  });

  it('erinnert je einmal am Tag und in der Stunde davor', async () => {
    const { c, f, call, began } = await booked();
    const mine = async () => (await bookingsDueSoon(h.db)).filter((row) => row.id === call.id);
    const planned_at = new Date(Date.now() - 48 * HOUR);
    await began(-20 * 60, { planned_at });
    expect(await mine()).toMatchObject([{ event: 'tomorrow' }]);
    expect(await mine()).toEqual([]);
    await began(-50);
    expect(await mine()).toEqual([{ id: call.id, event: 'soon', users: [f.user.id, c.user.id] }]);
    expect(await mine()).toEqual([]);
    expect((await c.request('GET', '/v1/studio/home')).json().tasks).toMatchObject([
      { kind: 'call_soon', title: 'Bald hast du einen Video-Call' },
    ]);
  });
});

describe('Video-Raum', () => {
  it('öffnet nur für beide Seiten und nur um den Call herum', async () => {
    const { f, c, path, began } = await booked();
    expect(code(await f.request('GET', `${path}/room`))).toEqual([409, 'room_closed']);
    await began(-9);
    expect((await f.request('GET', `${path}/room`)).json()).toEqual({ side: 'fan', ice_servers: [] });
    expect((await c.request('GET', `${path}/room`)).json().side).toBe('creator');
    expect((await (await fan()).request('GET', `${path}/room`)).statusCode).toBe(404);
    await began(45);
    expect(code(await f.request('GET', `${path}/room`))).toEqual([409, 'room_closed']);
  });

  it('reicht Meldungen an die andere Seite weiter und hält fest, wer da war', async () => {
    const { f, c, call, path, began } = await booked();
    await began(1);
    const join = async (client: Client, session: string) => {
      const request: object = {
        socket: { remoteAddress: '127.0.0.1' },
        headers: { origin: ORIGIN, cookie: `session=${client.cookies.session}` },
      };
      const socket = await h.app.injectWS(`${path}/live?session=${session}`, request);
      const events: { from: string; kind: string }[] = [];
      socket.on('message', (data) => events.push(JSON.parse(String(data))));
      return { socket, events };
    };
    const [mira, lea] = [randomUUID(), randomUUID()];
    const creatorSide = await join(c, mira);
    const read = () => h.db.bookings.findUniqueOrThrow({ where: { id: call.id } });
    await expect.poll(async () => (await read()).creator_joined_at).not.toBeNull();
    const fanSide = await join(f, lea);
    await expect.poll(() => creatorSide.events).toEqual([{ from: 'fan', session: lea, kind: 'join' }]);
    const data = { type: 'offer', sdp: 'v=0'.padEnd(20_000, 'x') };
    const offer = { session: mira, kind: 'description', data };
    expect((await c.request('POST', `${path}/signals`, offer)).statusCode).toBe(204);
    await expect.poll(() => fanSide.events).toEqual([{ from: 'creator', ...offer }]);
    expect(code(await c.request('POST', `${path}/signals`, { session: mira, kind: 'join' }))).toEqual([
      422,
      'invalid_input',
    ]);
    fanSide.socket.terminate();
    await expect.poll(() => creatorSide.events.at(-1)).toEqual({ from: 'fan', session: lea, kind: 'leave' });
    creatorSide.socket.terminate();

    await expect(join(await fan(), randomUUID())).rejects.toThrow('404');
  });

  it('gibt Zugangsdaten auf Zeit für den Vermittler', () => {
    const env = { TURN_HOST: 'turn.example', TURN_SECRET: 'x'.repeat(32) } as Parameters<
      typeof iceServers
    >[0];
    const [server] = iceServers(env, 'abc', 1_000_000);
    expect(server!.urls).toEqual([
      'turn:turn.example:3478?transport=udp',
      'turn:turn.example:3478?transport=tcp',
    ]);
    expect(server!.username).toBe('22600:abc');
    expect(server!.credential).toBe(
      createHmac('sha1', env.TURN_SECRET!).update('22600:abc').digest('base64'),
    );
  });
});
