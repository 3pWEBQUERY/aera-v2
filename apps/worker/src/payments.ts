import { stripeConnection } from '@aera/core/env';
import type { CheckoutReference, Currency, PaymentMethod, SubscriptionState } from '@aera/db/purchases';
import type { DisputeState } from '@aera/db/refunds';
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
  liveMode?: boolean;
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
  /** Creator, der damit seinen Pro-Tarif bezahlt (S-7). */
  planCreatorId?: string | null;
  state: SubscriptionState;
  method: SavedMethod | null;
}

export interface RefundState {
  stripeId: string;
  /** Unsere Zeile; fehlt bei Erstattungen aus dem Dashboard von Stripe. */
  id: string | null;
  charge: string | null;
  amount: number;
  status: 'pending' | 'succeeded' | 'failed';
}
/** Stripe lehnt die Erstattung endgültig ab. */
export class RefundRefused extends Error {}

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
  invoice(id: string): Promise<{
    subscription: string | null;
    charge: Charge | null;
    attempts: number;
    /** Fehlt, wenn Stripe die Abbuchung nicht nochmals versucht. */
    nextAttemptAt: Date | null;
  }>;
  charge(id: string): Promise<Charge>;
  /** Ohne Zahlung hinterlegte Zahlungsart. `userId` fehlt, wenn sie nicht aus dem Konto stammt. */
  setup(id: string): Promise<{ userId: string | null; currency: string; method: SavedMethod | null }>;
  /** Versucht die offene Rechnung nochmals. Ergibt false, wenn die Zahlungsart ablehnt. */
  retryInvoice(subscription: string): Promise<boolean>;
  /** Künftige Abbuchungen einer Mitgliedschaft laufen über diese Zahlungsart. */
  useMethod(subscription: string, method: string): Promise<void>;
  transfer(input: {
    transferId: string;
    amount: number;
    currency: string;
    account: string;
    /** Fehlt, wenn das Geld einer Zahlung ein zweites Mal hinausgeht. */
    charge?: string;
  }): Promise<string>;
  /** Holt einen Teil einer Überweisung zurück. `key` verhindert, dass es zweimal geschieht. */
  reverse(input: { transfer: string; amount: number; key: string }): Promise<void>;
  refund(input: { refundId: string; charge: string; amount: number }): Promise<RefundState>;
  readRefund(id: string): Promise<RefundState>;
  dispute(id: string): Promise<DisputeState & { charge: string | null }>;
  /** Verschiebt die nächste Abbuchung, ohne etwas zu verrechnen. */
  moveRenewal(id: string, to: Date): Promise<void>;
  /** Beendet eine Mitgliedschaft sofort. */
  endMembership(id: string): Promise<void>;
  /** Nur für den Mahnlauf. Überprüft bei Stripe, ob genau diese Rechnung weiter offen ist. */
  endOverdue(due: { subscription: string; invoice: string }): Promise<void>;
  /** Kündigt auf das Ende der bezahlten Zeit. */
  cancelMembership(id: string): Promise<void>;
  /** Gutschein für einige Monate einer Mitgliedschaft (B-5). */
  createCoupon(input: { offerId: string; percent: number; months: number }): Promise<string>;
  /** Der Gutschein gilt ab der nächsten Abbuchung und ersetzt einen früheren. */
  applyCoupon(id: string, coupon: string): Promise<void>;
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
    liveMode: charge.livemode,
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

const readRefund = (refund: Stripe.Refund): RefundState => ({
  stripeId: refund.id,
  id: refund.metadata?.refund_id ?? null,
  charge: idOf(refund.charge),
  amount: refund.amount,
  status:
    refund.status === 'succeeded'
      ? 'succeeded'
      : refund.status === 'failed' || refund.status === 'canceled'
        ? 'failed'
        : 'pending',
});

