import { clear, wire, legacyMedia } from './direct';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { code, createHarness, ORIGIN, type Harness } from './harness';

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
});
afterAll(() => h?.close());

let count = 0;
type Client = Awaited<ReturnType<Harness['signIn']>>;
const fan = async (name = 'Noa') => {
  const client = await h.signIn(`fan${++count}@example.com`);
  await h.db.users.update({ where: { id: client.user.id }, data: { display_name: name } });
  return client;
};
/** Veröffentlichte Seite mit eingeschaltetem Postfach. */
async function creator({ who = 'everyone', birth = '1996-03-14' } = {}) {
  const handle = `postfach${++count}`;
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
      inbox_settings: { create: { who_can_write: who } },
    },
  });
  return { ...client, id, handle };
}
type Creator = Awaited<ReturnType<typeof creator>>;

const start = async (from: Client, to: Creator, body = 'Hallo Mira') =>
  from.request('POST', '/v1/conversations', {
    creator_id: to.id,
    ...(await wire(h, from, { creator_id: to.id, user_id: from.user.id }, body.replaceAll('\0', '').trim())),
  });
const send = async (from: Client, id: string, body: string) =>
  from.request('POST', `/v1/conversations/${id}/messages`, await wire(h, from, id, body));
const list = async (from: Client, query = '') =>
  (await from.request('GET', `/v1/conversations?${query}`)).json().items;
const contact = async (from: Client, to: Creator) =>
  (await from.request('GET', `/v1/creators/${to.handle}/contact`)).json();
const who = (c: Creator, who_can_write: string) =>
  h.db.inbox_settings.update({ where: { creator_id: c.id }, data: { who_can_write } });

