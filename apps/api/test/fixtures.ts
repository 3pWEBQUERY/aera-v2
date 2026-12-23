import { randomUUID } from 'node:crypto';
import { expect } from 'vitest';
import type { Harness } from './harness';

const MONTH = 30.5 * 24 * 3600 * 1000;
export const ago = (months: number) => new Date(Date.now() - months * MONTH);
let count = 0;

/** Creator mit Fans und Mitgliedschaften, direkt in der Datenbank angelegt. */
export function fixtures(h: Harness) {
  /** Creator mit Seite und zwei Stufen, mit zweitem Faktor angemeldet. */
  async function creator() {
    const handle = `mitglieder${++count}`;
    const client = await h.signIn(`${handle}@example.com`);
    const { id } = await h.db.creators.create({
      data: {
        owner_user_id: client.user.id,
        handle,
        name: 'Mira Vale',
        status: 'published',
        onboarding_completed_at: new Date(),
      },
    });
    await h.db.sessions.updateMany({
      where: { user_id: client.user.id },
      data: { mfa_verified_at: new Date() },
    });
    const tier = async (name: string, rank: number, status = 'published') => {
      const row = await h.db.tiers.create({ data: { creator_id: id, name, rank, status } });
      const price = await h.db.prices.create({
        data: {
          creator_id: id,
          tier_id: row.id,
          currency: 'CHF',
          billing_interval: 'month',
          amount_minor: 800,
        },
      });
      return { id: row.id, price: price.id };
    };
    const get = async (path: string) => {
      const response = await client.request('GET', `/v1${path}`);
      expect(response.statusCode).toBe(200);
      return response.json();
    };
    return { ...client, id, get, tier };
  }

  async function fan(c: { id: string }, name: string, { consent = false, since = new Date() } = {}) {
    const user = await h.db.users.create({
      data: { email: `${name.toLowerCase()}-${randomUUID()}@example.com`, display_name: name },
    });
    await h.db.follows.create({
      data: {
        creator_id: c.id,
        user_id: user.id,
        created_at: since,
        email_opt_in_at: consent ? new Date() : null,
      },
    });
    return { id: user.id, email: user.email! };
  }
  async function subscribe(
    c: { id: string },
    user_id: string,
    tier: { id: string; price: string },
    { status = 'active', months = 0, ended_at = null as Date | null } = {},
  ) {
    const row = await h.db.subscriptions.create({
      data: {
        creator_id: c.id,
        user_id,
        tier_id: tier.id,
        price_id: tier.price,
        currency: 'CHF',
        status,
        stripe_subscription_id: `sub_${randomUUID()}`,
        created_at: ago(months),
        ended_at,
      },
    });
    await h.db.subscription_events.create({
      data: { creator_id: c.id, subscription_id: row.id, type: 'started', occurred_at: ago(months) },
    });
    return row.id;
  }
  return { creator, fan, subscribe };
}
export type Fixtures = ReturnType<typeof fixtures>;