/** Eine Anfrage der Bank (`warning_…`) ist noch keine Rückbuchung. */
const DISPUTE: Record<string, DisputeState['status']> = {
  warning_needs_response: 'needs_response',
  warning_under_review: 'under_review',
  warning_closed: 'won',
  needs_response: 'needs_response',
  under_review: 'under_review',
  won: 'won',
  prevented: 'won',
  lost: 'lost',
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
  const charge = async (id: string) =>
    readCharge(await stripe.charges.retrieve(id, { expand: ['balance_transaction'] }));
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
        planCreatorId: subscription.metadata.plan_creator_id ?? null,
        state: {
          stripeId: subscription.id,
          status,
          periodStart: date(item.current_period_start),
          periodEnd: date(item.current_period_end),
          cancelAtPeriodEnd: subscription.cancel_at_period_end,
          canceledAt: subscription.canceled_at ? date(subscription.canceled_at) : null,
          endedAt: subscription.ended_at ? date(subscription.ended_at) : null,
          priceId: item.price.metadata.price_id ?? null,
          trialing: subscription.status === 'trialing',
        },
        method: method && typeof method === 'object' ? readMethod(method) : null,
      };
    },
    async invoice(id) {
      const invoice = await stripe.invoices.retrieve(id);
      const { data } = await stripe.invoicePayments.list({
        invoice: id,
        status: 'paid',
        // Die Belastung samt Abrechnung läge tiefer als die vier Ebenen, die Stripe auf einmal liefert.
        expand: ['data.payment.payment_intent'],
      });
      const intent = data[0]?.payment.payment_intent;
      const paid =
        intent && typeof intent === 'object' && intent.status === 'succeeded' && idOf(intent.latest_charge);
      return {
        subscription: idOf(invoice.parent?.subscription_details?.subscription),
        charge: paid ? await charge(paid) : null,
        attempts: invoice.attempt_count,
        nextAttemptAt: invoice.next_payment_attempt ? date(invoice.next_payment_attempt) : null,
      };
    },
    charge,
    async setup(id) {
      const setup = await stripe.setupIntents.retrieve(id, { expand: ['payment_method'] });
      const { user_id, currency } = setup.metadata ?? {};
      const method = setup.payment_method;
      return {
        userId: user_id ?? null,
        currency: currency ?? '',
        method:
          setup.status === 'succeeded' && method && typeof method === 'object' ? readMethod(method) : null,
      };
    },
    async retryInvoice(subscription) {
      const { data } = await stripe.invoices.list({ subscription, status: 'open', limit: 1 });
      if (!data[0]) return true;
      try {
        await stripe.invoices.pay(data[0].id, { off_session: true });
        return true;
      } catch (err) {
        if (err instanceof Stripe.errors.StripeError && err.statusCode === 402) return false;
        throw err;
      }
    },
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
          ...(charge && { source_transaction: charge }),
          metadata: { transfer_id: transferId },
        },
        { idempotencyKey: `transfer/${transferId}` },
      );
      return transfer.id;
    },
    async reverse({ transfer, amount, key }) {
      await stripe.transfers.createReversal(transfer, { amount }, { idempotencyKey: key });
    },
    async refund({ refundId, charge, amount }) {
      try {
        const refund = await stripe.refunds.create(
          { charge, amount, metadata: { refund_id: refundId } },
          { idempotencyKey: `refund/${refundId}` },
        );
        return readRefund(refund);
      } catch (err) {
        if (err instanceof Stripe.errors.StripeInvalidRequestError) {
          throw new RefundRefused(err.message, { cause: err });
        }
        throw err;
      }
    },
    readRefund: async (id) => readRefund(await stripe.refunds.retrieve(id)),
    async dispute(id) {
      const dispute = await stripe.disputes.retrieve(id);
      const status = DISPUTE[dispute.status];
      if (!status) throw new Error(`Stand «${dispute.status}» der Rückbuchung ist unbekannt`);
      const due = dispute.evidence_details.due_by;
      return {
        stripeId: dispute.id,
        charge: idOf(dispute.charge),
        amount: dispute.amount,
        reason: dispute.reason,
        status,
        withdrawn: status !== 'won' && !dispute.status.startsWith('warning_'),
        // Wie bei der Zahlung: Abgerechnet wird in der Währung des Plattformkontos.
        fee: dispute.balance_transactions.reduce(
          (sum, booked) => sum + Math.round(booked.fee / (booked.exchange_rate ?? 1)),
          0,
        ),
        evidenceDueAt: due ? date(due) : null,
      };
    },
    async moveRenewal(id, to) {
      const trial_end = Math.floor(to.getTime() / 1000);
      await stripe.subscriptions.update(id, { trial_end, proration_behavior: 'none' });
    },
    async endMembership(id) {
      const subscription = await stripe.subscriptions.retrieve(id);
      if (subscription.status !== 'canceled') await stripe.subscriptions.cancel(id);
    },
    async endOverdue({ subscription, invoice }) {
      // Beide Zustände aus einer Antwort lesen. Eine alte Mahnung darf kein neues Zahlungsproblem vorzeitig beenden.
      const current = await stripe.subscriptions.retrieve(subscription, { expand: ['latest_invoice'] });
      if (current.status !== 'past_due' && current.status !== 'unpaid') return;
      const bill = current.latest_invoice;
      if (!bill || typeof bill === 'string') throw new Error('Aktuelle Rechnung der Mitgliedschaft fehlt');
      if (bill.id !== invoice || bill.status !== 'open' || !(bill.amount_remaining > 0)) return;
      // Nach einem Verbindungsabbruch beim nächsten Lauf zuerst den Stand erneut prüfen.
      await stripe.subscriptions.cancel(subscription, {}, { maxNetworkRetries: 0 });
    },
    async cancelMembership(id) {
      await stripe.subscriptions.update(id, { cancel_at_period_end: true });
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
    async applyCoupon(id, coupon) {
      await stripe.subscriptions.update(id, { discounts: [{ coupon }] });
    },
  };
}
