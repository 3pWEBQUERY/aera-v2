import { stripeConnection } from '@aera/core/env';
import type { PayoutCountry } from '@aera/core/page';
import Stripe from 'stripe';
import type { Env } from '../env';

export interface PayoutStatus {
  /** Stripe darf Geld auf dieses Konto übertragen. */
  active: boolean;
  /** Was der Creator bei Stripe noch angeben muss. */
  requirements: string[];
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
  /** Prüft die Signatur und nennt das Konto, um das es geht. Wirft bei falscher Signatur. */
  readNotification(body: Buffer, signature: string): string | null;
}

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
        requirements: (account.requirements?.entries ?? [])
          .filter((entry) => entry.awaiting_action_from === 'user')
          .map((entry) => entry.description),
      };
    },
    readNotification(body, signature) {
      const event = stripe.parseEventNotification(body, signature, secret);
      if (!('related_object' in event)) return null;
      const about = event.related_object;
      return about && 'id' in about && about.type === 'v2.core.account' ? about.id : null;
    },
  };
}
