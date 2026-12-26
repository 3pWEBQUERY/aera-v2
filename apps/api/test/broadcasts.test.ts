import { wire } from './direct';
import { randomUUID } from 'node:crypto';
import { sendBroadcasts } from '@aera/db/broadcasts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fixtures, type Fixtures } from './fixtures';
import { code, createHarness, type Harness } from './harness';

let h: Harness;
let make: Fixtures;
beforeAll(async () => {
  h = await createHarness();
  make = fixtures(h);
}, 60_000);
afterAll(() => h?.close());

type Creator = Awaited<ReturnType<Fixtures['creator']>>;
/** Was der Worker jede Minute tut. */
async function send() {
  const told: string[] = [];
  const pushed: string[] = [];
  const mails: string[] = [];
  const errors: unknown[] = [];
  await sendBroadcasts(h.db, {
    notify: async (users) => told.push(...users),
    push: async (ids) => pushed.push(...ids),
    email: async (ids) => mails.push(...ids),
    report: (err) => errors.push(err),
  });
  expect(errors).toEqual([]);
  // Jede Person bekommt auch eine Mitteilung auf ihre Geräte.
  expect(pushed).toHaveLength(told.length);
  return { told, mails };
}
const post = (c: Creator, body: object) => c.request('POST', '/v1/broadcasts', { body: 'Hallo', ...body });
const count = async (c: Creator, query = '') => (await c.get(`/broadcasts/audience?${query}`)).count;
const buy = async (
  c: Creator,
  user_id: string,
  item: { kind: string; product_id?: string; message_unlock_id?: string },
) => {
  const order = await h.db.orders.create({
    data: { creator_id: c.id, user_id, currency: 'CHF', total_minor: 500, status: 'paid' },
  });
  await h.db.order_items.create({
    data: { creator_id: c.id, order_id: order.id, amount_minor: 500, ...item },
  });
};
const upload = async (c: Creator, more: object = {}) =>
  (
    await h.db.media_assets.create({
      data: {
        creator_id: c.id,
        uploaded_by: c.user.id,
        kind: 'image',
        purpose: 'message',
        status: 'ready',
        storage_key: randomUUID(),
        file_name: 'bild.webp',
        mime_type: 'image/webp',
        size_bytes: 1,
        ...more,
      },
    })
  ).id;

describe('Empfänger (D-5)', () => {
  it('wählt nach Stufe, Dauer und Kaufverhalten', async () => {
    const c = await make.creator();
    const [gold, silver] = [await c.tier('Gold', 2), await c.tier('Silber', 1)];
    const [ana, ben, cleo, dan] = await Promise.all(
      ['Ana', 'Ben', 'Cleo', 'Dan'].map((name) => make.fan(c, name)),
    );
    await make.subscribe(c, ana!.id, gold, { months: 5 });
    await make.subscribe(c, ben!.id, silver);
    const product = await h.db.products.create({
      data: { creator_id: c.id, kind: 'license_key', name: 'Buch', slug: 'buch' },
    });
    await buy(c, cleo!.id, { kind: 'product', product_id: product.id });
    await buy(c, dan!.id, { kind: 'tip' });
    expect(await c.get('/broadcasts/audience')).toEqual({ count: 4, email_count: 2 });
    expect(await count(c, `tier_id=${gold.id}`)).toBe(1);
    expect(await count(c, 'status=active&min_months=3')).toBe(1);
    expect(await count(c, 'status=follower')).toBe(2);
    expect(await count(c, 'purchase=any')).toBe(1);
    // Trinkgeld ist kein Kauf.
    expect(await count(c, 'purchase=none')).toBe(3);
    expect(await count(c, `product_id=${product.id}`)).toBe(1);
    expect((await c.get('/members?purchase=any')).items).toMatchObject([{ name: 'Cleo' }]);
  });

  it('lässt Gesperrte, Ehemalige und fremde Auswahl weg', async () => {
    const [c, other] = [await make.creator(), await make.creator()];
    const tier = await c.tier('Gold', 1);
    const [ana, ben] = [await make.fan(c, 'Ana'), await make.fan(c, 'Ben')];
    await h.db.conversations.create({
      data: { creator_id: c.id, user_id: ana.id, blocked_at: new Date() },
    });
    await make.subscribe(c, ben.id, tier, { status: 'canceled', months: 3, ended_at: new Date() });
    expect(await count(c)).toBe(1);
    await h.db.follows.updateMany({ where: { user_id: ben.id }, data: { unfollowed_at: new Date() } });
    expect(await count(c)).toBe(0);
    expect(code(await post(other, { filter: { tier_id: tier.id } }))[0]).toBe(422);
  });
});

