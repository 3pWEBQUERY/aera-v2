import { stripeConnection } from '@aera/core/env';
import type { PageLocale } from '@aera/core/translation';
import type { CheckoutReference, Currency } from '@aera/db/purchases';
import Stripe from 'stripe';
import type { Env } from '../env';

/** Womit eine Kasse bezahlt wird. Bestellung und Mitgliedschaft stehen vorher in der Datenbank. */
interface CheckoutBase {
  /** Unsere Zeile; Stripe gibt sie mit jedem Ereignis zurück. */
  reference: CheckoutReference | { plan_creator_id: string };
  /** Macht einen neuen Anlauf für dieselbe Zeile zu einer neuen Zahlung. */
  key?: string;
  customer: string;
  currency: Currency;
  methods: ChargeMethod[];
  returnUrl: string;
  /** true ist die ursprüngliche Mac-Kasse. Keine frei wählbaren Weiterleitungen. */
  hosted?: HostedClient;
}
export type HostedClient = true | 'ios' | 'windows';
export type CheckoutRequest = CheckoutBase &
  (
    | { kind: 'once'; label: string; amount: number }
    | { kind: 'recurring'; stripePrice: string; coupon?: string; trialDays?: number }
  );

export type ChargeMethod = 'card' | 'twint' | 'sepa_debit';

/** Die gespeicherte Zahlungsart hat die Zahlung abgelehnt oder verlangt eine Bestätigung. */
export class SavedMethodFailed extends Error {}

export interface PaidInvoice {
  id: string;
  paidAt: Date;
  amount: number;
  currency: string;
  /** PDF bei Stripe. */
  url: string;
}

export interface Billing {
  createCustomer(input: {
    userId: string;
    email: string;
    currency: Currency;
    locale: PageLocale;
  }): Promise<string>;
  /** Sprache der von Stripe verschickten Nachrichten und Rechnungen. */
  setCustomerLocale(customer: string, locale: PageLocale): Promise<void>;
  createPrice(input: {
    priceId: string;
    label: string;
    amount: number;
    currency: Currency;
    interval: 'month' | 'year';
  }): Promise<string>;
  /** Gutschein für die ersten Monate einer Mitgliedschaft. */
  createCoupon(input: { offerId: string; percent: number; months: number }): Promise<string>;
  /** Beginnt eine Zahlung im Browser. */
  startCheckout(input: CheckoutRequest): Promise<{ id: string; clientSecret: string | null; url?: string }>;
  hostedURL(id: string, client?: HostedClient): Promise<string | null>;
  hostedSetup(input: {
    client?: HostedClient;
    userId: string;
    customer: string;
    currency: Currency;
    type: ChargeMethod;
    key: string;
  }): Promise<string>;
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
    coupon?: string;
    trialDays?: number;
  }): Promise<string>;
  /** Verschiebt die nächste Abbuchung, ohne etwas zu verrechnen. */
  moveRenewal(id: string, to: Date): Promise<void>;
  /** Der Gutschein gilt ab der nächsten Abbuchung und ersetzt einen früheren. */
  applyCoupon(id: string, coupon: string): Promise<void>;
  /** Kündigt auf das Ende der bezahlten Zeit oder nimmt das zurück. */
  setCancel(id: string, cancel: boolean): Promise<void>;
  /** Beendet eine Mitgliedschaft sofort. */
  end(id: string): Promise<void>;
  /** Was ein sofortiger Wechsel heute kostet; die Restzeit des alten Preises ist angerechnet. */
  previewSwitch(id: string, stripePrice: string, endDiscount: boolean): Promise<number>;
  /** Wechselt sofort und belastet den Unterschied. */
  switchNow(id: string, stripePrice: string, endDiscount: boolean): Promise<void>;
  /** Der neue Preis gilt ab `from`, vorher kostet er nichts. */
  switchLater(id: string, stripePrice: string, from: Date, endDiscount: boolean): Promise<void>;
  /** Läuft die Zeit bis zur nächsten Abbuchung ohne bezahlte Rechnung, etwa nach einer Pause? */
  isDeferred(id: string): Promise<boolean>;
  /** Versucht die offene Rechnung nochmals. */
  retryInvoice(id: string): Promise<void>;
  /** Beginnt das Hinterlegen einer Zahlungsart im Browser, ohne Zahlung. */
  startSetup(input: {
    userId: string;
    customer: string;
    currency: Currency;
    type: ChargeMethod;
    key: string;
  }): Promise<string>;
  /** Künftige Abbuchungen einer Mitgliedschaft laufen über diese Zahlungsart. */
  useMethod(id: string, method: string): Promise<void>;
  /** Löscht eine Zahlungsart bei Stripe. */
  removeMethod(method: string): Promise<void>;
  /** Bezahlte Rechnungen eines Abos, die neuste zuerst. */
  invoices(id: string): Promise<PaidInvoice[]>;
  /** Apple Pay und Google Pay erscheinen nur auf angemeldeten Adressen. */
  registerWallets(host: string): Promise<void>;
}

