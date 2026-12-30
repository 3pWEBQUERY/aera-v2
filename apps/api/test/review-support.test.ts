import { randomUUID } from 'node:crypto';
import { bookPayment, completeOrder, createOrder, recordPayment } from '@aera/db/purchases';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { code, createHarness, type Harness } from './harness';
import { signInStaff } from './staff';

let h: Harness;
let admin: Client;
let moderator: Client;
beforeAll(async () => {
  h = await createHarness();
  [admin, moderator] = [await signInStaff(h, 'admin'), await signInStaff(h, 'moderator')];
});
afterAll(() => h?.close());
beforeEach(() => {
  h.jobs.length = 0;
});

type Client = Awaited<ReturnType<Harness['signIn']>>;

async function seller(status = 'published') {
  const handle = `s${randomUUID().slice(0, 8)}`;
  const client = await h.signIn(`${handle}@example.com`);
  const creator = await h.db.creators.create({
    data: {
      owner_user_id: client.user.id,
      handle,
      name: `Mira ${handle}`,
      status,
      published_at: status === 'draft' ? null : new Date(),
      onboarding_completed_at: new Date(),
    },
  });
  return { client, creator, handle };
}

/** Bezahltes Trinkgeld, dessen Anteil auf die Überweisung wartet. */
async function sell(creatorId: string, fanId: string) {
  const paidAt = new Date();
  const order = await createOrder(h.db, {
    creatorId,
    userId: fanId,
    currency: 'CHF',
    line: { kind: 'tip', amount: 1000 },
    checkoutTokenHash: new Uint8Array(Buffer.from(randomUUID())),
    withdrawalWaiverAt: null,
  });
  await completeOrder(h.db, order.id, paidAt);
  const payment = await recordPayment(h.db, {
    creatorId,
    userId: fanId,
    for: { orderId: order.id },
    method: 'card',
    currency: 'CHF',
    gross: 1000,
    tax: 0,
    chargeId: `ch_${randomUUID()}`,
    paidAt,
  });
  await bookPayment(h.db, payment.id, { processingFee: 59, settlementCurrency: 'CHF', settlementRate: 1 });
}

