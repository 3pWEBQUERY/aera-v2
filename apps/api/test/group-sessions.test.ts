import { randomUUID } from 'node:crypto';
import { sessionsDueSoon, settleSessions } from '@aera/db/group-sessions';
import { bookPayment, completeOrder, recordPayment } from '@aera/db/purchases';
import { applyRefund, requestRefund } from '@aera/db/refunds';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { code, createFakeBilling, createHarness, ORIGIN, type Harness } from './harness';

let h: Harness;
const { billing } = createFakeBilling();
beforeAll(async () => {
  h = await createHarness({ billing });
}, 60_000);
afterAll(() => h?.close());

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
let count = 0;
type Client = Awaited<ReturnType<Harness['signIn']>>;
const fan = () => h.signIn(`group-fan${++count}@example.com`);
const fail = (err: unknown) => {
  throw err;
};

async function creator({ birth = '1996-03-14', payouts = true } = {}) {
  const handle = `group${++count}`;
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

const inDays = (days: number) => new Date(Date.now() + days * DAY).toISOString();
const plan = (more: object = {}) => ({
  title: 'Schreibwerkstatt',
  description: 'Wir lesen eure Texte.',
  starts_at: inDays(3),
  minutes: 60,
  seats: 2,
  cancel_hours: 24,
  prices: [{ currency: 'CHF', amount_minor: 2500 }],
  published: true,
  ...more,
});
async function open(more: object = {}) {
  const c = await creator();
  const made = await c.request('POST', '/v1/group-sessions', plan(more));
  expect(made.statusCode).toBe(201);
  return { c, session: made.json(), path: `/v1/group-sessions/${made.json().id}` };
}
const buy = (client: Pick<Client, 'request'>, c: Creator, id: string) =>
  client.request(
    'POST',
    '/v1/checkout',
    {
      creator_id: c.id,
      item: { kind: 'group_session', id },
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
    await bookPayment(tx, payment.id, { processingFee: 100, settlementCurrency: 'CHF', settlementRate: 1 });
    return payment;
  });
/** Kauft einen Platz und bezahlt ihn. */
async function join(c: Creator, id: string, client?: Client) {
  const f = client ?? (await fan());
  const made = await buy(f, c, id);
  expect(made.statusCode).toBe(201);
  const payment = await pay(made.json().order_id);
  const seat = await h.db.group_seats.findUniqueOrThrow({ where: { order_id: made.json().order_id } });
  return {
    f,
    seat,
    transfer: () => h.db.transfers.findFirstOrThrow({ where: { payment_id: payment.id } }),
    refund: () => h.db.refunds.findFirst({ where: { payment_id: payment.id } }),
    now: () => h.db.group_seats.findUniqueOrThrow({ where: { id: seat.id } }),
  };
}
/** Rückt die Session so, dass sie vor so vielen Minuten begann. */
const began = (id: string, minutes: number, data: object = {}) => {
  const starts_at = new Date(Date.now() - minutes * MINUTE);
  return h.db.group_sessions.update({
    where: { id },
    data: { starts_at, ends_at: new Date(starts_at.getTime() + HOUR), ...data },
  });
};
const offers = async (c: Creator) =>
  (await h.browser().request('GET', `/v1/creators/${c.handle}`)).json().group_offers;

describe('Gruppen-Sessions ansetzen (D-8)', () => {
  it('zeigt sie auf der Seite, sobald alles stimmt', async () => {
    const { c, session, path } = await open({ published: false, prices: [] });
    expect(session).toMatchObject({ status: 'draft', seats: 2, seats_left: 2, side: 'creator', seat: null });
    expect(await offers(c)).toEqual([]);
    expect((await h.browser().request('GET', path)).statusCode).toBe(404);
    expect(code(await c.request('PUT', path, plan({ prices: [] })))).toEqual([422, 'invalid_input']);
    expect(code(await c.request('PUT', path, plan({ starts_at: inDays(-1) })))).toEqual([
      422,
      'invalid_input',
    ]);
    expect(code(await c.request('PUT', path, plan({ starts_at: inDays(400) })))).toEqual([
      422,
      'invalid_input',
    ]);
    expect(code(await c.request('PUT', path, plan({ seats: 4 })))).toEqual([422, 'invalid_input']);
    expect((await c.request('PUT', path, plan())).json().status).toBe('published');
    expect(await offers(c)).toMatchObject([
      { id: session.id, title: 'Schreibwerkstatt', minutes: 60, seats_left: 2 },
    ]);
    expect((await h.browser().request('GET', path)).json()).toMatchObject({ side: 'fan', seat: null });
    expect((await c.request('GET', '/v1/group-sessions?as=creator')).json().items).toHaveLength(1);
    expect((await c.request('DELETE', path)).statusCode).toBe(204);
    expect((await c.request('GET', path)).statusCode).toBe(404);

    const young = await creator({ birth: `${new Date().getUTCFullYear() - 17}-01-01` });
    expect(code(await young.request('POST', '/v1/group-sessions', plan()))).toEqual([403, 'age_restricted']);
    const unpaid = await creator({ payouts: false });
    expect(code(await unpaid.request('POST', '/v1/group-sessions', plan()))).toEqual([409, 'payout_missing']);
  });

  it('belegt die Agenda gemeinsam mit den Calls', async () => {
    const { c, session } = await open();
    expect(code(await c.request('POST', '/v1/group-sessions', plan()))).toEqual([409, 'calendar_busy']);
    // Sich selbst steht eine Session nicht im Weg.
    expect(
      (await c.request('PUT', `/v1/group-sessions/${session.id}`, plan({ title: 'Neu' }))).statusCode,
    ).toBe(200);
    await c.request('PUT', '/v1/booking-settings', {
      hours: [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, from: '00:00', to: '23:59' })),
      gap_minutes: 0,
      notice_hours: 1,
      ahead_days: 14,
      cancel_hours: 24,
    });
    const type = await c.request('POST', '/v1/booking-types', {
      title: 'Call',
      description: null,
      minutes: 30,
      prices: [{ currency: 'CHF', amount_minor: 1000 }],
      published: true,
    });
    const { slots } = (await h.browser().request('GET', `/v1/booking-types/${type.json().id}/slots`)).json();
    const now = await h.db.group_sessions.findUniqueOrThrow({ where: { id: session.id } });
    const clash = (slots as string[]).filter(
      (slot) =>
        Date.parse(slot) < now.ends_at.getTime() && Date.parse(slot) + 30 * MINUTE > now.starts_at.getTime(),
    );
    expect(slots.length).toBeGreaterThan(0);
    expect(clash).toEqual([]);
    const { url } = (await c.request('POST', '/v1/booking-settings/feed')).json();
    expect((await h.browser().request('GET', new URL(url).pathname)).body).toContain(
      `UID:${session.id}@aera`,
    );
  });
});

