import { randomUUID } from 'node:crypto';
import { completeOrder, recordPayment } from '@aera/db/purchases';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { code, createFakeBilling, createHarness, ORIGIN, type Harness } from './harness';

let h: Harness;
const { state: stripe, billing } = createFakeBilling();
beforeAll(async () => {
  h = await createHarness({ billing });
});
afterAll(() => h?.close());

let count = 0;
type Client = Awaited<ReturnType<Harness['signIn']>>;
const fan = () => h.signIn(`fan${++count}@example.com`);
/** Creator mit eingerichteter Auszahlung, der bezahlte Nachrichten annimmt. */
async function creator({ who = 'paid_only', birth = '1996-03-14' } = {}) {
  const handle = `brief${++count}`;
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
          payouts_enabled: true,
        },
      },
      inbox_settings: {
        create: {
          who_can_write: who,
          paid_messages_enabled: true,
          reply_deadline_days: 5,
          inbox_prices: { create: { currency: 'CHF', amount_minor: 1500 } },
        },
      },
    },
  });
  return { ...client, id, handle };
}
type Creator = Awaited<ReturnType<typeof creator>>;

const buy = (client: Pick<Client, 'request'>, c: Creator, more: object = {}) =>
  client.request(
    'POST',
    '/v1/checkout',
    {
      creator_id: c.id,
      item: { kind: 'paid_message', message: '  Magst du mein Demo hören?\0 ' },
      currency: 'CHF',
      age_confirmed: true,
      withdrawal_waiver: true,
      ...more,
    },
    { 'idempotency-key': randomUUID() },
  );
/** Was der Worker nach der Zahlung festhält. */
const pay = (orderId: string) =>
  h.db.$transaction(async (tx) => {
    const order = await completeOrder(tx, orderId, new Date());
    await recordPayment(tx, {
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
  });
const contact = async (client: Client, c: Creator) =>
  (await client.request('GET', `/v1/creators/${c.handle}/contact`)).json();
const talks = async (client: Client, query: string) =>
  (await client.request('GET', `/v1/conversations?${query}`)).json().items;

describe('Bezahlte Nachricht (D-2)', () => {
  it('erscheint erst nach der Zahlung und ist mit der Antwort erledigt', async () => {
    const [c, f] = [await creator(), await fan()];
    expect(await contact(f, c)).toMatchObject({
      can_write_free: false,
      needs: null,
      paid_messages_enabled: true,
      prices: [{ amount_minor: 1500, currency: 'CHF' }],
      reply_deadline_days: 5,
    });
    const made = await buy(f, c);
    expect(made.statusCode).toBe(201);
    expect(made.json().total).toEqual({ amount_minor: 1500, currency: 'CHF' });
    expect([...stripe.checkouts.values()].at(-1)).toMatchObject({
      label: 'Nachricht an Mira Vale',
      returnUrl: `${ORIGIN}/nachricht/${c.handle}?kasse=${made.json().checkout_token}`,
    });

    // Solange nichts bezahlt ist, sieht niemand etwas davon.
    for (const filter of ['all', 'paid', 'due_soon'])
      expect(await talks(c, `as=creator&filter=${filter}`)).toEqual([]);
    expect(await talks(f, 'as=fan')).toEqual([]);
    expect((await contact(f, c)).conversation_id).toBeNull();
    expect((await c.request('GET', '/v1/studio/home')).json().tasks).toEqual([]);

    await pay(made.json().order_id);
    const status = await f.request('GET', `/v1/checkout/${made.json().checkout_token}`);
    expect(status.json()).toMatchObject({
      status: 'paid',
      kind: 'paid_message',
      has_access: true,
      target_path: `/nachricht/${c.handle}`,
    });
    const [talk] = await talks(c, 'as=creator&filter=paid');
    expect(talk).toMatchObject({
      has_open_paid_message: true,
      last_message: {
        body: 'Magst du mein Demo hören?',
        paid: { amount: { amount_minor: 1500, currency: 'CHF' }, status: 'awaiting_reply' },
      },
    });
    const days = (Date.parse(talk.next_reply_due_at) - Date.now()) / (24 * 3600_000);
    expect(days).toBeCloseTo(5, 1);
    expect((await c.request('GET', '/v1/studio/home')).json().tasks).toEqual([
      {
        kind: 'paid_message_due',
        title: 'Eine bezahlte Nachricht beantworten',
        due_at: talk.next_reply_due_at,
        target_path: '/studio/postfach?filter=paid',
      },
    ]);

    const path = `/v1/conversations/${talk.id}/messages`;
    // Ohne nochmals zu bezahlen, geht es für den Fan nicht weiter.
    expect(code(await f.request('POST', path, { body: 'Und?' }))).toEqual([403, 'writing_not_allowed']);
    expect((await c.request('POST', path, { body: 'Gern!' })).statusCode).toBe(201);
    expect((await f.request('GET', path)).json().items).toMatchObject([
      { body: 'Gern!', paid: null },
      { paid: { status: 'answered' } },
    ]);
    expect((await c.request('GET', '/v1/studio/home')).json().tasks).toEqual([]);
    expect((await buy(f, c)).statusCode).toBe(201);
  });

  it('nennt das Angebot der Kasse und braucht ein Konto', async () => {
    const [c, f] = [await creator({ who: 'members' }), await fan()];
    const quote = await f.request('POST', '/v1/checkout/quote', {
      creator_id: c.id,
      item: { kind: 'paid_message', message: 'Hallo' },
      currency: 'CHF',
      age_confirmed: false,
      withdrawal_waiver: false,
    });
    expect(quote.json()).toMatchObject({ item_label: 'Nachricht an Mira Vale', prices: [] });
    expect(code(await buy(h.browser(), c, { email: 'gast@example.com' }))).toEqual([401, 'unauthorized']);
    expect(code(await buy(f, c, { currency: 'EUR' }))).toEqual([409, 'not_for_sale']);
    expect(code(await buy(f, c, { withdrawal_waiver: false }))).toEqual([422, 'invalid_input']);
    expect(code(await buy(f, c, { item: { kind: 'paid_message', message: '  ' } }))).toEqual([
      422,
      'invalid_input',
    ]);
    expect(code(await buy(c, c))).toEqual([409, 'own_page']);
  });

  it('verkauft nichts, wenn der Creator es nicht will oder nicht darf', async () => {
    const f = await fan();
    const refused = async (c: Creator) => {
      expect(code(await buy(f, c))).toEqual([409, 'not_for_sale']);
      expect((await contact(f, c)).paid_messages_enabled).toBe(false);
    };
    await refused(await creator({ who: 'nobody' }));
    await refused(await creator({ birth: `${new Date().getUTCFullYear() - 17}-01-01` }));
    const off = await creator();
    await h.db.creator_features.updateMany({ where: { creator_id: off.id }, data: { enabled: false } });
    await refused(off);
    const unpaid = await creator();
    await h.db.payout_accounts.update({
      where: { creator_id: unpaid.id },
      data: { payouts_enabled: false },
    });
    await refused(unpaid);
    const blocking = await creator();
    await h.db.conversations.create({
      data: { creator_id: blocking.id, user_id: f.user.id, blocked_at: new Date() },
    });
    await refused(blocking);
  });
});
