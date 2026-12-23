import { bookReferralShare } from '@aera/db/referrals';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createHarness, ORIGIN, type Harness } from './harness';

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
});
afterAll(() => h?.close());

async function creator(handle: string, referral_code?: string) {
  const client = await h.signIn(`${handle}@example.com`);
  const start = (code = referral_code) =>
    client.request('PUT', '/v1/onboarding/steps/1', {
      name: `Seite ${handle}`,
      handle,
      birth_date: '1996-03-14',
      referral_code: code,
    });
  expect((await start()).statusCode).toBe(200);
  for (const [n, body] of [
    [2, { creator_types: [] }],
    [3, { features: [] }],
    [4, {}],
    [5, { kind: 'tips' }],
  ] as const)
    expect((await client.request('PUT', `/v1/onboarding/steps/${n}`, body)).statusCode).toBe(200);
  const { id } = await h.db.creators.findUniqueOrThrow({ where: { handle } });
  const referral = async () => (await client.request('GET', '/v1/referrals')).json();
  return { ...client, id, start, referral };
}

/** Bestellung mit gebuchter Zahlung, wie sie die Kasse hinterlässt. */
async function payment(creator_id: string, user_id: string, fee: number, paid_at = new Date()) {
  const order = await h.db.orders.create({
    data: { creator_id, user_id, status: 'paid', currency: 'CHF', total_minor: 10_000, paid_at },
  });
  return h.db.payments.create({
    data: {
      creator_id,
      user_id,
      order_id: order.id,
      status: 'succeeded',
      method: 'card',
      currency: 'CHF',
      gross_minor: 10_000,
      processing_fee_minor: 320,
      platform_fee_bps: 500,
      platform_fee_minor: fee,
      creator_net_minor: 10_000 - 320 - fee,
      paid_at,
    },
  });
}

it('merkt sich, wer geworben hat, und rechnet den Anteil ab (W-2)', async () => {
  const mira = await creator('mira');
  const first = await mira.referral();
  expect(first).toMatchObject({
    url: `${ORIGIN}/w/${first.code}`,
    share_bps: 2000,
    referred_count: 0,
    earned: [],
  });
  expect((await mira.referral()).code).toBe(first.code);

  const jon = await creator('jon', first.code.toUpperCase());
  const [conversion] = await h.db.referral_conversions.findMany({ where: { referred_creator_id: jon.id } });
  const months =
    (conversion!.ends_at.getUTCFullYear() - conversion!.starts_at.getUTCFullYear()) * 12 +
    conversion!.ends_at.getUTCMonth() -
    conversion!.starts_at.getUTCMonth();
  expect(months).toBe(12);
  // Ein Entwurf verrät seinen Namen nicht.
  expect((await mira.referral()).conversions).toMatchObject([{ creator_name: null, earned: [] }]);
  await h.db.creators.update({ where: { id: jon.id }, data: { status: 'published' } });

  const paid = await payment(jon.id, mira.user.id, 499);
  const book = (platformFee: number, sourceKey: string) =>
    h.db.$transaction((tx) => bookReferralShare(tx, { paymentId: paid.id, platformFee, sourceKey }));
  expect(await book(499, 'payment/ch_1')).toBe(99);
  // Dieselbe Zahlung zählt nur einmal, eine Erstattung nimmt den Anteil zurück.
  expect(await book(499, 'payment/ch_1')).toBe(0);
  expect(await book(-250, 'refund/re_1')).toBe(-50);
  expect(await mira.referral()).toMatchObject({
    earned: [{ amount_minor: 49, currency: 'CHF' }],
    conversions: [{ creator_name: 'Seite jon', earned: [{ amount_minor: 49, currency: 'CHF' }] }],
  });

  const late = await payment(jon.id, mira.user.id, 500, new Date(conversion!.ends_at.getTime() + 1000));
  expect(
    await bookReferralShare(h.db, { paymentId: late.id, platformFee: 500, sourceKey: 'payment/ch_2' }),
  ).toBe(0);
});

it('zählt nur neue Creator und nimmt unbekannte Codes hin', async () => {
  const lea = await creator('lea');
  const { code } = await lea.referral();
  const nora = await creator('nora', 'gibtesnicht');
  expect(await h.db.referral_conversions.count({ where: { referred_creator_id: nora.id } })).toBe(0);

  // Wer schon angefangen hat, wird durch einen Link nicht nachträglich geworben.
  const client = await h.signIn('tim@example.com');
  const step = (referral_code?: string) =>
    client.request('PUT', '/v1/onboarding/steps/1', {
      name: 'Tim',
      handle: 'tim-e',
      birth_date: '1996-03-14',
      referral_code,
    });
  expect((await step()).statusCode).toBe(200);
  expect((await step(code)).statusCode).toBe(200);
  expect((await lea.referral()).referred_count).toBe(0);
});