describe('Versand (D-5)', () => {
  it('legt jedem eine eigene Nachricht ins Postfach, aber nicht zuoberst beim Creator', async () => {
    const c = await make.creator();
    const [ana, ben] = [await h.signIn('ana@example.com'), await make.fan(c, 'Ben', { consent: true })];
    await h.db.follows.create({ data: { creator_id: c.id, user_id: ana.user.id } });
    const made = await post(c, {});
    expect(made.statusCode).toBe(201);
    expect(made.json()).toMatchObject({ status: 'scheduled', stats: { recipients: 0 } });
    const { told, mails } = await send();
    expect(told.sort()).toEqual([ana.user.id, ben.id].sort());
    // Ana hat E-Mails nicht zugestimmt.
    expect(mails).toHaveLength(1);
    expect(await send()).toEqual({ told: [], mails: [] });

    const [talk] = (await ana.request('GET', '/v1/conversations')).json().items;
    expect(talk).toMatchObject({ unread: true, last_message: { body: 'Hallo', broadcast: false } });
    expect((await c.get('/conversations?as=creator')).items).toEqual([]);
    expect(await c.get(`/conversations/${talk.id}`)).toMatchObject({ last_message: null });

    await ana.request('POST', `/v1/conversations/${talk.id}/read`);
    expect(await c.get(`/broadcasts/${made.json().id}`)).toMatchObject({
      status: 'sent',
      stats: { recipients: 2, read: 1, sales: 0, revenue: null },
    });
    // Antwortet ein Fan, erscheint das Gespräch mit der Rundnachricht darin.
    await h.db.inbox_settings.create({ data: { creator_id: c.id, who_can_write: 'everyone' } });
    await h.db.creator_features.create({ data: { creator_id: c.id, feature: 'inbox', enabled: true } });
    const contact = async () => (await ana.request('GET', `/v1/conversations/${talk.id}/messages`)).json();
    expect(
      (
        await ana.request(
          'POST',
          `/v1/conversations/${talk.id}/messages`,
          await wire(h, ana, talk.id, 'Danke'),
        )
      ).statusCode,
    ).toBe(201);
    expect((await contact()).items).toHaveLength(2);
    expect((await c.get('/conversations?as=creator&filter=unanswered')).items).toMatchObject([
      { id: talk.id, last_message: { body: null, seal: expect.any(String) } },
    ]);
    expect((await c.get(`/conversations/${talk.id}/messages`)).items).toMatchObject([
      { body: null, seal: expect.any(String), broadcast: false },
      { body: 'Hallo', broadcast: true },
    ]);
  });

  it('beginnt nach einem Abbruch nicht von vorn', async () => {
    const c = await make.creator();
    for (const name of ['Ana', 'Ben']) await make.fan(c, name);
    const { id } = (await post(c, {})).json();
    await send();
    await h.db.broadcasts.update({ where: { id }, data: { status: 'sending' } });
    const cleo = await make.fan(c, 'Cleo');
    expect((await send()).told).toEqual([cleo.id]);
    expect(await h.db.messages.count({ where: { broadcast_id: id } })).toBe(3);
  });

  it('wartet auf den Zeitpunkt und das Video und lässt sich bis dahin ändern', async () => {
    const c = await make.creator();
    await make.fan(c, 'Ana');
    const video = await upload(c, { kind: 'video', status: 'processing' });
    const send_at = new Date(Date.now() + 3600_000).toISOString();
    const { id } = (await post(c, { send_at })).json();
    expect((await send()).told).toEqual([]);
    const path = `/v1/broadcasts/${id}`;
    const put = (body: object) => c.request('PUT', path, body);
    expect((await put({ body: 'Neu', media_ids: [video] })).statusCode).toBe(200);
    expect((await send()).told).toEqual([]);
    await h.db.media_assets.update({ where: { id: video }, data: { status: 'failed' } });
    expect((await send()).told).toEqual([]);
    expect(await c.get(`/broadcasts/${id}`)).toMatchObject({ status: 'failed' });
    // Ohne das kaputte Video geht sie beim zweiten Mal raus.
    expect(code(await put({ body: 'Neu', media_ids: [video] }))).toEqual([422, 'video_unreadable']);
    expect((await put({ body: 'Neu' })).json()).toMatchObject({ status: 'scheduled', attachments: [] });
    expect((await send()).told).toHaveLength(1);
    expect(code(await put({ body: 'Zu spät' }))).toEqual([409, 'broadcast_sent']);
    expect(code(await c.request('DELETE', path))).toEqual([409, 'broadcast_sent']);
    const draft = (await post(c, { send_at })).json();
    expect((await c.request('DELETE', `/v1/broadcasts/${draft.id}`)).statusCode).toBe(204);
  });

  it('sperrt Anhänge für jeden einzeln und nur mit Auszahlung und ab 18', async () => {
    const c = await make.creator();
    const ana = await make.fan(c, 'Ana');
    await make.fan(c, 'Ben');
    const body = { media_ids: [await upload(c)], unlock_price: { currency: 'CHF', amount_minor: 700 } };
    const birth = (date: string) =>
      h.db.users.update({ where: { id: c.user.id }, data: { birth_date: new Date(date) } });
    await birth('2015-01-01');
    expect(code(await post(c, body))).toEqual([403, 'age_restricted']);
    await birth('1990-01-01');
    expect(code(await post(c, body))).toEqual([409, 'payout_missing']);
    await h.db.payout_accounts.create({
      data: {
        creator_id: c.id,
        stripe_account_id: `acct_${c.id}`,
        account_type: 'express',
        country: 'CH',
        payout_currency: 'CHF',
        payouts_enabled: true,
      },
    });
    const { id } = (await post(c, body)).json();
    await send();
    const messages = await h.db.messages.findMany({
      where: { broadcast_id: id },
      include: { message_unlocks: true, message_attachments: true, conversations: true },
    });
    expect(messages).toHaveLength(2);
    expect(messages.every((m) => m.message_attachments.length === 1)).toBe(true);
    const hers = messages.find((m) => m.conversations.user_id === ana.id)!;
    await buy(c, ana.id, { kind: 'message_unlock', message_unlock_id: hers.message_unlocks!.id });
    expect((await c.get('/broadcasts')).items).toMatchObject([
      { id, stats: { recipients: 2, sales: 1, revenue: { amount_minor: 500, currency: 'CHF' } } },
    ]);
  });

  it('begrenzt die Zahl am Tag und verlangt eine veröffentlichte Seite', async () => {
    const c = await make.creator();
    for (let i = 0; i < 5; i++) expect((await post(c, {})).statusCode).toBe(201);
    expect(code(await post(c, {}))).toEqual([409, 'broadcast_limit']);
    const later = new Date(Date.now() + 48 * 3600_000).toISOString();
    expect((await post(c, { send_at: later })).statusCode).toBe(201);
    expect(code(await post(c, { send_at: '2020-01-01T00:00:00Z' }))[0]).toBe(422);
    expect(code(await post(c, { body: undefined }))[0]).toBe(422);
    await h.db.creators.update({ where: { id: c.id }, data: { status: 'draft' } });
    expect(code(await post(c, { send_at: later }))).toEqual([409, 'page_not_published']);
    await send();
    expect(await h.db.broadcasts.count({ where: { creator_id: c.id, status: 'failed' } })).toBe(5);
  });
});
