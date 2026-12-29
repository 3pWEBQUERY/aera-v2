import { stripeConnection } from '@aera/core/env';
import type { PayoutCountry } from '@aera/core/page';
import Stripe from 'stripe';
import type { Env } from '../env';

export interface PayoutStatus {
  /** Stripe darf Geld auf dieses Konto übertragen. */
  active: boolean;
  /** Was der Creator bei Stripe jetzt angeben muss. */
  requirements: string[];
}

export type PayoutInterval = 'daily' | 'weekly' | 'monthly';

/** Auszahlung vom Konto bei Stripe auf das Bankkonto des Creators. */
export interface BankPayout {
  id: string;
  liveMode?: boolean;
  currency: string;
  amount: number;
  status: 'pending' | 'in_transit' | 'paid' | 'failed' | 'canceled';
  arrivalDate: Date;
  failure: string | null;
  createdAt: Date;
}

/** Auf wen das Konto lautet: auf den Creator oder, unter 18, auf die gesetzliche Vertretung. */
export type Holder = 'creator' | 'guardian';

export interface Payouts {
  createAccount(input: {
    creatorId: string;
    holder: Holder;
    name: string;
    email: string;
    country: PayoutCountry;
    currency: string;
  }): Promise<string>;
  onboardingUrl(accountId: string, holder: Holder): Promise<string>;
  status(accountId: string): Promise<PayoutStatus>;
  /** Guthaben bei Stripe, das mit den nächsten Auszahlungen auf das Bankkonto geht. */
  balance(accountId: string): Promise<{ amount: number; currency: string }[]>;
  /** Die letzten Auszahlungen, die neuste zuerst. */
  recent(accountId: string): Promise<BankPayout[]>;
  setInterval(accountId: string, interval: PayoutInterval): Promise<void>;
  /** Prüft die Signatur und nennt das Konto, um das es geht. Wirft bei falscher Signatur. */
  readNotification(body: Buffer, signature: string): string | null;
}

type Entry = Pick<Stripe.V2.Core.Account.Requirements.Entry, 'awaiting_action_from' | 'description'> & {
  minimum_deadline: { status: string };
};
/**
 * Was jetzt zu tun ist. «eventually_due» will Stripe erst später, etwa ab einem höheren Umsatz; das zählt nicht, sonst
 * bliebe der Hinweis im Studio nach der Freigabe für immer stehen.
 */
export const openRequirements = (entries: Entry[] = []) =>
  entries
    .filter((e) => e.awaiting_action_from === 'user' && e.minimum_deadline.status !== 'eventually_due')
    .map((e) => e.description);

/**
 * Auszahlungskonten mit Stripe Connect (Accounts v2). Creator sind Empfänger: Die Plattform nimmt das Geld ein und
 * überträgt den Anteil. Angaben zu Person und Bankkonto erhebt nur Stripe.
 */
export function createPayouts(env: Env): Payouts | null {
  if (!env.STRIPE_SECRET_KEY || !env.STRIPE_ACCOUNT_WEBHOOK_SECRET) return null;
  const secret = env.STRIPE_ACCOUNT_WEBHOOK_SECRET;
  const stripe = new Stripe(env.STRIPE_SECRET_KEY, { ...stripeConnection(env), timeout: 10_000 });
  const { accounts, accountLinks } = stripe.v2.core;
  const pages = { creator: '/seite', guardian: '/einwilligung/auszahlung' };
  return {
    async createAccount({ creatorId, holder, name, email, country, currency }) {
      const account = await accounts.create(
        {
          contact_email: email,
          display_name: name,
          dashboard: 'express',
          identity: { country },
          defaults: {
            currency: currency.toLowerCase(),
            responsibilities: { fees_collector: 'application', losses_collector: 'application' },
          },
          configuration: {
            recipient: { capabilities: { stripe_balance: { stripe_transfers: { requested: true } } } },
          },
          metadata: { creator_id: creatorId },
        },
        // Ein zweiter Klick legt kein zweites Konto an.
        {
          idempotencyKey: `payout-account/${creatorId}/${country}/${currency}${holder === 'guardian' ? '/guardian' : ''}`,
        },
      );
      return account.id;
    },
    async onboardingUrl(account, holder) {
      const back = (result: string) => `${env.WEB_ORIGIN}${pages[holder]}?auszahlung=${result}`;
      const { url } = await accountLinks.create({
        account,
        use_case: {
          type: 'account_onboarding',
          account_onboarding: {
            return_url: back('zurueck'),
            refresh_url: back('neu'),
          },
        },
      });
      return url;
    },
    async status(id) {
      const account = await accounts.retrieve(id, {
        include: ['configuration.recipient', 'requirements'],
      });
      const { stripe_transfers } = account.configuration?.recipient?.capabilities?.stripe_balance ?? {};
      return {
        active: stripe_transfers?.status === 'active',
        requirements: openRequirements(account.requirements?.entries),
      };
    },
    async balance(stripeAccount) {
      const { available, pending } = await stripe.balance.retrieve({}, { stripeAccount });
      const sums = new Map<string, number>();
      for (const { amount, currency } of [...available, ...pending])
        sums.set(currency, (sums.get(currency) ?? 0) + amount);
      return [...sums].map(([currency, amount]) => ({ amount, currency: currency.toUpperCase() }));
    },
    async recent(stripeAccount) {
      const { data } = await stripe.payouts.list({ limit: 100 }, { stripeAccount });
      return data.map((payout) => ({
        id: payout.id,
        liveMode: payout.livemode,
        currency: payout.currency.toUpperCase(),
        amount: payout.amount,
        status: payout.status as BankPayout['status'],
        arrivalDate: new Date(payout.arrival_date * 1000),
        failure: payout.failure_code,
        createdAt: new Date(payout.created * 1000),
      }));
    },
    async setInterval(stripeAccount, interval) {
      await stripe.balanceSettings.update(
        {
          payments: {
            payouts: {
              schedule: {
                interval,
                ...(interval === 'weekly' && { weekly_payout_days: ['monday'] }),
                ...(interval === 'monthly' && { monthly_payout_days: [1] }),
              },
            },
          },
        },
        { stripeAccount },
      );
    },
    readNotification(body, signature) {
      const event = stripe.parseEventNotification(body, signature, secret);
      if (!('related_object' in event)) return null;
      const about = event.related_object;
      return about && 'id' in about && about.type === 'v2.core.account' ? about.id : null;
    },
  };
}