describe('Sichtung vor der ersten Auszahlung', () => {
  const review = (client: Client, id: string, body: object) =>
    client.request('POST', `/v1/admin/creators/${id}/review`, body);
  const list = async (query: string): Promise<{ id: string; waiting: object[] }[]> =>
    (await moderator.request('GET', `/v1/admin/creators?limit=100&${query}`)).json().items;
  const detail = async (id: string) => (await moderator.request('GET', `/v1/admin/creators/${id}`)).json();

  it('reiht auf, was online ist oder Geld erwartet, das älteste zuerst', async () => {
    const [first, draft, second] = [await seller(), await seller('draft'), await seller()];
    const { user } = await h.signIn('fan-sichtung@example.com');
    const queue = async () => (await list('review_status=pending')).map((row) => row.id);
    expect(await queue()).toEqual([first.creator.id, second.creator.id]);
    await sell(draft.creator.id, user.id);
    const items = await list('review_status=pending');
    expect(items.map((row) => row.id)).toEqual([first.creator.id, draft.creator.id, second.creator.id]);
    expect(items[1]!.waiting).toEqual([{ amount_minor: 941, currency: 'CHF' }]);
    const page = (await moderator.request('GET', '/v1/admin/creators?review_status=pending&limit=1')).json();
    const next = await list(`review_status=pending&cursor=${page.next_cursor}`);
    expect(next.map((row) => row.id)).toEqual([draft.creator.id, second.creator.id]);
    expect(await list(`query=${second.handle.toUpperCase()}`)).toMatchObject([{ id: second.creator.id }]);
  });

  it('zeigt die Bilder der Seite mit ihrem Ausschnitt und lässt gesperrte und gelöschte Bilder weg', async () => {
    const { creator, client, handle } = await seller();
    const base = {
      creator_id: creator.id,
      uploaded_by: client.user.id,
      kind: 'image',
      purpose: 'public_image',
      status: 'ready',
      mime_type: 'image/jpeg',
      size_bytes: 1,
    };
    const avatar = await h.db.media_assets.create({
      data: {
        ...base,
        file_name: 'avatar.jpg',
        avatar_crop: { x: 20, y: 30, zoom: 210, version: 'abc', size: 160 },
      },
    });
    const cover = await h.db.media_assets.create({ data: { ...base, file_name: 'cover.jpg' } });
    await h.db.creators.update({
      where: { id: creator.id },
      data: {
        avatar_media_id: avatar.id,
        cover_media_id: cover.id,
        cover_x: 25,
        cover_y: 55,
        cover_zoom: 175,
      },
    });
    const images = {
      avatar: { media_id: avatar.id, url: expect.stringContaining('/avatar?v=abc'), width: 160 },
      cover: { media_id: cover.id, crop: { x: 25, y: 55, zoom: 175 } },
    };
    expect(await list('query=' + handle)).toMatchObject([images]);
    expect((await detail(creator.id)).creator).toMatchObject(images);
    await h.db.media_assets.update({ where: { id: avatar.id }, data: { status: 'blocked' } });
    await h.db.media_assets.update({ where: { id: cover.id }, data: { deleted_at: new Date() } });
    expect(await list('query=' + handle)).toMatchObject([{ avatar: null, cover: null }]);
  });

  it('gibt frei, hält es fest und benachrichtigt', async () => {
    const { creator, handle } = await seller();
    await h.db.posts.create({
      data: {
        creator_id: creator.id,
        type: 'text',
        title: 'Hallo',
        slug: 'hallo',
        status: 'published',
        published_at: new Date(),
      },
    });
    expect(await detail(creator.id)).toMatchObject({
      own: false,
      creator: { identity_status: 'not_started', review_status: 'pending', is_minor: false },
      counts: { posts: 1, open_reports: 0 },
      posts: [{ title: 'Hallo', url: expect.stringContaining(`${handle}`) }],
      reviewed_at: null,
    });
    const done = await review(moderator, creator.id, { decision: 'approved' });
    expect(done.json()).toMatchObject({ review_status: 'approved' });
    expect(h.jobs).toEqual([['review', creator.id]]);
    expect(code(await review(moderator, creator.id, { decision: 'approved' }))).toEqual([
      409,
      'review_unchanged',
    ]);
    expect((await detail(creator.id)).reviewed_by_name).toBe(moderator.user.email);
    expect(await h.db.audit_log.findMany({ where: { target_id: creator.id } })).toMatchObject([
      { action: 'creator.approve', creator_id: creator.id, details: { previous: 'pending' } },
    ]);
  });

  it('lehnt nur mit Begründung ab; der Creator sieht sie und bittet um eine neue Sichtung', async () => {
    const { creator, client } = await seller();
    const again = () => client.request('POST', '/v1/creators/me/review-request');
    expect(code(await again())).toEqual([409, 'not_rejected']);
    expect((await review(moderator, creator.id, { decision: 'rejected' })).statusCode).toBe(422);
    const reason = 'Das Titelbild gehört jemand anderem';
    expect((await review(moderator, creator.id, { decision: 'rejected', reason })).statusCode).toBe(200);
    expect((await client.request('GET', '/v1/payout-account')).json()).toMatchObject({
      review_status: 'rejected',
      review_reason: reason,
    });
    expect((await again()).statusCode).toBe(204);
    expect((await list('review_status=pending')).map((row) => row.id)).toContain(creator.id);
  });

  it('erlaubt Admins die eigene Freigabe und protokolliert sie', async () => {
    const { creator } = await seller('draft');
    const id = creator.id;
    await h.db.creators.update({ where: { id }, data: { owner_user_id: admin.user.id } });
    const approve = () => review(admin, id, { decision: 'approved' });
    expect(code(await approve())).toEqual([409, 'not_published']);
    await h.db.creators.update({ where: { id }, data: { status: 'published', published_at: new Date() } });
    expect((await approve()).json()).toMatchObject({
      review_status: 'approved',
      identity_status: 'not_started',
    });
    expect(code(await approve())).toEqual([409, 'review_unchanged']);
    expect(code(await review(admin, id, { decision: 'rejected', reason: 'Test' }))).toEqual([
      409,
      'own_review',
    ]);
    expect(await h.db.creators.findUniqueOrThrow({ where: { id } })).toMatchObject({
      review_status: 'approved',
      reviewed_by: admin.user.id,
      reviewed_at: expect.any(Date),
    });
    expect(await h.db.audit_log.findMany({ where: { target_id: id } })).toMatchObject([
      {
        action: 'creator.approve',
        actor_user_id: admin.user.id,
        actor_kind: 'admin',
        details: { previous: 'pending', self_approval: true },
      },
    ]);
    expect(h.jobs).toEqual([['review', id]]);
  });

  it('verlangt auch für die eigene Freigabe Adminrolle und zweiten Faktor', async () => {
    const { creator, client } = await seller();
    const id = creator.id;
    expect(code(await review(client, id, { decision: 'approved' }))).toEqual([403, 'role_required']);
    const unsafe = await signInStaff(h, 'admin', { factor: false });
    await h.db.creators.update({ where: { id }, data: { owner_user_id: unsafe.user.id } });
    expect(code(await review(unsafe, id, { decision: 'approved' }))).toEqual([403, 'mfa_required']);
    expect(h.jobs).toEqual([]);
  });

  it('lässt Moderatoren weder über Entwürfe noch über die eigene Seite entscheiden', async () => {
    const { creator } = await seller('draft');
    expect(code(await review(moderator, creator.id, { decision: 'approved' }))).toEqual([
      409,
      'not_published',
    ]);
    const own = await seller();
    await h.db.creators.update({
      where: { id: own.creator.id },
      data: { owner_user_id: moderator.user.id },
    });
    expect((await detail(own.creator.id)).own).toBe(true);
    expect(code(await review(moderator, own.creator.id, { decision: 'approved' }))).toEqual([
      409,
      'own_review',
    ]);
    expect((await review(moderator, randomUUID(), { decision: 'approved' })).statusCode).toBe(404);
  });
});