describe('Plätze kaufen und aufgeben (D-8)', () => {
  it('verkauft nie mehr Plätze, als es gibt', async () => {
    const { c, session, path } = await open();
    const people = await Promise.all([fan(), fan(), fan(), fan()]);
    const tries = await Promise.all(people.map((f) => buy(f, c, session.id)));
    expect(tries.map((r) => r.statusCode).sort()).toEqual([201, 201, 409, 409]);
    expect(tries.filter((r) => r.statusCode === 409).map((r) => r.json().code)).toEqual([
      'sold_out',
      'sold_out',
    ]);
    expect(await offers(c)).toMatchObject([{ seats_left: 0 }]);

    // Eine Zahlung kommt erst an, als der Platz schon weg ist.
    const [first, second] = tries.filter((r) => r.statusCode === 201).map((r) => r.json().order_id);
    await h.db.orders.update({ where: { id: first }, data: { created_at: new Date(Date.now() - HOUR) } });
    const late = await join(c, session.id);
    await pay(second);
    await pay(first);
    const seat = await h.db.group_seats.findUniqueOrThrow({ where: { order_id: first } });
    expect(seat.status).toBe('taken');
    expect(await settleSessions(h.db, fail)).toContainEqual({
      id: session.id,
      seat_id: seat.id,
      event: 'taken',
    });
    const payment = await h.db.payments.findFirstOrThrow({ where: { order_id: first } });
    expect(await h.db.refunds.findFirst({ where: { payment_id: payment.id } })).toMatchObject({
      reason: 'session_canceled',
      amount_minor: 2500n,
    });
    expect((await late.f.request('GET', path)).json().seat).toMatchObject({
      status: 'booked',
      can_leave: true,
    });
  });

  it('gibt jeder Person nur einen Platz und lässt sie wieder gehen', async () => {
    const { c, session, path } = await open({ seats: 3 });
    const { f, seat, refund, now } = await join(c, session.id);
    expect(code(await buy(f, c, session.id))).toEqual([409, 'already_owned']);
    expect((await f.request('GET', '/v1/group-sessions')).json().items).toMatchObject([
      { id: session.id, side: 'fan', seats_left: 2, seat: { id: seat.id, status: 'booked' } },
    ]);
    const orders = (await f.request('GET', '/v1/orders')).json();
    expect(JSON.stringify(orders)).toContain('Schreibwerkstatt');
    expect((await c.request('GET', `${path}/seats`)).json().items).toMatchObject([
      { id: seat.id, status: 'booked', joined: false },
    ]);
    expect((await f.request('GET', `${path}/seats`)).statusCode).toBe(403);
    expect((await c.request('GET', '/v1/studio/activity')).json().items).toMatchObject([
      { kind: 'group_session', label: 'Schreibwerkstatt', amount: { amount_minor: 2500, currency: 'CHF' } },
    ]);

    const left = await f.request('POST', `${path}/leave`);
    expect(left.json().seat).toMatchObject({ status: 'canceled', canceled_by: 'fan', can_leave: false });
    expect(h.jobs).toContainEqual(['session_left_creator', seat.id]);
    expect(await refund()).toMatchObject({ reason: 'session_canceled', amount_minor: 2500n });
    expect((await now()).status).toBe('canceled');
    expect(code(await f.request('POST', `${path}/leave`))).toEqual([409, 'session_closed']);
    expect((await f.request('GET', '/v1/group-sessions?state=done')).json().items).toHaveLength(1);

    // Nochmals buchen geht. Kurz vor dem Beginn kostet eine Absage den Platz.
    await join(c, session.id, f);
    expect((await f.request('GET', '/v1/group-sessions?state=done')).json().items).toEqual([]);
    await began(session.id, -120);
    expect(code(await f.request('POST', `${path}/leave`))).toEqual([409, 'too_late']);
  });

  it('hält Zeit und Dauer fest, sobald Plätze verkauft sind', async () => {
    const { c, session, path } = await open({ seats: 3 });
    await Promise.all([join(c, session.id), join(c, session.id), join(c, session.id)]);
    const same = { starts_at: session.starts_at, seats: 3 };
    expect((await c.request('PUT', path, plan({ ...same, title: 'Neuer Titel' }))).json()).toMatchObject({
      title: 'Neuer Titel',
      seats_left: 0,
    });
    for (const more of [{ starts_at: inDays(5) }, { minutes: 90 }, { published: false }])
      expect(code(await c.request('PUT', path, plan({ ...same, ...more })))).toEqual([409, 'session_sold']);
    expect(code(await c.request('PUT', path, plan({ ...same, seats: 2 })))).toEqual([422, 'invalid_input']);
    expect(code(await c.request('DELETE', path))).toEqual([409, 'session_sold']);
  });

  it('erstattet allen, wenn der Creator absagt', async () => {
    const { c, session, path } = await open();
    const seats = [await join(c, session.id), await join(c, session.id)];
    const canceled = await c.request('POST', `${path}/cancel`, { note: 'Ich bin krank.' });
    expect(canceled.json()).toMatchObject({ status: 'canceled', note: 'Ich bin krank.' });
    for (const { f, seat, refund } of seats) {
      expect(await refund()).toMatchObject({ reason: 'session_canceled', initiated_by: c.user.id });
      expect(h.jobs).toContainEqual(['session_canceled_fan', seat.id]);
      expect((await f.request('GET', path)).json()).toMatchObject({
        note: 'Ich bin krank.',
        seat: { status: 'canceled', canceled_by: 'creator' },
      });
    }
    expect(code(await c.request('POST', `${path}/cancel`, {}))).toEqual([409, 'session_closed']);
    expect(await offers(c)).toEqual([]);
    const fresh = await fan();
    expect((await buy(fresh, c, session.id)).statusCode).toBe(409);
  });
});

