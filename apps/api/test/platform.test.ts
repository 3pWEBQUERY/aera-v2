import { randomUUID } from 'node:crypto';
import { addDays, toLocal } from '@aera/core/time';
import { bookPlanPayment } from '@aera/db/plans';
import { bookPayment, completeOrder, createOrder, recordPayment } from '@aera/db/purchases';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { code, createHarness, type Harness } from './harness';
import { signInStaff } from './staff';

type Client = Awaited<ReturnType<Harness['signIn']>>;
let h: Harness;
let admin: Client;
let moderator: Client;
beforeAll(async () => {
  h = await createHarness();
  [admin, moderator] = [await signInStaff(h, 'admin'), await signInStaff(h, 'moderator')];
});
afterAll(() => h?.close());

async function seller() {
  const handle = `p${randomUUID().slice(0, 8)}`;
  const client = await h.signIn(`${handle}@example.com`);
  const creator = await h.db.creators.create({
    data: {
      owner_user_id: client.user.id,
      handle,
      name: `Mira ${handle}`,
      status: 'published',
      published_at: new Date(),
      onboarding_completed_at: new Date(),
    },
  });
  return { client, creator };
}
async function tip(creatorId: string, userId: string, paidAt = new Date()) {
  const order = await createOrder(h.db, {
    creatorId,
    userId,
    currency: 'CHF',
    line: { kind: 'tip', amount: 1000 },
    checkoutTokenHash: new Uint8Array(Buffer.from(randomUUID())),
    withdrawalWaiverAt: null,
  });
  await completeOrder(h.db, order.id, paidAt);
  const payment = await recordPayment(h.db, {
    creatorId,
    userId,
    for: { orderId: order.id },
    method: 'card',
    currency: 'CHF',
    gross: 1000,
    tax: 0,
    chargeId: `ch_${randomUUID()}`,
    paidAt,
  });
  await bookPayment(h.db, payment.id, { processingFee: 59, settlementCurrency: 'CHF', settlementRate: 1 });
  return h.db.payments.findUniqueOrThrow({ where: { id: payment.id } });
}
const today = () => toLocal(new Date(), 'Europe/Zurich').day;

it('öffnet Kennzahlen und Einstellungen nur für Admins', async () => {
  for (const path of [
    `metrics?from=${today()}&to=${today()}`,
    'feature-flags',
    'fee-rules',
    'system-messages',
  ]) {
    expect(code(await moderator.request('GET', `/v1/admin/${path}`))).toEqual([403, 'role_required']);
  }
});

describe('Kennzahlen', () => {
  const metrics = async (from: string, to: string) =>
    admin.request('GET', `/v1/admin/metrics?from=${from}&to=${to}`);

  it('zählt Volumen, Erlös und wer aktiv ist', async () => {
    const { creator, client } = await seller();
    await seller();
    await admin.request('POST', '/v1/admin/fee-rules', {
      plan: 'standard',
      item_kind: 'tip',
      fee_bps: 1000,
      creator_id: creator.id,
    });
    await tip(creator.id, client.user.id);
    // Ein Creator bezahlt seinen Pro-Tarif: Erlös der Plattform, aber kein Volumen (S-7).
    const stripe_subscription_id = `sub_${creator.id}`;
    await h.db.creator_plans.create({
      data: { creator_id: creator.id, plan_code: 'pro', status: 'active', stripe_subscription_id },
    });
    const charge = { id: `ch_${creator.id}`, amount: 3900, currency: 'CHF', paidAt: new Date() };
    await bookPlanPayment(h.db, stripe_subscription_id, charge);
    const day = today();
    const result = (await metrics(day, day)).json();
    expect(result).toMatchObject({
      volume: [{ amount_minor: 1000, currency: 'CHF' }],
      platform_revenue: [{ amount_minor: 4000, currency: 'CHF' }],
      active_creators: 1,
      creators_online: 2,
      creators_with_payout: 0,
      series: [{ day, metric: 'volume', value: 1000, currency: 'CHF' }],
    });
    const before = addDays(day, -1);
    expect((await metrics(before, before)).json()).toMatchObject({
      volume: [],
      platform_revenue: [],
      active_creators: 0,
      series: [],
    });
  });

  it('ordnet eine Zahlung kurz nach Mitternacht dem Tag in der Schweiz zu', async () => {
    const { creator, client } = await seller();
    await h.db.fee_rules.updateMany({ data: { valid_from: new Date('2026-01-01') } });
    // 22:30 UTC im Sommer ist in Zürich schon der nächste Tag.
    await tip(creator.id, client.user.id, new Date('2026-07-01T22:30:00Z'));
    expect((await metrics('2026-07-02', '2026-07-02')).json().series).toMatchObject([
      { day: '2026-07-02', value: 1000 },
    ]);
    expect((await metrics('2026-07-01', '2026-07-01')).json().series).toEqual([]);
  });

  it('zeigt, bei welchem Schritt das Einrichten endet und wie lange es dauert', async () => {
    const [a, b] = [await seller(), await seller()];
    const at = (seconds: number) => new Date(Date.parse('2026-03-10T10:00:00Z') + seconds * 1000);
    await h.db.onboarding_events.createMany({
      data: [
        { creator_id: a.creator.id, step: 1, event: 'entered', occurred_at: at(0) },
        { creator_id: b.creator.id, step: 1, event: 'entered', occurred_at: at(0) },
        { creator_id: a.creator.id, step: 1, event: 'completed', occurred_at: at(20) },
        { creator_id: a.creator.id, step: 5, event: 'entered', occurred_at: at(60) },
        { creator_id: a.creator.id, step: 5, event: 'skipped', occurred_at: at(90) },
      ],
    });
    const result = (await metrics('2026-03-10', '2026-03-10')).json();
    expect(result.onboarding[0]).toEqual({ step: 1, entered: 2, completed: 1, drop_off_bps: 5000 });
    expect(result.onboarding[1]).toEqual({ step: 2, entered: 0, completed: 0, drop_off_bps: 0 });
    expect(result.onboarding[4]).toMatchObject({ step: 5, entered: 1, completed: 1 });
    expect(result.median_seconds_to_draft).toBe(90);
  });

  it('nimmt höchstens ein Jahr und keinen verkehrten Zeitraum', async () => {
    expect((await metrics('2026-01-02', '2026-01-01')).statusCode).toBe(400);
    expect((await metrics('2024-01-01', '2026-01-01')).statusCode).toBe(400);
    expect((await metrics('2025-01-01', '2026-01-01')).statusCode).toBe(200);
  });
});