describe('Schreiben (D-1)', () => {
  it('führt ein Gespräch zwischen Fan und Creator', async () => {
    const [c, f, other] = [await creator(), await fan(), await fan()];
    const made = await start(f, c, '  Hallo Mira\0 ');
    expect(made.statusCode).toBe(201);
    const { id } = made.json();
    expect(made.json()).toMatchObject({
      creator: { id: c.id, name: 'Mira Vale' },
      fan_name: 'Noa',
      last_message: { body: null, seal: expect.any(String), from_creator: false },
      unread: false,
    });
    expect(await list(c, 'as=creator')).toMatchObject([{ id, unread: true, fan_name: 'Noa' }]);
    // Ein Paket mit Profilbildern gilt auch im Postfach, aber nur auf der Seite des Creators.
    await h.db.creators.update({ where: { id: c.id }, data: { avatar_pack: 'heroes' } });
    const [{ fan_avatar }] = await list(c, 'as=creator');
    expect(fan_avatar.url).toContain('/avatare/heroes/');
    expect((await c.request('GET', `/v1/conversations/${id}/fan`)).json().avatar).toEqual(fan_avatar);
    expect(await list(f, 'as=fan')).toMatchObject([{ id, fan_avatar: null }]);

    expect((await c.request('POST', `/v1/conversations/${id}/read`)).statusCode).toBe(204);
    expect(await list(c, 'as=creator&filter=unread')).toEqual([]);
    expect((await send(c, id, 'Hallo Noa')).statusCode).toBe(201);
    expect(await list(f)).toMatchObject([
      { id, unread: true, last_message: { body: null, seal: expect.any(String) } },
    ]);

    // Eine zweite erste Nachricht landet im selben Gespräch.
    expect((await start(f, c, 'Noch etwas')).json().id).toBe(id);
    const messages = (await f.request('GET', `/v1/conversations/${id}/messages`)).json().items;
    expect(await Promise.all(messages.map((m: Parameters<typeof clear>[3]) => clear(h, f, id, m)))).toEqual([
      'Noch etwas',
      'Hallo Noa',
      'Hallo Mira',
    ]);
    expect(await contact(f, c)).toMatchObject({ can_write_free: true, conversation_id: id });

    // Für alle anderen gibt es das Gespräch nicht.
    for (const path of ['', '/messages']) {
      expect(code(await other.request('GET', `/v1/conversations/${id}${path}`))).toEqual([404, 'not_found']);
    }
    expect(code(await send(other, id, 'Hallo'))).toEqual([404, 'not_found']);
    expect(code(await other.request('PUT', `/v1/conversations/${id}/block`))[0]).toBe(403);
    expect(code(await f.request('PUT', `/v1/conversations/${id}/block`))[0]).toBe(403);
    expect(code(await other.request('GET', '/v1/conversations?as=creator'))).toEqual([
      403,
      'creator_required',
    ]);
  });

  it('blättert durch Nachrichten, auch wenn mehrere zur selben Zeit kamen', async () => {
    const [c, f] = [await creator(), await fan()];
    const { id } = (await start(f, c, '0')).json();
    for (let i = 1; i < 5; i++) await send(f, id, String(i));
    await h.db.messages.updateMany({ where: { conversation_id: id }, data: { created_at: new Date() } });
    const seen: string[] = [];
    let cursor: string | null = '';
    while (cursor !== null) {
      const page = await f.request(
        'GET',
        `/v1/conversations/${id}/messages?limit=2${cursor && `&cursor=${cursor}`}`,
      );
      seen.push(
        ...(await Promise.all(page.json().items.map((m: Parameters<typeof clear>[3]) => clear(h, f, id, m)))),
      );
      cursor = page.json().next_cursor;
    }
    expect(seen.sort()).toEqual(['0', '1', '2', '3', '4']);
    expect(code(await f.request('GET', `/v1/conversations/${id}/messages?cursor=x`))[0]).toBe(400);
  });

  it('lässt nur schreiben, wen der Creator zulässt', async () => {
    const [c, f] = [await creator({ who: 'members' }), await fan()];
    const page = async () => (await f.request('GET', `/v1/creators/${c.handle}`)).json().messages_enabled;
    // Ohne kaufbare Stufe führt kein Weg zur Mitgliedschaft.
    expect(await contact(f, c)).toMatchObject({ can_write_free: false, needs: null });
    expect(await page()).toBe(false);
    const tier = await h.db.tiers.create({
      data: { creator_id: c.id, name: 'Backstage', rank: 1, status: 'published' },
    });
    await h.db.creator_features.create({ data: { creator_id: c.id, feature: 'memberships', enabled: true } });
    expect(await contact(f, c)).toMatchObject({ needs: null });
    await h.db.payout_accounts.create({
      data: {
        creator_id: c.id,
        stripe_account_id: `acct_${c.handle}`,
        account_type: 'express',
        country: 'CH',
        payout_currency: 'CHF',
        payouts_enabled: true,
      },
    });
    expect(await page()).toBe(true);
    expect(await contact(f, c)).toMatchObject({ can_write_free: false, needs: 'membership' });
    expect(await contact({ ...f, ...h.browser() }, c)).toMatchObject({ needs: 'membership' });
    expect(code(await start(f, c))).toEqual([403, 'writing_not_allowed']);

    const right = await h.db.entitlements.create({
      data: {
        user_id: f.user.id,
        creator_id: c.id,
        resource_type: 'tier',
        resource_id: tier.id,
        source_type: 'manual',
      },
    });
    const { id } = (await start(f, c)).json();
    expect(id).toBeTruthy();

    // Mit dem Ende der Mitgliedschaft endet auch das Schreiben; der Creator kann weiter antworten.
    await h.db.entitlements.update({
      where: { id: right.id },
      data: { revoked_at: new Date(), revoke_reason: 'ended' },
    });
    expect(code(await send(f, id, 'Bist du da?'))).toEqual([403, 'writing_not_allowed']);
    expect((await send(c, id, 'Danke, dass du dabei warst')).statusCode).toBe(201);

    await who(c, 'followers');
    expect(await contact(f, c)).toMatchObject({ needs: 'follow' });
    await f.request('POST', `/v1/creators/${c.handle}/follow`, { email_opt_in: false });
    expect(await contact(f, c)).toMatchObject({ can_write_free: true, needs: null });

    expect(await page()).toBe(true);
    await who(c, 'nobody');
    expect(await contact(f, c)).toMatchObject({ can_write_free: false, needs: null });
    expect(await page()).toBe(false);

    await who(c, 'everyone');
    expect(await contact(c, c)).toMatchObject({ can_write_free: false });
    expect(code(await start(c, c))).toEqual([403, 'writing_not_allowed']);
    await h.db.creator_features.updateMany({ where: { creator_id: c.id }, data: { enabled: false } });
    expect(code(await send(f, id, 'Hallo'))).toEqual([403, 'writing_not_allowed']);
  });

  it('lässt ohne eigene Regel alle schreiben, die folgen', async () => {
    const [c, f] = [await creator(), await fan()];
    await h.db.inbox_settings.delete({ where: { creator_id: c.id } });
    expect(await contact(f, c)).toMatchObject({ can_write_free: false, needs: 'follow' });
    await f.request('POST', `/v1/creators/${c.handle}/follow`, { email_opt_in: false });
    expect((await start(f, c)).statusCode).toBe(201);
    await h.db.inbox_settings.create({ data: { creator_id: c.id } });
    expect((await c.request('GET', '/v1/inbox/settings')).json()).toMatchObject({
      who_can_write: 'followers',
    });
  });

  it('hält Reaktionen und den Lesestand beider Seiten fest', async () => {
    const [c, f, other] = [await creator(), await fan(), await fan()];
    const { id, seen_at } = (await start(f, c)).json();
    expect(seen_at).toBeNull();
    const path = `/v1/conversations/${id}`;
    const [message] = (await f.request('GET', `${path}/messages`)).json().items;
    const react = async (from: Client, emoji: string | null, to = message.id) =>
      from.request(
        'PUT',
        path + '/messages/' + to + '/reaction',
        emoji ? await wire(h, from, id, emoji, 'reaction', to) : { seal: null },
      );
    const reactions = async () =>
      Promise.all(
        (await f.request('GET', path + '/messages'))
          .json()
          .items[0].reactions.map(async (r: Parameters<typeof clear>[3]) => ({
            emoji: await clear(h, f, id, r, message.id),
            from_creator: r.from_creator,
          })),
      );
    expect((await react(c, '👍')).statusCode).toBe(204);
    await react(c, '❤️');
    await react(f, '😂');
    expect(await reactions()).toEqual([
      { emoji: '❤️', from_creator: true },
      { emoji: '😂', from_creator: false },
    ]);
    await react(c, null);
    expect(await reactions()).toEqual([{ emoji: '😂', from_creator: false }]);
    await expect(react(f, '🍕')).rejects.toThrow();
    expect(code(await react(other, '👍'))[0]).toBe(404);
    expect(code(await react(f, '👍', randomUUID()))[0]).toBe(404);

    // Eine Reaktion ist keine Antwort und gilt nicht als gelesen.
    expect((await f.request('GET', path)).json().seen_at).toBeNull();
    await c.request('POST', `${path}/read`);
    const seen = (await f.request('GET', path)).json().seen_at;
    expect(Date.parse(seen)).toBeGreaterThanOrEqual(Date.parse(message.created_at));

    await c.request('PUT', `${path}/block`);
    expect(code(await react(f, '👍'))).toEqual([403, 'writing_not_allowed']);
    expect(code(await react(c, '👍'))).toEqual([409, 'conversation_blocked']);
  });

  it('nimmt Dateien von Fans an, sobald der Creator geantwortet hat', async () => {
    const [c, f, other] = [await creator(), await fan(), await fan()];
    const { id } = (await start(f, c)).json();
    const file = {
      kind: 'file',
      purpose: 'message',
      file_name: 'noten.pdf',
      mime_type: 'application/pdf',
      size_bytes: 3,
      conversation_id: id,
    };
    const upload = (from: Client, change = {}) => from.request('POST', '/v1/media', { ...file, ...change });
    expect((await contact(f, c)).can_attach).toBe(false);
    expect(code(await upload(f))).toEqual([403, 'attachments_not_allowed']);
    await send(c, id, 'Schick mir die Noten');
    expect((await contact(f, c)).can_attach).toBe(true);
    expect(code(await upload(other))[0]).toBe(404);
    expect(code(await upload(f, { conversation_id: undefined }))).toEqual([403, 'creator_required']);
    expect(code(await upload(f, { purpose: 'content' }))[0]).toBe(422);
    expect(code(await upload(f, { size_bytes: 51 * 1024 * 1024 }))[0]).toBe(422);

    const media_id = (await upload(f)).json().media_id;
    const { storage_key } = await h.db.media_assets.findUniqueOrThrow({ where: { id: media_id } });
    h.files.set(storage_key!, Buffer.from('abc'));
    expect((await other.request('POST', `/v1/media/${media_id}/complete`)).statusCode).toBe(404);
    expect((await f.request('POST', `/v1/media/${media_id}/complete`)).json().status).toBe('processing');
    // Die Datei ist erst nach der Prüfung zu haben.
    expect(code(await f.request('POST', `/v1/media/${media_id}/link`))[0]).toBe(404);
    await h.db.media_assets.update({ where: { id: media_id }, data: { status: 'ready' } });
    const post = (from: Client, body: object) =>
      from.request('POST', `/v1/conversations/${id}/messages`, body);
    const link = async (from: Client) =>
      (await from.request('POST', `/v1/media/${media_id}/link`)).statusCode;
    // Vor dem Senden sieht nur der Fan seine Datei.
    expect([await link(f), await link(c), await link(other)]).toEqual([200, 404, 404]);
    expect(code(await post(c, { media_ids: [media_id] }))[0]).toBe(422);
    const price = { currency: 'CHF', amount_minor: 500 };
    expect(code(await post(f, { media_ids: [media_id], unlock_price: price }))[0]).toBe(422);
    expect(code(await post(f, { media_ids: [media_id] }))[0]).toBe(422);
    await legacyMedia(h, id, f, [media_id]);
    expect(
      (await f.request('GET', '/v1/conversations/' + id + '/messages')).json().items[0].attachments,
    ).toMatchObject([{ kind: 'file', locked: false, media: { file_name: 'noten.pdf' } }]);
    expect([await link(f), await link(c), await link(other)]).toEqual([200, 200, 404]);
  });

  it('zeigt dem Creator Angaben zum Fan, auch wenn er nicht folgt', async () => {
    const [c, f] = [await creator(), await fan('Noah')];
    const { id } = (await start(f, c)).json();
    const info = (from: Client) => from.request('GET', `/v1/conversations/${id}/fan`);
    expect((await info(c)).json()).toEqual({
      user_id: f.user.id,
      name: 'Noah',
      avatar: null,
      email: null,
      status: null,
      tier_name: null,
      member_since: null,
      months: 0,
      total_spent: [],
      purchases: 0,
      note_count: 0,
    });
    // Die Adresse erscheint nur mit Zustimmung und zweitem Faktor.
    await f.request('POST', `/v1/creators/${c.handle}/follow`, { email_opt_in: true });
    expect((await info(c)).json()).toMatchObject({ status: 'follower', email: null });
    await h.db.sessions.updateMany({
      where: { user_id: c.user.id },
      data: { mfa_verified_at: new Date() },
    });
    expect((await info(c)).json().email).toMatch(/^fan\d+@example\.com$/);
    expect((await info(f)).statusCode).toBe(404);
  });

  it('führt Gespräche weiter, wenn die Seite offline geht, und nimmt keine neuen an', async () => {
    const [c, f, late] = [await creator(), await fan(), await fan()];
    const { id } = (await start(f, c)).json();
    await h.db.creators.update({ where: { id: c.id }, data: { status: 'draft' } });
    expect((await send(f, id, 'Noch da?')).statusCode).toBe(201);
    expect(code(await start(late, c))).toEqual([403, 'writing_not_allowed']);
    expect((await late.request('GET', `/v1/creators/${c.handle}/contact`)).statusCode).toBe(404);
  });

  it('sperrt einen Fan, ohne es ihm zu sagen', async () => {
    const [c, f] = [await creator(), await fan()];
    const { id } = (await start(f, c)).json();
    expect((await c.request('PUT', `/v1/conversations/${id}/block`)).statusCode).toBe(204);
    expect(code(await send(f, id, 'Hallo?'))).toEqual([403, 'writing_not_allowed']);
    expect(code(await start(f, c))).toEqual([403, 'writing_not_allowed']);
    expect(await list(f)).toMatchObject([{ blocked: false }]);
    expect(await list(c, 'as=creator')).toMatchObject([{ blocked: true }]);
    expect(await list(c, 'as=creator&filter=unanswered')).toEqual([]);
    expect(code(await send(c, id, 'Tschüss'))).toEqual([409, 'conversation_blocked']);
    await c.request('DELETE', `/v1/conversations/${id}/block`);
    expect((await send(f, id, 'Danke')).statusCode).toBe(201);
  });

  it('prüft den Text und bremst neue Gespräche', async () => {
    const [c, f] = [await creator(), await fan()];
    for (const body of ['   ', 'x'.repeat(2001)]) {
      await expect(start(f, c, body)).rejects.toThrow();
      expect(code(await f.request('POST', '/v1/conversations', { creator_id: c.id, body }))).toEqual([
        422,
        'invalid_input',
      ]);
    }
    const { id } = (await start(f, c)).json();
    const wrong = await f.request('POST', `/v1/conversations/${id}/messages`, {
      ...(await wire(h, f, id, 'Ja')),
      reply_to_id: randomUUID(),
    });
    expect(code(wrong)).toEqual([422, 'invalid_input']);
    for (let i = 0; i < 19; i++) await start(f, c);
    expect((await start(f, c)).statusCode).toBe(429);
  });
});

