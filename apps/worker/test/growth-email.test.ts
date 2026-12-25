import { randomUUID } from 'node:crypto';
import { hashToken } from '@aera/core/tokens';
import { createDb, type Db } from '@aera/db';
import { createTestDatabase } from '@aera/db/testing';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import {
  queueWaitlists,
  sendRecommendationEmail,
  sendRewardEmail,
  sendWaitlistEmail,
  sendWaitlistOpenEmail,
} from '../src/growth-email';
import type { Mail } from '../src/mailer';

let database: Awaited<ReturnType<typeof createTestDatabase>>;
let db: Db;
const sent: Mail[] = [];
const deps = () => ({
  db,
  webOrigin: 'https://aera.example',
  sendMail: async (mail: Mail) => (sent.push(mail), randomUUID()),
});
beforeAll(async () => {
  database = await createTestDatabase();
  db = createDb(database.url);
}, 60_000);
beforeEach(() => void (sent.length = 0));
afterAll(async () => {
  await db?.$disconnect();
  await database?.drop();
});

async function creator(handle: string) {
  const owner = await db.users.create({ data: { email: `${handle}@example.com` } });
  return db.creators.create({
    data: { owner_user_id: owner.id, handle, name: handle.toUpperCase(), status: 'published' },
  });
}

it('meldet einer Warteliste den Start genau einmal und erst, wenn das Angebot zu kaufen ist', async () => {
  const { id: creator_id } = await creator('mira');
  const tier = await db.tiers.create({ data: { creator_id, name: 'Backstage', rank: 1 } });
  await db.creator_features.create({ data: { creator_id, feature: 'memberships', enabled: true } });
  await db.payout_accounts.create({
    data: {
      creator_id,
      stripe_account_id: 'acct_mira',
      account_type: 'express',
      country: 'CH',
      payout_currency: 'CHF',
      payouts_enabled: true,
    },
  });
  await db.prices.create({
    data: { creator_id, tier_id: tier.id, currency: 'CHF', billing_interval: 'month', amount_minor: 800 },
  });
  const page = await db.campaign_pages.create({
    data: {
      creator_id,
      slug: 'start',
      title: 'Früher dabei',
      tier_id: tier.id,
      starts_at: new Date(Date.now() - 60_000),
      status: 'published',
    },
  });
  const entry = (email: string, confirmed_at: Date | null) =>
    db.waitlist_entries.create({
      data: { creator_id, campaign_page_id: page.id, email, confirmed_at, locale: 'it' },
    });
  const [lea, tom] = [await entry('lea@example.com', new Date()), await entry('tom@example.com', null)];

  expect(await sendWaitlistEmail(deps(), { id: lea.id })).toBe('obsolete');
  expect(await sendWaitlistEmail(deps(), { id: tom.id })).toBe('sent');
  expect(sent[0]!.subject).toBe('Conferma il tuo indirizzo');
  const token = sent[0]!.text.match(/\/warteliste#(\S+)/)![1]!;
  expect(await db.waitlist_entries.count({ where: { confirm_token_hash: hashToken(token) } })).toBe(1);

  const queued: string[] = [];
  const queue = () => queueWaitlists(db, async (ids) => queued.push(...ids));
  await queue();
  expect(queued).toEqual([]);
  await db.tiers.update({ where: { id: tier.id }, data: { status: 'published' } });
  await queue();
  await queue();
  expect(queued).toEqual([lea.id]);
  expect(await sendWaitlistOpenEmail(deps(), { id: lea.id })).toBe('sent');
  expect(await sendWaitlistOpenEmail(deps(), { id: lea.id })).toBe('obsolete');
  expect(await sendWaitlistOpenEmail(deps(), { id: tom.id })).toBe('obsolete');
  expect(sent[1]).toMatchObject({ to: 'lea@example.com', subject: 'Früher dabei' });
  expect(sent[1]!.text).toContain('La campagna di MIRA è iniziata.');
  expect(sent[1]!.text).toContain('https://mira.aera.example/aktion/start');
});

it('fragt den anderen Creator nach der gegenseitigen Empfehlung', async () => {
  const [jon, eva] = [await creator('jon'), await creator('eva')];
  const { id } = await db.creator_recommendations.create({
    data: { creator_id: jon.id, partner_id: eva.id },
  });
  expect(await sendRecommendationEmail(deps(), { id })).toBe('sent');
  expect(sent[0]).toMatchObject({ to: 'eva@example.com', subject: 'JON möchte dich empfehlen' });
  await db.creator_recommendations.update({ where: { id }, data: { status: 'ended' } });
  expect(await sendRecommendationEmail(deps(), { id })).toBe('obsolete');
});

it('meldet dem Fan seine Belohnung in seiner Sprache', async () => {
  const { id: creator_id } = await creator('lia');
  const fan = await db.users.create({ data: { email: 'fan@example.com', locale: 'en' } });
  const friend = await db.users.create({ data: { email: 'friend@example.com' } });
  const link = await db.fan_referral_links.create({ data: { creator_id, user_id: fan.id, code: 'abc' } });
  const payment = await db.payments.create({
    data: {
      creator_id,
      user_id: friend.id,
      order_id: (
        await db.orders.create({
          data: { creator_id, user_id: friend.id, currency: 'CHF', total_minor: 900 },
        })
      ).id,
      status: 'succeeded',
      method: 'card',
      currency: 'CHF',
      gross_minor: 900,
      paid_at: new Date(),
    },
  });
  const { id } = await db.fan_referral_rewards.create({
    data: {
      creator_id,
      link_id: link.id,
      referred_user_id: friend.id,
      payment_id: payment.id,
      reward_kind: 'credit',
      credit_minor: 500,
      currency: 'CHF',
      release_at: new Date(),
    },
  });
  expect(await sendRewardEmail(deps(), { id })).toBe('obsolete');
  await db.fan_referral_rewards.update({ where: { id }, data: { status: 'granted' } });
  expect(await sendRewardEmail(deps(), { id })).toBe('sent');
  expect(sent[0]!.subject).toMatch(/You have CHF\s5\.00 in credit/);
  expect(sent[0]!.text).toContain('https://aera.example/empfehlen');
});