describe('Schalter', () => {
  const turn = (key: string, enabled: boolean) =>
    admin.request('PUT', `/v1/admin/feature-flags/${key}`, { enabled });

  it('stoppt neue Uploads, bis er wieder an ist, und steht im Protokoll', async () => {
    const { client } = await seller();
    const upload = () =>
      client.request('POST', '/v1/media', {
        kind: 'image',
        purpose: 'content',
        file_name: 'bild.png',
        mime_type: 'image/png',
        size_bytes: 1000,
      });
    expect((await turn('uploads', false)).json()).toMatchObject({ key: 'uploads', enabled: false });
    await turn('uploads', false);
    expect(code(await upload())).toEqual([409, 'feature_paused']);
    await turn('uploads', true);
    expect(code(await upload())[1]).not.toBe('feature_paused');
    const log = await h.db.audit_log.findMany({ where: { target_id: 'uploads' }, orderBy: { id: 'asc' } });
    expect(log.map((entry) => entry.action)).toEqual(['flag.off', 'flag.on']);
  });

  it('hält auch Käufe, Kommentare und neue Seiten an', async () => {
    const { client, creator } = await seller();
    const fresh = await h.signIn('neu-schalter@example.com');
    for (const key of ['checkout', 'comments', 'creator_sign_up']) await turn(key, false);
    const post = await h.db.posts.create({
      data: {
        creator_id: creator.id,
        type: 'text',
        title: 'Hallo',
        slug: 'hallo',
        status: 'published',
        published_at: new Date(),
      },
    });
    expect(code(await client.request('POST', `/v1/posts/${post.id}/comments`, { body: 'Hallo' }))).toEqual([
      409,
      'feature_paused',
    ]);
    const start = { name: 'Neu', handle: 'neu-schalter', birth_date: '1990-01-01' };
    expect(code(await fresh.request('PUT', '/v1/onboarding/steps/1', start))).toEqual([
      409,
      'feature_paused',
    ]);
    const buy = await h.app.inject({
      method: 'POST',
      url: '/v1/checkout',
      headers: { 'idempotency-key': randomUUID() },
      payload: {
        creator_id: creator.id,
        item: { kind: 'tip', amount_minor: 500 },
        currency: 'CHF',
        age_confirmed: true,
        withdrawal_waiver: true,
      },
    });
    expect(code(buy)).toEqual([409, 'feature_paused']);
    for (const key of ['checkout', 'comments', 'creator_sign_up']) await turn(key, true);
    expect((await fresh.request('PUT', '/v1/onboarding/steps/1', start)).statusCode).toBe(200);
  });

  it('kennt nur seine eigenen Schalter', async () => {
    expect((await turn('gibt-es-nicht', true)).statusCode).toBe(404);
    const { items } = (await admin.request('GET', '/v1/admin/feature-flags')).json();
    expect(items.map((item: { key: string }) => item.key)).toEqual([
      'creator_sign_up',
      'checkout',
      'uploads',
      'comments',
      'football',
    ]);
  });
});