describe('Filter, Vorlagen und Regeln (D-4)', () => {
  it('filtert nach unbeantwortet, bezahlt und ablaufender Frist', async () => {
    const c = await creator();
    const ids: string[] = [];
    for (const name of ['Ada', 'Ben', 'Cleo']) ids.push((await start(await fan(name), c)).json().id);
    await send(c, ids[0]!, 'Danke');
    const names = async (filter: string) =>
      (await list(c, `as=creator&filter=${filter}`)).map((x: { fan_name: string }) => x.fan_name);
    expect(await names('all')).toEqual(['Ada', 'Cleo', 'Ben']);
    expect(await names('unanswered')).toEqual(['Cleo', 'Ben']);
    expect(await names('paid')).toEqual([]);

    for (const [i, days] of [
      [1, 1],
      [2, 5],
    ] as const) {
      const message = await h.db.messages.findFirstOrThrow({ where: { conversation_id: ids[i] } });
      const order = await h.db.orders.create({
        data: {
          creator_id: c.id,
          user_id: message.sender_user_id,
          status: 'paid',
          currency: 'CHF',
          total_minor: 1500,
        },
      });
      await h.db.paid_messages.create({
        data: {
          creator_id: c.id,
          message_id: message.id,
          order_id: order.id,
          reply_due_at: new Date(Date.now() + days * 24 * 3600 * 1000),
        },
      });
    }
    expect(await names('paid')).toEqual(['Cleo', 'Ben']);
    expect(await names('due_soon')).toEqual(['Ben']);
    const [ben] = await list(c, 'as=creator&filter=due_soon');
    expect(ben).toMatchObject({
      has_open_paid_message: true,
      last_message: { paid: { amount: { amount_minor: 1500, currency: 'CHF' }, status: 'awaiting_reply' } },
    });
    const first = await c.request('GET', '/v1/conversations?as=creator&limit=2');
    const rest = await c.request(
      'GET',
      `/v1/conversations?as=creator&limit=2&cursor=${first.json().next_cursor}`,
    );
    expect(rest.json()).toMatchObject({ items: [{ fan_name: 'Ben' }], next_cursor: null });
  });

  it('verwaltet Vorlagen nur für die eigene Seite', async () => {
    const [c, other] = [await creator(), await creator()];
    const template = { kind: 'quick_reply', title: 'Danke', body: 'Danke dir für die Nachricht!' };
    const made = await c.request('POST', '/v1/inbox/templates', template);
    expect(made.statusCode).toBe(201);
    const { id } = made.json();
    const next = await c.request('POST', '/v1/inbox/templates', { ...template, kind: 'template' });
    expect(next.json().position).toBe(1);
    const changed = await c.request('PUT', `/v1/inbox/templates/${id}`, { ...template, title: 'Merci' });
    expect(changed.json()).toMatchObject({ title: 'Merci', position: 0 });
    expect((await other.request('PUT', `/v1/inbox/templates/${id}`, template)).statusCode).toBe(404);
    expect((await other.request('DELETE', `/v1/inbox/templates/${id}`)).statusCode).toBe(404);
    expect((await other.request('GET', '/v1/inbox/templates')).json().items).toEqual([]);
    expect((await c.request('DELETE', `/v1/inbox/templates/${id}`)).statusCode).toBe(204);
    expect((await c.request('GET', '/v1/inbox/templates')).json().items).toHaveLength(1);
  });

  it('prüft die Regeln für bezahlte Nachrichten', async () => {
    const c = await creator();
    const rules = { who_can_write: 'members', paid_messages_enabled: true, reply_deadline_days: 5 };
    const prices = [{ currency: 'CHF', amount_minor: 1500 }];
    const put = (client: Client, body: object) => client.request('PUT', '/v1/inbox/settings', body);
    expect((await put(c, { ...rules, prices })).json()).toEqual({ ...rules, prices });
    expect(code(await put(c, { ...rules, prices: [] }))).toEqual([422, 'invalid_input']);
    const off = { ...rules, who_can_write: 'paid_only', paid_messages_enabled: false, prices };
    expect(code(await put(c, off))).toEqual([422, 'invalid_input']);
    const young = await creator({ birth: `${new Date().getUTCFullYear() - 17}-01-01` });
    expect(code(await put(young, { ...rules, prices }))).toEqual([403, 'age_restricted']);
  });
});

