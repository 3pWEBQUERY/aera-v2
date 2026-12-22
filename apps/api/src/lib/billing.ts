import { stripeConnection } from '@aera/core/env';
import type { CheckoutReference, Currency } from '@aera/db/purchases';
import Stripe from 'stripe';
import type { Env } from '../env';

/** Womit eine Kasse bezahlt wird. Bestellung und Mitgliedschaft stehen vorher in der Datenbank. */
interface CheckoutBase {
  /** Unsere Zeile; Stripe gibt sie mit jedem Ereignis zurück. */
  reference: CheckoutReference;
  customer: string;
  currency: Currency;
  methods: ChargeMethod[];
  returnUrl: string;
}
export type CheckoutRequest = CheckoutBase &
  ({ kind: 'once'; label: string; amount: number } | { kind: 'recurring'; stripePrice: string });

export type ChargeMethod = 'card' | 'twint' | 'sepa_debit';

/** Die gespeicherte Zahlungsart hat die Zahlung abgelehnt oder verlangt eine Bestätigung. */
export class SavedMethodFailed extends Error {}

export interface Billing {
  createCustomer(input: { userId: string; email: string; currency: Currency }): Promise<string>;
  createPrice(input: {
    priceId: string;
    label: string;
    amount: number;
    currency: Currency;
    interval: 'month' | 'year';
  }): Promise<string>;
  /** Beginnt eine Zahlung im Browser. */
  startCheckout(input: CheckoutRequest): Promise<{ id: string; clientSecret: string }>;
  /** Liest das Geheimnis einer begonnenen Zahlung nochmals, etwa nach einer verlorenen Antwort. */
  clientSecret(id: string): Promise<string | null>;
  /** Schliesst eine offene Zahlung. Ergibt false, wenn sie schon abgeschlossen ist. */
  closeCheckout(id: string): Promise<boolean>;
  /** Mitgliedschaft mit gespeicherter Zahlungsart, ohne Umweg über den Browser. */
  subscribe(input: {
    subscriptionId: string;
    customer: string;
    stripePrice: string;
    paymentMethod: string;
  }): Promise<string>;
  /** Apple Pay und Google Pay erscheinen nur auf angemeldeten Adressen. */
  registerWallets(host: string): Promise<void>;
}

/** So lange bleibt eine begonnene Zahlung offen; kürzer lässt Stripe nicht zu. */
const OPEN_SECONDS = 31 * 60;

/** Zahlungen mit Stripe: Checkout Sessions mit eigener Oberfläche, Mitgliedschaften mit Stripe Billing. */
export function createBilling(env: Env): Billing | null {
  if (!env.STRIPE_SECRET_KEY) return null;
  const stripe = new Stripe(env.STRIPE_SECRET_KEY, {
    ...stripeConnection(env),
    timeout: 10_000,
    maxNetworkRetries: 2,
  });
  const { sessions } = stripe.checkout;
  return {
    async createCustomer({ userId, email, currency }) {
      const customer = await stripe.customers.create(
        { email, metadata: { user_id: userId, currency } },
        { idempotencyKey: `customer/${userId}/${currency}/${email}` },
      );
      return customer.id;
    },
    async createPrice({ priceId, label, amount, currency, interval }) {
      const price = await stripe.prices.create(
        {
          currency: currency.toLowerCase(),
          unit_amount: amount,
          recurring: { interval },
          product_data: { name: label },
          metadata: { price_id: priceId },
        },
        { idempotencyKey: `price/${priceId}/${label}` },
      );
      return price.id;
    },
    async startCheckout(input) {
      const { reference, customer, currency, methods, returnUrl } = input;
      const session = await sessions.create(
        {
          ui_mode: 'elements',
          customer,
          return_url: returnUrl,
          allowed_payment_method_types: methods,
          metadata: reference,
          adaptive_pricing: { enabled: false },
          expires_at: Math.floor(Date.now() / 1000) + OPEN_SECONDS,
          integration_identifier: 'aera-kasse-qhzvtnwb',
          ...(input.kind === 'once'
            ? {
                mode: 'payment',
                line_items: [
                  {
                    quantity: 1,
                    price_data: {
                      currency: currency.toLowerCase(),
                      unit_amount: input.amount,
                      product_data: { name: input.label },
                    },
                  },
                ],
                payment_intent_data: { metadata: reference },
              }
            : {
                mode: 'subscription',
                line_items: [{ quantity: 1, price: input.stripePrice }],
                subscription_data: { metadata: reference },
              }),
        },
        { idempotencyKey: `checkout/${Object.values(reference)[0]}` },
      );
      return { id: session.id, clientSecret: session.client_secret! };
    },
    async clientSecret(id) {
      const session = await sessions.retrieve(id);
      return session.status === 'open' ? session.client_secret : null;
    },
    async closeCheckout(id) {
      const session = await sessions.retrieve(id);
      if (session.status !== 'open') return session.status === 'expired';
      try {
        await sessions.expire(id);
        return true;
      } catch (err) {
        // Zwischen Lesen und Schliessen bezahlt.
        if (err instanceof Stripe.errors.StripeInvalidRequestError) return false;
        throw err;
      }
    },
    async subscribe({ subscriptionId, customer, stripePrice, paymentMethod }) {
      try {
        const subscription = await stripe.subscriptions.create(
          {
            customer,
            items: [{ price: stripePrice }],
            default_payment_method: paymentMethod,
            off_session: true,
            payment_behavior: 'error_if_incomplete',
            metadata: { subscription_id: subscriptionId },
          },
          { idempotencyKey: `subscription/${subscriptionId}` },
        );
        return subscription.id;
      } catch (err) {
        if (err instanceof Stripe.errors.StripeError && err.statusCode === 402) {
          throw new SavedMethodFailed(err.code, { cause: err });
        }
        throw err;
      }
    },
    async registerWallets(host) {
      await stripe.paymentMethodDomains.create({ domain_name: host });
    },
  };
}