/** So lange bleibt eine begonnene Zahlung offen; kürzer lässt Stripe nicht zu. */
const OPEN_SECONDS = 31 * 60;

/** Nur so verschiebt `trial_end` den Tag der Abbuchung für immer; Pause und Wechsel bauen darauf. */
const BILLING_MODE = { type: 'classic' } as const;
/** Leer nimmt laufende Rabatte weg; ohne Angabe blieben sie. */
const NO_DISCOUNT = { discounts: '' } as const;
/** Eine abgelehnte Zahlung, im Unterschied zu einer Störung. */
function rethrow(err: unknown): never {
  if (err instanceof Stripe.errors.StripeError && err.statusCode === 402) {
    throw new SavedMethodFailed(err.code, { cause: err });
  }
  throw err;
}

/** Zahlungen mit Stripe: Checkout Sessions mit eigener Oberfläche, Mitgliedschaften mit Stripe Billing. */
export function createBilling(env: Env): Billing | null {
  if (!env.STRIPE_SECRET_KEY) return null;
  const stripe = new Stripe(env.STRIPE_SECRET_KEY, {
    ...stripeConnection(env),
    timeout: 10_000,
    maxNetworkRetries: 2,
  });
  const { sessions } = stripe.checkout;
  // Die Rückkehr aktiviert nur die App. Erst der Webhook schaltet den Kauf frei.
  const hosted = (client: HostedClient = true) => {
    const back = new URL('/v1/desktop/payment-return', env.WEB_ORIGIN);
    if (client !== true) back.searchParams.set('platform', client);
    return { ui_mode: 'hosted_page', success_url: back.href, cancel_url: back.href } as const;
  };
  const checkoutURL = (url: string | null) => {
    const target = url && new URL(url);
    if (
      !url ||
      !target ||
      target.origin !== 'https://checkout.stripe.com' ||
      target.username ||
      target.password ||
      !/^\/c\/pay\/cs_[a-zA-Z0-9_]+$/.test(target.pathname)
    )
      throw new Error('Stripe checkout unavailable');
    return url;
  };
  const seconds = (at: Date) => Math.floor(at.getTime() / 1000);
  /** Eine Mitgliedschaft hat bei Stripe genau eine Position; sie bekommt den neuen Preis. */
  const itemsWith = async (id: string, price: string) => {
    const { items } = await stripe.subscriptions.retrieve(id);
    return [{ id: items.data[0]!.id, price }];
  };
  return {
    async createCustomer({ userId, email, currency, locale }) {
      const customer = await stripe.customers.create(
        { email, preferred_locales: [locale], metadata: { user_id: userId, currency } },
        { idempotencyKey: `customer/${userId}/${currency}/${email}` },
      );
      return customer.id;
    },
    async setCustomerLocale(customer, locale) {
      await stripe.customers.update(
        customer,
        { preferred_locales: [locale] },
        { timeout: 2000, maxNetworkRetries: 0 },
      );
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
    async createCoupon({ offerId, percent, months }) {
      const coupon = await stripe.coupons.create(
        {
          percent_off: percent,
          duration: 'repeating',
          duration_in_months: months,
          metadata: { offer_id: offerId },
        },
        { idempotencyKey: `coupon/${offerId}` },
      );
      return coupon.id;
    },
    async startCheckout(input) {
      const { reference, key, customer, currency, methods, returnUrl } = input;
      const session = await sessions.create(
        {
          ...(input.hosted ? hosted(input.hosted) : { ui_mode: 'elements' as const, return_url: returnUrl }),
          customer,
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
                ...(input.coupon && { discounts: [{ coupon: input.coupon }] }),
                subscription_data: {
                  metadata: reference,
                  billing_mode: BILLING_MODE,
                  ...(input.trialDays && { trial_period_days: input.trialDays }),
                },
              }),
        },
        { idempotencyKey: ['checkout', Object.values(reference)[0], key].filter(Boolean).join('/') },
      );
      if (input.hosted) return { id: session.id, clientSecret: null, url: checkoutURL(session.url) };
      if (!session.client_secret) throw new Error('Missing checkout secret');
      return { id: session.id, clientSecret: session.client_secret };
    },
    async hostedURL(id, client) {
      const session = await sessions.retrieve(id);
      // Tarifwechsel können auf einem anderen Gerät fortgesetzt werden. Dann braucht es den passenden Rücksprung.
      const back = hosted(client);
      if (
        session.status !== 'open' ||
        session.ui_mode !== 'hosted_page' ||
        session.success_url !== back.success_url ||
        session.cancel_url !== back.cancel_url
      )
        return null;
      return checkoutURL(session.url);
    },
    async hostedSetup({ userId, customer, currency, type, key, client }) {
      const session = await sessions.create(
        {
          ...hosted(client),
          customer,
          mode: 'setup',
          currency: currency.toLowerCase(),
          allowed_payment_method_types: [type],
          setup_intent_data: { metadata: { user_id: userId, currency } },
          expires_at: Math.floor(Date.now() / 1000) + OPEN_SECONDS,
        },
        { idempotencyKey: `desktop-setup/${userId}/${key}` },
      );
      return checkoutURL(session.url);
    },
    async clientSecret(id) {
      const session = await sessions.retrieve(id);
      return session.status === 'open' && session.ui_mode === 'elements' ? session.client_secret : null;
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
    async subscribe({ subscriptionId, customer, stripePrice, paymentMethod, coupon, trialDays }) {
      try {
        const subscription = await stripe.subscriptions.create(
          {
            customer,
            items: [{ price: stripePrice }],
            ...(coupon && { discounts: [{ coupon }] }),
            ...(trialDays && { trial_period_days: trialDays }),
            default_payment_method: paymentMethod,
            off_session: true,
            payment_behavior: 'error_if_incomplete',
            metadata: { subscription_id: subscriptionId },
            billing_mode: BILLING_MODE,
          },
          { idempotencyKey: `subscription/${subscriptionId}` },
        );
        return subscription.id;
      } catch (err) {
        return rethrow(err);
      }
    },
    async moveRenewal(id, to) {
      await stripe.subscriptions.update(id, { trial_end: seconds(to), proration_behavior: 'none' });
    },
    async applyCoupon(id, coupon) {
      await stripe.subscriptions.update(id, { discounts: [{ coupon }] });
    },
    async setCancel(id, cancel) {
      await stripe.subscriptions.update(id, { cancel_at_period_end: cancel });
    },
    async end(id) {
      const { status } = await stripe.subscriptions.retrieve(id);
      if (status !== 'canceled') await stripe.subscriptions.cancel(id);
    },
    async previewSwitch(id, stripePrice, endDiscount) {
      const invoice = await stripe.invoices.createPreview({
        subscription: id,
        ...(endDiscount && NO_DISCOUNT),
        subscription_details: {
          items: await itemsWith(id, stripePrice),
          proration_behavior: 'always_invoice',
        },
      });
      return invoice.amount_due;
    },
    async switchNow(id, stripePrice, endDiscount) {
      const items = await itemsWith(id, stripePrice);
      await stripe.subscriptions
        .update(id, {
          items,
          ...(endDiscount && NO_DISCOUNT),
          proration_behavior: 'always_invoice',
          payment_behavior: 'error_if_incomplete',
        })
        .catch(rethrow);
    },
    async switchLater(id, stripePrice, from, endDiscount) {
      await stripe.subscriptions.update(id, {
        items: await itemsWith(id, stripePrice),
        ...(endDiscount && NO_DISCOUNT),
        proration_behavior: 'none',
        // Ein anderer Zeitraum begänne sonst sofort.
        trial_end: seconds(from),
      });
    },
    isDeferred: async (id) => (await stripe.subscriptions.retrieve(id)).status === 'trialing',
    async retryInvoice(id) {
      const { data } = await stripe.invoices.list({ subscription: id, status: 'open', limit: 1 });
      if (data[0]) await stripe.invoices.pay(data[0].id, { off_session: true }).catch(rethrow);
    },
    async startSetup({ userId, customer, currency, type, key }) {
      const setup = await stripe.setupIntents.create(
        {
          customer,
          usage: 'off_session',
          allowed_payment_method_types: [type],
          metadata: { user_id: userId, currency },
        },
        { idempotencyKey: `setup/${userId}/${key}` },
      );
      return setup.client_secret!;
    },
    async useMethod(id, method) {
      await stripe.subscriptions.update(id, { default_payment_method: method });
    },
    async removeMethod(method) {
      try {
        await stripe.paymentMethods.detach(method);
      } catch (err) {
        // Schon früher entfernt.
        if (!(err instanceof Stripe.errors.StripeInvalidRequestError)) throw err;
      }
    },
    async invoices(id) {
      const { data } = await stripe.invoices.list({ subscription: id, status: 'paid', limit: 100 });
      return data.flatMap(({ id, invoice_pdf, amount_paid, currency, status_transitions, created }) =>
        invoice_pdf
          ? {
              id,
              paidAt: new Date((status_transitions.paid_at ?? created) * 1000),
              amount: amount_paid,
              currency: currency.toUpperCase(),
              url: invoice_pdf,
            }
          : [],
      );
    },
    async registerWallets(host) {
      await stripe.paymentMethodDomains.create({ domain_name: host });
    },
  };
}