describe('Gebührenregeln', () => {
  const create = (body: object) => admin.request('POST', '/v1/admin/fee-rules', body);
  const current = async (): Promise<
    { id: string; fee_bps: number; item_kind: string; plan: string; creator_name: string | null }[]
  > => (await admin.request('GET', '/v1/admin/fee-rules?current=true&limit=100')).json().items;

  it('löst eine Regel ab und rechnet neue Zahlungen danach', async () => {
    const { creator, client } = await seller();
    const old = await tip(creator.id, client.user.id);
    const rule = { plan: 'standard', item_kind: 'tip', creator_id: creator.id };
    expect((await create({ ...rule, fee_bps: 500 })).statusCode).toBe(201);
    const second = await create({ ...rule, fee_bps: 700 });
    expect(second.json()).toMatchObject({ fee_bps: 700, creator_name: creator.name, valid_until: null });
    const mine = (await current()).filter((item) => item.creator_name === creator.name);
    expect(mine.map((item) => item.fee_bps)).toEqual([700]);
    const paid = await tip(creator.id, client.user.id);
    expect([old.platform_fee_bps, paid.platform_fee_bps]).toEqual([0, 700]);
    expect(
      await h.db.audit_log.findFirst({ where: { target_id: second.json().id, action: 'fee.change' } }),
    ).toMatchObject({ details: { fee_bps: 700, previous_bps: 500 } });

    const path = `/v1/admin/fee-rules/${mine[0]!.id}`;
    expect((await admin.request('DELETE', path)).statusCode).toBe(204);
    expect((await admin.request('DELETE', path)).statusCode).toBe(404);
    expect((await tip(creator.id, client.user.id)).platform_fee_bps).toBe(0);
  });

  it('behält immer eine allgemeine Regel', async () => {
    const base = (await current()).find((item) => !item.creator_name && item.item_kind === 'post')!;
    expect(code(await admin.request('DELETE', `/v1/admin/fee-rules/${base.id}`))).toEqual([409, 'base_rule']);
    const changed = await create({ plan: base.plan, item_kind: 'post', fee_bps: base.fee_bps + 50 });
    expect(changed.statusCode).toBe(201);
    const same = (await current()).filter(
      (item) => !item.creator_name && item.item_kind === 'post' && item.plan === base.plan,
    );
    expect(same).toHaveLength(1);
    expect((await create({ plan: base.plan, item_kind: 'post', fee_bps: 10_001 })).statusCode).toBe(422);
    const nobody = { plan: 'standard', item_kind: 'tip', fee_bps: 0, creator_id: randomUUID() };
    expect((await create(nobody)).statusCode).toBe(422);
  });
});

describe('Systemmeldungen', () => {
  const publish = (body: object) =>
    admin.request('POST', '/v1/admin/system-messages', {
      audience: 'all',
      severity: 'info',
      body_de: 'Hallo zusammen',
      body_en: 'Hello everyone',
      ...body,
    });
  const seen = async (client: Pick<Client, 'request'>): Promise<string[]> =>
    (await client.request('GET', '/v1/system-messages'))
      .json()
      .items.map((item: { body: string }) => item.body);

  it('erreicht nur die, für die sie bestimmt ist, bis sie endet', async () => {
    const { client } = await seller();
    const fan = await h.signIn('fan-meldung@example.com');
    await publish({ body_de: 'Für alle' });
    await publish({ audience: 'creators', severity: 'critical', body_de: 'Für Creator' });
    const forFans = await publish({ audience: 'fans', body_de: 'Für Fans' });
    await publish({ body_de: 'Später', starts_at: new Date(Date.now() + 3600_000).toISOString() });
    expect(await seen(client)).toEqual(['Für Creator', 'Für alle']);
    expect((await seen(fan)).sort()).toEqual(['Für Fans', 'Für alle']);
    const guest = await h.app.inject({
      url: '/v1/system-messages',
      headers: { 'accept-language': 'en' },
    });
    expect(guest.json().items).toHaveLength(2);
    expect(guest.json().items[0].body).toBe('Hello everyone');
    const path = `/v1/admin/system-messages/${forFans.json().id}`;
    expect((await admin.request('DELETE', path)).statusCode).toBe(204);
    expect((await admin.request('DELETE', path)).statusCode).toBe(204);
    expect(await seen(fan)).toEqual(['Für alle']);
    expect(await h.db.audit_log.count({ where: { action: 'system_message.end' } })).toBe(1);
  });

  it('verlangt beide Sprachen und ein Ende nach dem Beginn', async () => {
    expect((await publish({ body_en: ' ' })).statusCode).toBe(422);
    expect((await publish({ ends_at: new Date(Date.now() - 1000).toISOString() })).statusCode).toBe(422);
  });
});
