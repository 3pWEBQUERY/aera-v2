import { clear, wire, uploadPrivate, legacyMedia } from './direct';
import { randomUUID } from 'node:crypto';
import { completeOrder, recordPayment } from '@aera/db/purchases';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { code, createFakeBilling, createHarness, ORIGIN, totpFrom, type Harness } from './harness';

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

const buy = async (
  client: Pick<Client, 'request'> & Partial<Pick<Client, 'user'>>,
  c: Creator,
  more: object = {},
) =>
  client.request(
    'POST',
    '/v1/checkout',
    {
      creator_id: c.id,
      item: {
        kind: 'paid_message',
        ...('item' in more || !client.user || client.user.id === c.user.id
          ? { seal: 'a.b.c' }
          : await wire(
              h,
              { user: client.user },
              { creator_id: c.id, user_id: client.user.id },
              'Magst du mein Demo hören?',
              'paid',
            )),
      },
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
        body: null,
        seal: expect.any(String),
        paid: { amount: { amount_minor: 1500, currency: 'CHF' }, status: 'awaiting_reply' },
      },
    });
    expect(await clear(h, c, talk.id, talk.last_message, undefined, true)).toBe('Magst du mein Demo hören?');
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
    expect(code(await f.request('POST', path, await wire(h, f, talk.id, 'Und?')))).toEqual([
      403,
      'writing_not_allowed',
    ]);
    expect((await c.request('POST', path, await wire(h, c, talk.id, 'Gern!'))).statusCode).toBe(201);
    expect((await f.request('GET', path)).json().items).toMatchObject([
      { body: null, seal: expect.any(String), paid: null },
      { paid: { status: 'answered' } },
    ]);
    expect((await c.request('GET', '/v1/studio/home')).json().tasks).toEqual([]);
    expect((await buy(f, c)).statusCode).toBe(201);
  });

  it('nennt das Angebot der Kasse und braucht ein Konto', async () => {
    const [c, f] = [await creator({ who: 'members' }), await fan()];
    const quote = await f.request('POST', '/v1/checkout/quote', {
      creator_id: c.id,
      item: {
        kind: 'paid_message',
        ...(await wire(h, f, { creator_id: c.id, user_id: f.user.id }, 'Hallo', 'paid')),
      },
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

describe('Bezahlter Anhang (D-3)', () => {
  /** Fertig hochgeladene Datei; Bilder samt den Fassungen, die sonst der Worker anlegt. */
  async function media(c: Creator, kind: 'image' | 'audio' | 'file' = 'image', data: object = {}) {
    const row = await h.db.media_assets.create({
      data: {
        creator_id: c.id,
        uploaded_by: c.user.id,
        kind,
        purpose: 'message',
        status: 'ready',
        file_name: 'geheim.bin',
        mime_type: kind === 'audio' ? 'audio/mpeg' : 'application/pdf',
        size_bytes: 10,
        storage_key: kind === 'image' ? null : `uploads/${randomUUID()}`,
        ...data,
      },
    });
    for (const variant of kind === 'image' ? ['display', 'blur_medium'] : []) {
      const storage_key = `images/${row.id}/${variant}.webp`;
      h.files.set(storage_key, Buffer.from(variant));
      await h.db.media_variants.create({
        data: { media_id: row.id, kind: variant, storage_key, mime_type: 'image/webp', width: 8, height: 8 },
      });
    }
    return row.id;
  }
  const talk = (c: Creator, f: Client) =>
    h.db.conversations.create({
      data: { creator_id: c.id, user_id: f.user.id, last_message_at: new Date() },
    });
  const price = { amount_minor: 500, currency: 'CHF' };
  const unlockItem = (id: string) => ({ item: { kind: 'message_unlock', id } });

  it('bleibt gesperrt, bis der Fan bezahlt', async () => {
    const [c, f, other] = [await creator(), await fan(), await fan()];
    const { id } = await talk(c, f);
    const path = `/v1/conversations/${id}/messages`;
    const [image, song] = [await media(c), await media(c, 'audio')];
    await legacyMedia(h, id, c, [image, song], price);
    const sent = (await c.request('GET', path)).json().items[0];
    expect(sent).toMatchObject({
      body: null,
      attachments: [
        { kind: 'image', locked: false, media: { id: image } },
        { kind: 'audio', locked: false, media: { id: song } },
      ],
      unlock: { price, unlocked: false },
    });
    const unlock = sent.unlock.id;

    const image200 = async (client: Pick<Client, 'request'>, variant: string) =>
      (await client.request('GET', `/v1/images/${image}/${variant}`)).statusCode === 200;
    const link = async (client: Pick<Client, 'request'>) =>
      (await client.request('POST', `/v1/media/${song}/link`)).statusCode;
    const [locked] = (await f.request('GET', path)).json().items;
    expect(locked.attachments).toEqual([
      {
        kind: 'image',
        locked: true,
        media: null,
        blurred: {
          media_id: image,
          url: `${ORIGIN}/v1/images/${image}/blur`,
          width: null,
          height: null,
          alt: null,
        },
      },
      { kind: 'audio', locked: true, media: null, blurred: null },
    ]);
    expect(JSON.stringify(locked)).not.toContain('geheim');
    expect([await image200(f, 'display'), await image200(f, 'blur'), await link(f)]).toEqual([
      false,
      true,
      404,
    ]);
    expect([await image200(c, 'display'), await link(c)]).toEqual([true, 200]);

    expect(code(await buy(other, c, unlockItem(unlock)))).toEqual([409, 'not_for_sale']);
    expect(code(await buy(f, c, { ...unlockItem(unlock), currency: 'EUR' }))).toEqual([409, 'not_for_sale']);
    const first = await buy(f, c, unlockItem(unlock));
    expect(first.json().total).toEqual(price);
    // Ein zweiter Beginn ersetzt den ersten, damit niemand doppelt bezahlt.
    const second = await buy(f, c, unlockItem(unlock));
    expect((await f.request('GET', `/v1/checkout/${first.json().checkout_token}`)).json().status).toBe(
      'expired',
    );
    await pay(second.json().order_id);

    const [open] = (await f.request('GET', path)).json().items;
    expect(open).toMatchObject({
      attachments: [
        { locked: false, media: { id: image, file_name: 'geheim.bin' }, blurred: null },
        { locked: false, media: { id: song } },
      ],
      unlock: { unlocked: true },
    });
    expect((await c.request('GET', path)).json().items[0].unlock.unlocked).toBe(true);
    expect([await image200(f, 'display'), await link(f)]).toEqual([true, 200]);
    // Gespräche sind privat, auch für die Moderation.
    const team = await fan();
    const setup = (await team.request('POST', '/v1/me/mfa')).json();
    await team.request('POST', '/v1/me/mfa/confirm', { code: totpFrom(setup.otpauth_url)() });
    await h.db.platform_roles.create({ data: { user_id: team.user.id, role: 'admin' } });
    expect((await team.request('GET', '/v1/admin/reports')).statusCode).toBe(200);
    for (const stranger of [other, h.browser(), team]) {
      expect([await image200(stranger, 'display'), await image200(stranger, 'blur')]).toEqual([false, false]);
      expect(await link(stranger)).toBe(404);
    }
    expect(code(await buy(f, c, unlockItem(unlock)))).toEqual([409, 'already_owned']);
  });

  it('geht auch ohne Preis und beantwortet eine bezahlte Nachricht', async () => {
    const [c, f] = [await creator(), await fan()];
    await pay((await buy(f, c)).json().order_id);
    const [{ id }] = await talks(f, 'as=fan');
    const path = `/v1/conversations/${id}/messages`;
    const payload = await uploadPrivate(h, c, id);
    expect((await c.request('POST', path, payload)).statusCode).toBe(201);
    const { items } = (await f.request('GET', path)).json();
    expect(items).toMatchObject([
      { file_count: 1, seal: payload.seal, unlock: null },
      { paid: { status: 'answered' } },
    ]);
    const blob = await h.db.inbox_blobs.findFirstOrThrow({ where: { message_id: items[0].id } });
    expect((await f.request('GET', '/v1/conversations/' + id + '/files/' + blob.id)).statusCode).toBe(200);
  });

  it('nimmt nur eigene, fertige Dateien und Preise von Erwachsenen an', async () => {
    const [c, f, stranger] = [await creator({ who: 'everyone' }), await fan(), await creator()];
    const { id } = await talk(c, f);
    const post = (client: Client, body: object) =>
      client.request('POST', `/v1/conversations/${id}/messages`, body);
    const own = await media(c);
    for (const body of [
      {},
      { body: 'Hallo', unlock_price: price },
      { media_ids: [own, own] },
      { media_ids: [await media(stranger)] },
      { media_ids: [await media(c, 'file', { purpose: 'content' })] },
      { media_ids: [await media(c, 'image', { status: 'processing' })] },
      { media_ids: [own], unlock_price: { ...price, amount_minor: 1 } },
    ]) {
      expect(code(await post(c, body))).toEqual([422, 'invalid_input']);
    }
    expect(code(await post(f, await uploadPrivate(h, f, id)))).toEqual([403, 'attachments_not_allowed']);

    await h.db.payout_accounts.update({ where: { creator_id: c.id }, data: { payouts_enabled: false } });
    expect(code(await post(c, await uploadPrivate(h, c, id, price)))).toEqual([409, 'payout_missing']);
    const birth_date = new Date(`${new Date().getUTCFullYear() - 17}-01-01`);
    await h.db.users.update({ where: { id: c.user.id }, data: { birth_date } });
    expect(code(await post(c, await uploadPrivate(h, c, id, price)))).toEqual([403, 'age_restricted']);
    expect((await post(c, await uploadPrivate(h, c, id))).statusCode).toBe(201);
  });
});