describe('Raum und Abschluss (D-8)', () => {
  it('lässt nur hinein, wer einen Platz hat, und nur zur richtigen Zeit', async () => {
    const { c, session, path } = await open();
    const { f, seat } = await join(c, session.id);
    const enter = (client: Pick<Client, 'request'>) => client.request('GET', `${path}/room`);
    expect(code(await enter(f))).toEqual([409, 'room_closed']);
    await began(session.id, 1);
    expect((await enter(await fan())).statusCode).toBe(404);
    expect((await enter(f)).json()).toEqual({ me: seat.id, ice_servers: [] });
    expect((await enter(c)).json().me).toBe('creator');
    await began(session.id, 75);
    expect(code(await enter(f))).toEqual([409, 'room_closed']);
    await settleSessions(h.db, fail);
  });

  it('reicht Meldungen im Raum weiter, und der Creator moderiert', async () => {
    const { c, session, path } = await open({ seats: 3 });
    const [noah, lea] = [await join(c, session.id), await join(c, session.id)];
    await began(session.id, 1);
    const enter = async (client: Client) => {
      const id = randomUUID();
      const request: object = {
        socket: { remoteAddress: '127.0.0.1' },
        headers: { origin: ORIGIN, cookie: `session=${client.cookies.session}` },
      };
      const socket = await h.app.injectWS(`${path}/live?session=${id}`, request);
      const events: Record<string, unknown>[] = [];
      let closed: number | undefined;
      socket.on('message', (data) => events.push(JSON.parse(String(data))));
      socket.on('close', (reason) => (closed = reason));
      return { id, socket, events, closed: () => closed };
    };
    const host = await enter(c);
    await expect
      .poll(
        async () =>
          (await h.db.group_sessions.findUniqueOrThrow({ where: { id: session.id } })).creator_joined_at,
      )
      .not.toBeNull();
    const first = await enter(noah.f);
    await expect
      .poll(() => host.events)
      .toMatchObject([{ kind: 'join', from: noah.seat.id, session: first.id, name: expect.any(String) }]);
    const second = await enter(lea.f);
    await expect.poll(() => first.events).toMatchObject([{ kind: 'join', from: lea.seat.id }]);
    await expect
      .poll(async () => (await c.request('GET', `${path}/seats`)).json().items)
      .toMatchObject([{ joined: true }, { joined: true }]);

    // Was an eine Person geht, sehen die anderen nicht. Den Absender setzt der Server.
    const signal = { session: host.id, kind: 'description', data: { type: 'offer', sdp: 'v=0' } };
    const send = (client: Client, body: object) => client.request('POST', `${path}/signals`, body);
    expect((await send(c, { to: noah.seat.id, signal })).statusCode).toBe(204);
    await expect
      .poll(() => first.events.at(-1))
      .toEqual({ from: 'creator', name: 'Mira Vale', to: noah.seat.id, ...signal });
    expect(code(await send(c, { to: noah.seat.id, signal: { session: host.id, kind: 'removed' } }))).toEqual([
      422,
      'invalid_input',
    ]);

    const body = { seat_id: noah.seat.id };
    expect((await noah.f.request('POST', `${path}/room/remove`, body)).statusCode).toBe(404);
    expect((await c.request('POST', `${path}/room/mute`, { seat_id: randomUUID() })).statusCode).toBe(404);
    expect((await c.request('POST', `${path}/room/mute`, body)).statusCode).toBe(204);
    await expect.poll(() => first.events.at(-1)).toMatchObject({ kind: 'mute', to: noah.seat.id });
    expect((await c.request('POST', `${path}/room/remove`, body)).statusCode).toBe(204);
    await expect.poll(() => first.closed()).toBe(1008);
    await expect.poll(() => second.events.map(({ kind }) => kind)).toContain('removed');
    expect(second.events).not.toContainEqual(expect.objectContaining({ to: noah.seat.id }));
    expect(second.events).toContainEqual(expect.objectContaining({ kind: 'removed', person: noah.seat.id }));
    expect(code(await noah.f.request('GET', `${path}/room`))).toEqual([403, 'room_removed']);
    expect(code(await send(noah.f, { to: 'creator', signal }))).toEqual([403, 'room_removed']);
    await expect(enter(noah.f)).rejects.toThrow('403');
    host.socket.terminate();
    second.socket.terminate();
  });

  it('zahlt den Creator nach der Session aus und erstattet, wenn er fehlt', async () => {
    const good = await open();
    const attended = await join(good.c, good.session.id);
    expect((await attended.transfer()).status).toBe('awaiting_delivery');
    await began(good.session.id, 61, { creator_joined_at: new Date(Date.now() - 50 * MINUTE) });
    const bad = await open();
    const waited = await join(bad.c, bad.session.id);
    await began(bad.session.id, 61, { creator_joined_at: new Date(Date.now() - 10 * MINUTE) });
    const empty = await open();
    await began(empty.session.id, 61);

    const notices = await settleSessions(h.db, fail);
    expect((await attended.transfer()).status).toBe('scheduled');
    expect((await attended.now()).status).toBe('completed');
    expect(await attended.refund()).toBeNull();
    expect(await waited.refund()).toMatchObject({ reason: 'session_missed', initiated_by: null });
    expect((await waited.now()).status).toBe('missed');
    expect(notices).toEqual([
      { id: bad.session.id, event: 'missed' },
      { id: bad.session.id, seat_id: waited.seat.id, event: 'missed' },
    ]);
    // Ohne verkauften Platz hat niemand etwas verpasst.
    expect((await empty.c.request('GET', empty.path)).json().status).toBe('completed');
    expect(await settleSessions(h.db, fail)).toEqual([]);
  });

  it('gibt den Platz frei, wenn der Creator von Hand erstattet', async () => {
    const { c, session } = await open();
    const { seat, now } = await join(c, session.id);
    const payment = await h.db.payments.findFirstOrThrow({ where: { order_id: seat.order_id } });
    const refund = await requestRefund(h.db, {
      paymentId: payment.id,
      reason: 'requested',
      initiatedBy: c.user.id,
    });
    await h.db.$transaction((tx) => applyRefund(tx, refund.id, { stripeId: 're_1', status: 'succeeded' }));
    expect((await now()).status).toBe('refunded');
    expect(await offers(c)).toMatchObject([{ seats_left: 2 }]);
  });

  it('erinnert alle genau einmal', async () => {
    const { c, session } = await open();
    const { f, seat } = await join(c, session.id);
    await h.db.group_seats.update({
      where: { id: seat.id },
      data: { booked_at: new Date(Date.now() - 2 * DAY) },
    });
    const mine = async () => (await sessionsDueSoon(h.db)).filter(({ id }) => id === session.id);
    expect(await mine()).toEqual([]);
    await began(session.id, -20 * 60);
    const both = (event: string) => [
      { id: session.id, seat_id: seat.id, user_id: f.user.id, event },
      { id: session.id, seat_id: null, user_id: c.user.id, event },
    ];
    expect(await mine()).toEqual(both('tomorrow'));
    await began(session.id, -30);
    expect(await mine()).toEqual(both('soon'));
    expect(await mine()).toEqual([]);
  });
});