describe('WebSocket', () => {
  const connect = (client: Pick<Client, 'cookies'>, origin = ORIGIN) => {
    const request: object = {
      // Ohne echte Verbindung fehlt die Adresse, die sonst der Socket nennt.
      socket: { remoteAddress: '127.0.0.1' },
      headers: { origin, cookie: `session=${client.cookies.session ?? ''}` },
    };
    return h.app.injectWS('/v1/realtime', request);
  };

  it('meldet neue Nachrichten beiden Seiten, sonst niemandem', async () => {
    const [c, f, other] = [await creator(), await fan(), await fan()];
    const got: string[] = [];
    const sockets = await Promise.all(
      Object.entries({ creator: c, fan: f, other }).map(async ([name, client]) => {
        const socket = await connect(client);
        socket.on('message', (data) => got.push(`${name} ${data}`));
        return socket;
      }),
    );
    await expect
      .poll(async () => (await h.redis.pubsub('CHANNELS', 'realtime:user:*')).length)
      .toBeGreaterThanOrEqual(3);
    const { id } = (await start(f, c)).json();
    const event = JSON.stringify({ type: 'message', conversation_id: id });
    await expect.poll(() => [...got].sort()).toEqual([`creator ${event}`, `fan ${event}`]);
    sockets.forEach((socket) => socket.terminate());
    await expect.poll(async () => h.redis.pubsub('CHANNELS', `realtime:user:${f.user.id}`)).toEqual([]);
  });

  it('weist Unbekannte und fremde Seiten ab', async () => {
    const f = await fan();
    await expect(connect({ cookies: {} })).rejects.toThrow('401');
    await expect(connect(f, 'https://fremd.example')).rejects.toThrow('403');
  });
});
