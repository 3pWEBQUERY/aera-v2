import { stripeConnection } from '@aera/core/env';
import type { CheckoutReference, Currency, PaymentMethod, SubscriptionState } from '@aera/db/purchases';
import Stripe from 'stripe';

export interface SavedMethod {
  stripeId: string;
  type: 'card' | 'twint' | 'sepa_debit';
  wallet: 'apple_pay' | 'google_pay' | null;
  brand: string | null;
  last4: string | null;
  expMonth: number | null;
  expYear: number | null;
}
export interface Charge {
  id: string;
  method: PaymentMethod;
  currency: Currency;
  amount: number;
  riskLevel?: 'normal' | 'elevated' | 'highest';
  paidAt: Date;
  /** Fehlt, bis Stripe die Zahlung abgerechnet hat. */
  costs: { processingFee: number; settlementCurrency: string; settlementRate: number } | null;
}
export interface MembershipState {
  /** Unsere Zeile; fehlt bei Mitgliedschaften, die nicht aus der Kasse stammen. */
  id: string | null;
  state: SubscriptionState;
  method: SavedMethod | null;
}

/** Was der Worker bei Stripe liest und auslöst. Ein Ereignis nennt nur, worum es geht; der Stand kommt immer frisch. */
export interface Payments {
  checkout(id: string): Promise<{
    reference: CheckoutReference | null;
    status: 'open' | 'complete' | 'expired';
    /** Eingegangene Zahlung eines Einzelkaufs. */
    charge: Charge | null;
    subscription: string | null;
  }>;
  membership(id: string): Promise<MembershipState>;
  invoice(id: string): Promise<{ subscription: string | null; charge: Charge | null }>;
  charge(id: string): Promise<Charge>;
  /** Künftige Abbuchungen einer Mitgliedschaft laufen über diese Zahlungsart. */
  useMethod(subscription: string, method: string): Promise<void>;
  transfer(input: {
    transferId: string;
    amount: number;
    currency: string;
    account: string;
    charge: string;
  }): Promise<string>;
}

const date = (seconds: number) => new Date(seconds * 1000);
const idOf = (value: string | { id: string } | null | undefined) =>
  typeof value === 'string' ? value : (value?.id ?? null);

/** Eine Karte aus Apple Pay oder Google Pay. */
const readWallet = (card: { wallet?: { type: string } | null } | null | undefined) =>
  (['apple_pay', 'google_pay'] as const).find((wallet) => wallet === card?.wallet?.type);

function readCharge(charge: Stripe.Charge): Charge {
  const details = charge.payment_method_details;
  const method =
    (['twint', 'sepa_debit'] as const).find((type) => type === details?.type) ??
    readWallet(details?.card) ??
    'card';
  const booked = charge.balance_transaction;
  // Stripe rechnet in der Währung des Plattformkontos ab; die Zahlungsgebühr halten wir in der Währung des Fans fest.
  const rate = booked && typeof booked === 'object' ? (booked.exchange_rate ?? 1) : 1;
  return {
    id: charge.id,
    method,
    currency: charge.currency.toUpperCase() as Currency,
    amount: charge.amount,
    riskLevel: (['normal', 'elevated', 'highest'] as const).find((l) => l === charge.outcome?.risk_level),
    paidAt: date(charge.created),
    costs:
      booked && typeof booked === 'object'
        ? {
            processingFee: Math.round(booked.fee / rate),
            settlementCurrency: booked.currency.toUpperCase(),
            settlementRate: rate,
          }
        : null,
  };
}

function readMethod(method: Stripe.PaymentMethod): SavedMethod | null {
  const { card, sepa_debit } = method;
  const type = (['card', 'twint', 'sepa_debit'] as const).find((known) => known === method.type);
  if (!type) return null;
  return {
    stripeId: method.id,
    type,
    wallet: readWallet(card) ?? null,
    brand: card?.brand ?? null,
    last4: card?.last4 ?? sepa_debit?.last4 ?? null,
    expMonth: card?.exp_month ?? null,
    expYear: card?.exp_year ?? null,
  };
}

const STATUS: Record<string, SubscriptionState['status']> = {
  incomplete: 'incomplete',
  incomplete_expired: 'canceled',
  trialing: 'active',
  active: 'active',
  past_due: 'past_due',
  unpaid: 'past_due',
  canceled: 'canceled',
};

export function createPayments(env: {
  STRIPE_SECRET_KEY?: string;
  STRIPE_API_URL?: string;
}): Payments | null {
  if (!env.STRIPE_SECRET_KEY) return null;
  const stripe = new Stripe(env.STRIPE_SECRET_KEY, {
    ...stripeConnection(env),
    timeout: 10_000,
    maxNetworkRetries: 1,
  });
  const latest = 'latest_charge.balance_transaction';
  const chargeOf = (intent: string | Stripe.PaymentIntent | null | undefined) =>
    intent && typeof intent === 'object' && intent.status === 'succeeded' && intent.latest_charge
      ? readCharge(intent.latest_charge as Stripe.Charge)
      : null;
  return {
    async checkout(id) {
      const session = await stripe.checkout.sessions.retrieve(id, { expand: [`payment_intent.${latest}`] });
      const { order_id, subscription_id } = session.metadata ?? {};
      return {
        reference: order_id ? { order_id } : subscription_id ? { subscription_id } : null,
        status: session.status as 'open' | 'complete' | 'expired',
        charge: session.payment_status === 'paid' ? chargeOf(session.payment_intent) : null,
        subscription: idOf(session.subscription),
      };
    },
    async membership(id) {
      const subscription = await stripe.subscriptions.retrieve(id, { expand: ['default_payment_method'] });
      const status = STATUS[subscription.status];
      const item = subscription.items.data[0];
      if (!status || !item)
        throw new Error(`Stand «${subscription.status}» der Mitgliedschaft ist unbekannt`);
      const method = subscription.default_payment_method;
      return {
        id: subscription.metadata.subscription_id ?? null,
        state: {
          stripeId: subscription.id,
          status,
          periodStart: date(item.current_period_start),
          periodEnd: date(item.current_period_end),
          cancelAtPeriodEnd: subscription.cancel_at_period_end,
          canceledAt: subscription.canceled_at ? date(subscription.canceled_at) : null,
          endedAt: subscription.ended_at ? date(subscription.ended_at) : null,
        },
        method: method && typeof method === 'object' ? readMethod(method) : null,
      };
    },
    async invoice(id) {
      const invoice = await stripe.invoices.retrieve(id);
      const { data } = await stripe.invoicePayments.list({
        invoice: id,
        status: 'paid',
        expand: [`data.payment.payment_intent.${latest}`],
      });
      return {
        subscription: idOf(invoice.parent?.subscription_details?.subscription),
        charge: chargeOf(data[0]?.payment.payment_intent),
      };
    },
    charge: async (id) => readCharge(await stripe.charges.retrieve(id, { expand: ['balance_transaction'] })),
    async useMethod(subscription, method) {
      await stripe.subscriptions.update(subscription, { default_payment_method: method });
    },
    async transfer({ transferId, amount, currency, account, charge }) {
      const transfer = await stripe.transfers.create(
        {
          amount,
          currency: currency.toLowerCase(),
          destination: account,
          // Bindet die Überweisung an die Zahlung: Sie wartet, bis deren Geld verfügbar ist.
          source_transaction: charge,
          metadata: { transfer_id: transferId },
        },
        { idempotencyKey: `transfer/${transferId}` },
      );
      return transfer.id;
    },
  };
}