describe('Support-Ansicht', () => {
  const start = (client: Client, account: string, reason = 'Fragt nach einem Beleg') =>
    client.request('POST', '/v1/admin/support-sessions', { account, reason });
  const view = (client: Client, id: string) =>
    client.request('GET', `/v1/admin/support-sessions/${id}/account`);

  it('findet das Konto über E-Mail, Adresse oder ID', async () => {
    const { client, handle } = await seller();
    for (const account of [client.user.email.toUpperCase(), handle, client.user.id]) {
      const started = await start(admin, account);
      expect(started.statusCode).toBe(201);
      expect(started.json().subject_user_id).toBe(client.user.id);
    }
    expect((await start(admin, 'niemand@example.com')).statusCode).toBe(422);
    expect((await start(admin, handle, ' ')).statusCode).toBe(422);
    expect(code(await start(moderator, handle))).toEqual([403, 'role_required']);
  });

  it('zeigt Konto, Käufe und Nachrichten und schreibt jeden Abruf ins Protokoll', async () => {
    const { creator, client: owner } = await seller();
    const fan = await h.signIn('support-fan@example.com');
    await sell(creator.id, fan.user.id);
    await h.db.email_messages.create({
      data: { user_id: fan.user.id, to_email: fan.user.email, kind: 'receipt', status: 'bounced' },
    });
    await h.db.email_suppressions.create({ data: { email: fan.user.email, reason: 'bounce' } });
    const { id } = (await start(admin, fan.user.email)).json();
    const seen = await view(admin, id);
    expect(seen.json()).toMatchObject({
      account_status: 'active',
      user: { email: fan.user.email, mfa_enabled: false, roles: [] },
      creator: null,
      subscriptions: [],
      orders: [{ total: { amount_minor: 1000, currency: 'CHF' }, status: 'paid' }],
      payments: [{ label: 'Trinkgeld', creator: { id: creator.id } }],
      emails: [{ kind: 'receipt', status: 'bounced' }],
      email_suppressed: true,
    });
    await view(admin, id);
    const log = await h.db.audit_log.findMany({
      where: { target_id: fan.user.id },
      orderBy: { id: 'asc' },
    });
    expect(log.map((row) => row.action)).toEqual(['support.start', 'support.view', 'support.view']);
    expect(log[0]!.details).toMatchObject({ reason: 'Fragt nach einem Beleg' });

    const other = (await start(admin, owner.user.id)).json();
    expect((await view(admin, other.id)).json().creator).toMatchObject({ id: creator.id });
  });

  it('gehört nur dem, der sie geöffnet hat, und endet nach Ablauf oder beim Schliessen', async () => {
    const fan = await h.signIn('support-ende@example.com');
    const other = await signInStaff(h, 'admin');
    const { id } = (await start(admin, fan.user.id)).json();
    expect((await view(other, id)).statusCode).toBe(404);
    const end = (client: Client) => client.request('DELETE', `/v1/admin/support-sessions/${id}`);
    expect((await end(other)).statusCode).toBe(404);
    expect((await end(admin)).statusCode).toBe(204);
    expect((await end(admin)).statusCode).toBe(204);
    expect((await view(admin, id)).statusCode).toBe(404);
    expect(await h.db.audit_log.count({ where: { target_id: fan.user.id, action: 'support.end' } })).toBe(1);

    const late = (await start(admin, fan.user.id)).json();
    await h.db.support_access_sessions.update({
      where: { id: late.id },
      data: { expires_at: new Date(Date.now() - 1000) },
    });
    expect((await view(admin, late.id)).statusCode).toBe(404);
  });
});
