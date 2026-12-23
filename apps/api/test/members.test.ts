import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ago, fixtures, type Fixtures } from './fixtures';
import { code, createHarness, type Harness } from './harness';

let h: Harness;
let creator: Fixtures['creator'], fan: Fixtures['fan'], subscribe: Fixtures['subscribe'];
beforeAll(async () => {
  h = await createHarness();
  ({ creator, fan, subscribe } = fixtures(h));
});
afterAll(() => h?.close());

const names = (list: { items: { name: string }[] }) => list.items.map((m) => m.name);

describe('Mitglieder', () => {
  it('zeigt Stand, Dauer und Summe und hält E-Mails ohne Zustimmung zurück', async () => {
    const c = await creator();
    const tier = await c.tier('Backstage', 1);
    const lea = await fan(c, 'Lea', { since: ago(4) });
    const noah = await fan(c, 'Noah', { since: ago(2) });
    const ida = await fan(c, 'Ida', { since: ago(1), consent: true });
    const subscription_id = await subscribe(c, lea.id, tier, { months: 3.5 });
    // Eine beendete Mitgliedschaft tritt hinter die laufende zurück.
    await subscribe(c, lea.id, tier, { status: 'canceled', months: 3.9, ended_at: ago(3.6) });
    await h.db.subscriptions.create({
      data: {
        creator_id: c.id,
        user_id: noah.id,
        tier_id: tier.id,
        price_id: tier.price,
        currency: 'CHF',
        status: 'incomplete',
        stripe_subscription_id: `sub_${randomUUID()}`,
      },
    });
    const payment = await h.db.payments.create({
      data: {
        creator_id: c.id,
        user_id: lea.id,
        subscription_id,
        status: 'partially_refunded',
        method: 'card',
        currency: 'CHF',
        gross_minor: 800,
        processing_fee_minor: 53,
        platform_fee_minor: 40,
        platform_fee_bps: 500,
        creator_net_minor: 707,
        paid_at: new Date(),
      },
    });
    await h.db.refunds.create({
      data: {
        creator_id: c.id,
        payment_id: payment.id,
        amount_minor: 300,
        reason: 'requested',
        status: 'succeeded',
      },
    });

    const { items } = await c.get('/members');
    expect(items).toMatchObject([
      { name: 'Ida', email: ida.email, status: 'follower', tier_id: null, months: 0, total_spent: [] },
      { name: 'Noah', email: null, status: 'follower', months: 0 },
      {
        name: 'Lea',
        email: lea.email,
        status: 'active',
        tier_id: tier.id,
        months: 5,
        total_spent: [{ amount_minor: 500, currency: 'CHF' }],
      },
    ]);
    // Auch die Suche verrät die zurückgehaltene Adresse nicht.
    expect(names(await c.get(`/members?query=${noah.email}`))).toEqual([]);
    expect(names(await c.get(`/members?query=${lea.email}`))).toEqual(['Lea']);

    expect(await c.get(`/members/${lea.id}`)).toMatchObject({
      member: { name: 'Lea' },
      payments: [
        {
          kind: 'subscription',
          label: 'Backstage',
          fan_name: 'Lea',
          gross_minor: 800,
          transfer_status: null,
        },
      ],
      events: [{ type: 'started' }, { type: 'started' }],
      notes: [],
      access: [],
    });

    // Wer nicht mehr folgt und nichts hat, ist kein Fan mehr.
    await h.db.follows.updateMany({ where: { user_id: noah.id }, data: { unfollowed_at: new Date() } });
    expect(names(await c.get('/members'))).toEqual(['Ida', 'Lea']);
    expect((await c.request('GET', `/v1/members/${noah.id}`)).statusCode).toBe(404);
  });

  it('filtert, blättert und speichert die Auswahl als Segment', async () => {
    const c = await creator();
    const [one, two] = [await c.tier('Backstage', 1), await c.tier('Studio', 2)];
    // Zwei zur selben Zeit: Der Cursor darf keinen überspringen.
    const same = ago(8);
    const people = [];
    for (const name of ['Ada', 'Ben', 'Cleo', 'Dino', 'Eva_'])
      people.push(await fan(c, name, { since: same }));
    await subscribe(c, people[0]!.id, one, { months: 7 });
    await subscribe(c, people[1]!.id, one, { months: 1 });
    await subscribe(c, people[2]!.id, two, { status: 'past_due', months: 6.5 });

    expect(names(await c.get('/members?status=active')).sort()).toEqual(['Ada', 'Ben']);
    expect(names(await c.get(`/members?tier_id=${two.id}`))).toEqual(['Cleo']);
    expect(names(await c.get('/members?min_months=6')).sort()).toEqual(['Ada', 'Cleo']);
    expect(names(await c.get('/members?query=%25'))).toEqual([]);
    expect(names(await c.get('/members?query=va_'))).toEqual(['Eva_']);

    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const list: { items: { name: string }[]; next_cursor: string | null } = await c.get(
        `/members?limit=2${cursor ? `&cursor=${cursor}` : ''}`,
      );
      seen.push(...names(list));
      cursor = list.next_cursor;
    } while (cursor);
    expect(seen.sort()).toEqual(['Ada', 'Ben', 'Cleo', 'Dino', 'Eva_']);
    expect((await c.request('GET', '/v1/members?cursor=quatsch')).statusCode).toBe(400);

    const filter = { status: 'active', min_months: 6 };
    const made = await c.request('POST', '/v1/segments', { name: 'Treue Fans', filter });
    expect(made.json()).toMatchObject({ name: 'Treue Fans', filter, member_count: 1 });
    const { id } = made.json();
    expect(names(await c.get(`/members?segment_id=${id}`))).toEqual(['Ada']);
    expect(code(await c.request('POST', '/v1/segments', { name: 'treue fans', filter }))).toEqual([
      409,
      'segment_name_taken',
    ]);
    expect((await c.request('POST', '/v1/segments', { name: 'Leer', filter: {} })).statusCode).toBe(422);
    const other = await creator();
    expect((await other.request('GET', `/v1/members?segment_id=${id}`)).statusCode).toBe(404);
    const body = { name: 'Alle Aktiven', filter: { status: 'active' } };
    expect((await other.request('PUT', `/v1/segments/${id}`, body)).statusCode).toBe(404);
    expect((await c.request('PUT', `/v1/segments/${id}`, body)).json().member_count).toBe(2);
    expect((await c.request('DELETE', `/v1/segments/${id}`)).statusCode).toBe(204);
    expect((await c.get('/segments')).items).toEqual([]);
  });

  it('schreibt Notizen und gibt Zugang von Hand', async () => {
    const c = await creator();
    const [tier, draft] = [await c.tier('Backstage', 1), await c.tier('Entwurf', 2, 'draft')];
    const lea = await fan(c, 'Lea');
    const path = `/v1/members/${lea.id}`;

    const made = await c.request('POST', `${path}/notes`, { body: 'Hat beim Video geholfen' });
    expect(made.json()).toMatchObject({ body: 'Hat beim Video geholfen', author_name: 'Mira Vale' });
    const note = `${path}/notes/${made.json().id}`;
    expect((await c.request('PATCH', note, { body: 'Kommt ans Konzert' })).statusCode).toBe(200);
    expect(await c.get(`/members/${lea.id}`)).toMatchObject({
      member: { note_count: 1 },
      notes: [{ body: 'Kommt ans Konzert' }],
    });

    const give = (body: object) => c.request('POST', `${path}/access`, { resource_type: 'tier', ...body });
    expect((await give({ resource_id: draft.id })).statusCode).toBe(422);
    expect((await give({ resource_id: tier.id, ends_at: ago(1).toISOString() })).statusCode).toBe(422);
    const given = await give({ resource_id: tier.id });
    expect(given.json()).toMatchObject({ source_type: 'manual', ends_at: null });
    expect(code(await give({ resource_id: tier.id }))).toEqual([409, 'access_exists']);
    // Geschenkter Zugang macht niemanden zum zahlenden Mitglied.
    expect(await c.get(`/members/${lea.id}`)).toMatchObject({
      member: { status: 'follower', tier_id: tier.id, months: 0 },
      access: [{ title: 'Backstage', source_type: 'manual' }],
    });

    const bought = await h.db.entitlements.create({
      data: {
        user_id: lea.id,
        creator_id: c.id,
        resource_type: 'tier',
        resource_id: tier.id,
        source_type: 'subscription',
        source_id: randomUUID(),
      },
    });
    expect((await c.request('DELETE', `${path}/access/${bought.id}`)).statusCode).toBe(404);

    const other = await creator();
    for (const [method, url] of [
      ['GET', path],
      ['DELETE', note],
      ['DELETE', `${path}/access/${given.json().id}`],
    ] as const)
      expect((await other.request(method, url)).statusCode).toBe(404);
    expect((await other.request('POST', `${path}/notes`, { body: 'Fremd' })).statusCode).toBe(404);

    expect((await c.request('DELETE', `${path}/access/${given.json().id}`)).statusCode).toBe(204);
    expect((await c.request('DELETE', note)).statusCode).toBe(204);
    expect(await c.get(`/members/${lea.id}`)).toMatchObject({
      member: { tier_id: null },
      notes: [],
      access: [{ source_type: 'subscription' }],
    });
  });

  it('verlangt den zweiten Faktor', async () => {
    const c = await creator();
    await h.db.sessions.updateMany({ where: { user_id: c.user.id }, data: { mfa_verified_at: null } });
    expect(code(await c.request('GET', '/v1/members'))).toEqual([403, 'mfa_required']);
  });
});
