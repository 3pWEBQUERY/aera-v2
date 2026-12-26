import {
  callEmails,
  rowJob,
  type PlanEmailJob,
  type CallEmailJob,
  type RequestEmailJob,
  type RowJob,
  type SessionEmailJob,
} from '@aera/core/queues';
import { includedVat, type Vat } from '@aera/core/vat';
import type { Db, DbLike, payment_methods } from '@aera/db';
import { recordAlert, type NewAlert } from '@aera/db/alerts';
import { questionNotices, type NoticeRow } from '@aera/db/forum';
import { messageNotice, type MessageNotice } from '@aera/db/inbox';
import { openDunning, wasMissed } from '@aera/db/dunning';
import { adoptMethod } from '@aera/db/memberships';
import { bookPlanDispute, bookPlanPayment, bookPlanRefund, syncPlan, type PlanChange } from '@aera/db/plans';
import {
  abandonCheckout,
  bookPayment,
  completeOrder,
  recordPayment,
  syncSubscription,
} from '@aera/db/purchases';
import { applyDispute, applyRefund } from '@aera/db/refunds';
import { z } from 'zod';
import type { Charge, MembershipState, Payments, SavedMethod } from './payments';

export interface EventDeps {
  db: Db;
  /** Fehlt, solange Stripe nicht eingerichtet ist. */
  payments: Payments | null;
  /** Bestätigung einer Zahlung per E-Mail. */
  sendReceipt(job: RowJob): Promise<unknown>;
  /** Nachricht an den Creator zu seinem Tarif. */
  sendPlanEmail(job: PlanEmailJob): Promise<unknown>;
  /** Meldet eine bezahlte Nachricht oder einen freigeschalteten Anhang an die offenen Fenster beider Seiten. */
  notifyMessage(notice: MessageNotice): Promise<unknown>;
  /** Meldet dem Creator eine neue Wunsch-Anfrage. */
  sendRequestEmail(job: RequestEmailJob): Promise<unknown>;
  /** Bestätigt beiden Seiten einen gebuchten Video-Call. */
  sendCallEmail(job: CallEmailJob): Promise<unknown>;
  /** Bestätigt beiden Seiten einen Platz in einer Gruppen-Session. */
  sendSessionEmail(job: SessionEmailJob): Promise<unknown>;
  /** Meldet eine bezahlte Frage im Forum, im Konto und per E-Mail. */
  tellCommunity(notices: NoticeRow[]): Promise<unknown>;
  /** Meldet eine bezahlte Nachricht auch per E-Mail. */
  tellMessage(job: { id: string }): Promise<unknown>;
  /** Meldet einen Stream-Alert an die offenen Quellen des Creators. */
  notifyAlert(creatorId: string, alertId: string): Promise<unknown>;
  /** MWST auf Zahlungen von Fans aus diesem Land. */
  vatFor(country: string | null): Vat | null;
}

const verifiedSession = z.object({ id: z.string(), metadata: z.object({ guardian_consent_id: z.uuid() }) });

/** Der Ausweis ist geprüft: Damit gilt die Einwilligung, der die Vertretung zuvor zugestimmt hat (ON-9). */
async function confirmGuardian(db: DbLike, object: unknown) {
  const { id, metadata } = verifiedSession.parse(object);
  const { count } = await db.guardian_consents.updateMany({
    where: {
      id: metadata.guardian_consent_id,
      identity_reference: id,
      status: 'requested',
      decided_at: { not: null },
    },
    data: { status: 'granted', identity_verified_at: new Date() },
  });
  if (count) {
    await db.login_tokens.updateMany({
      where: { guardian_consent_id: metadata.guardian_consent_id },
      data: { used_at: new Date() },
    });
  }
}

type Live = EventDeps & {
  payments: Payments;
  /** Läuft, sobald alles gespeichert ist; vorher läse der Browser noch den alten Stand. */
  after(task: () => Promise<unknown>): void;
};
/** Holt den aktuellen Stand bei Stripe und übernimmt ihn. */
type Handler = (deps: Live, tx: DbLike, id: string) => Promise<void>;

/** Was ein Stream zu dieser Zahlung zeigt. Nichts bei Verlängerungen und bei allem aus dem Postfach, denn das ist privat. */
async function alertFor(
  tx: DbLike,
  target: { orderId: string } | { subscriptionId: string },
): Promise<Pick<NewAlert, 'event' | 'message'> | null> {
  if ('subscriptionId' in target) {
    const paid = await tx.payments.count({ where: { subscription_id: target.subscriptionId } });
    return paid === 1 ? { event: 'new_member' } : null;
  }
  const item = await tx.order_items.findFirst({ where: { order_id: target.orderId } });
  if (item?.kind === 'tip') return { event: 'tip', message: item.tip_message };
  return ['post', 'product', 'course'].includes(item?.kind ?? '') ? { event: 'purchase' } : null;
}

async function saveCharge(
  deps: Live,
  tx: DbLike,
  owner: { creator_id: string; user_id: string },
  target: { orderId: string } | { subscriptionId: string },
  charge: Charge,
  invoiceId?: string,
) {
  const isNew = !(await tx.payments.count({ where: { stripe_charge_id: charge.id } }));
  const fan = await tx.users.findUniqueOrThrow({ where: { id: owner.user_id } });
  const shipment =
    'orderId' in target ? await tx.shipments.findUnique({ where: { order_id: target.orderId } }) : null;
  const vat = deps.vatFor(
    shipment ? (shipment.details as import('@aera/core/shop').Parcel).address.country : fan.country,
  );
  const payment = await recordPayment(tx, {
    creatorId: owner.creator_id,
    userId: owner.user_id,
    for: target,
    method: charge.method,
    currency: charge.currency,
    gross: charge.amount,
    tax: vat ? includedVat(charge.amount, vat.rateBps) : 0,
    vat,
    chargeId: charge.id,
    invoiceId,
    riskLevel: charge.riskLevel,
    recovered: invoiceId !== undefined && (await wasMissed(tx, invoiceId)),
    paidAt: charge.paidAt,
  });
  if (charge.costs) await bookPayment(tx, payment.id, charge.costs);
  const wish =
    isNew && 'orderId' in target
      ? await tx.wish_contributions.findUnique({
          where: { order_id: target.orderId },
          include: { wishes: { include: { creators: { select: { wishlist_settings: true } } } } },
        })
      : null;
  const alert = wish
    ? wish.wishes.creators.wishlist_settings?.stream
      ? { event: 'purchase' as const, message: '🎁 ' + wish.title }
      : null
    : isNew && (await alertFor(tx, target));
  if (alert) {
    const { creator_id, gross_minor: amount_minor, currency } = payment;
    const display_name = wish?.anonymous ? '🎁' : (fan.display_name ?? '');
    const id = await recordAlert(tx, {
      ...alert,
      creator_id,
      payment_id: payment.id,
      display_name,
      amount_minor: wish ? BigInt(wish.amount_minor) : amount_minor,
      currency,
    });
    if (id) deps.after(() => deps.notifyAlert(creator_id, id));
  }
  // Zuletzt, denn ein Auftrag lässt sich nicht zurückrollen. Findet er die Zahlung noch nicht, versucht er es nochmals.
  if (isNew) await deps.sendReceipt({ id: payment.id });
}

/** Merkt sich eine Zahlungsart als Standard ihrer Währung. Von TWINT gilt je Fan nur die neueste Ermächtigung. */
async function rememberMethod(
  tx: DbLike,
  { user_id, currency }: { user_id: string; currency: string },
  method: SavedMethod,
) {
  const known = await tx.payment_methods.findUnique({ where: { stripe_payment_method_id: method.stripeId } });
  if (known) return known;
  const older = { user_id, revoked_at: null, NOT: { stripe_payment_method_id: method.stripeId } };
  await tx.payment_methods.updateMany({ where: { ...older, currency }, data: { is_default: false } });
  if (method.type === 'twint') {
    await tx.payment_methods.updateMany({
      where: { ...older, type: 'twint' },
      data: { revoked_at: new Date() },
    });
  }
  return tx.payment_methods.create({
    data: {
      user_id,
      currency,
      type: method.type,
      wallet: method.wallet,
      stripe_payment_method_id: method.stripeId,
      brand: method.brand,
      last4: method.last4,
      exp_month: method.expMonth,
      exp_year: method.expYear,
      is_default: true,
    },
  });
}

/**
 * Hält fest, womit eine Mitgliedschaft bezahlt wird. Das Ergebnis nennt die Mitgliedschaften, die auf eine neue
 * Ermächtigung von TWINT umziehen.
 */
async function saveMethod(
  tx: DbLike,
  row: { id: string; user_id: string; currency: string },
  method: SavedMethod,
) {
  const { user_id } = row;
  const known = await rememberMethod(tx, row, method);
  await tx.subscriptions.update({ where: { id: row.id }, data: { payment_method_id: known.id } });
  return moveTwint(tx, user_id, known);
}

/** Eine neue Ermächtigung von TWINT hebt die alte auf; alle anderen Abos dieser Person ziehen darum mit um. */
async function moveTwint(tx: DbLike, user_id: string, known: payment_methods) {
  if (known.type !== 'twint' || known.revoked_at) return [];
  const old = { type: 'twint', id: { not: known.id } };
  const others = await tx.subscriptions.findMany({
    where: {
      user_id,
      ended_at: null,
      stripe_subscription_id: { not: null },
      payment_methods: old,
    },
  });
  await tx.subscriptions.updateMany({
    where: { id: { in: others.map((other) => other.id) } },
    data: { payment_method_id: known.id },
  });
  const plans = await tx.creator_plans.findMany({
    where: { creators: { owner_user_id: user_id }, ended_at: null, payment_methods: old },
  });
  await tx.creator_plans.updateMany({
    where: { id: { in: plans.map((plan) => plan.id) } },
    data: { payment_method_id: known.id },
  });
  return [...others, ...plans].map((other) => other.stripe_subscription_id!);
}

/** Pro-Tarif eines Creators (S-7). Seine Zahlungen gehören der Plattform; davon steht nur der Erlös im Kontobuch. */
async function updatePlan(deps: Live, tx: DbLike, creatorId: string, { state, method }: MembershipState) {
  const { owner_user_id: user_id } = await tx.creators.findUniqueOrThrow({ where: { id: creatorId } });
  const known =
    method && state.status !== 'canceled' && state.status !== 'incomplete'
      ? await rememberMethod(tx, { user_id, currency: 'CHF' }, method)
      : null;
  const result = await syncPlan(tx, creatorId, state, known?.id);
  if (known) {
    for (const other of await moveTwint(tx, user_id, known))
      await deps.payments.useMethod(other, known.stripe_payment_method_id);
  }
  const change: PlanChange | null | undefined = result?.change;
  if (result && change) deps.after(() => deps.sendPlanEmail({ id: result.id, change }));
}

/** Übernimmt den Stand einer Mitgliedschaft. Ergibt null, wenn sie nicht aus der Kasse stammt. */
async function updateMembership(deps: Live, tx: DbLike, stripeId: string) {
  // Zwei Ereignisse zur selben Mitgliedschaft lesen nacheinander; sonst überschriebe ein älterer Stand den neueren.
  await tx.$executeRaw`select pg_advisory_xact_lock(hashtextextended(${stripeId}, 0))`;
  const { payments } = deps;
  const membership = await payments.membership(stripeId);
  const { id, state, method, planCreatorId } = membership;
  if (planCreatorId) {
    await updatePlan(deps, tx, planCreatorId, membership);
    return null;
  }
  const row = id ? await tx.subscriptions.findUnique({ where: { id } }) : null;
  if (!row) return null;
  const { subscription } = await syncSubscription(tx, row.id, state);
  if (!method || state.status === 'canceled') return subscription;
  const moved = await saveMethod(tx, row, method);
  for (const other of moved) await payments.useMethod(other, method.stripeId);
  return subscription;
}

const syncMembership: Handler = async (deps, tx, id) => {
  await updateMembership(deps, tx, id);
};

/** Im Konto hinterlegt: Alle Mitgliedschaften dieser Währung ziehen um, offene Abbuchungen laufen nochmals. */
const finishSetup: Handler = async ({ payments }, tx, id) => {
  const { userId, currency, method } = await payments.setup(id);
  if (!userId || !method) return;
  const known = await rememberMethod(tx, { user_id: userId, currency }, method);
  if (known.revoked_at) return;
  const { memberships } = await adoptMethod(tx, known.id);
  for (const { stripeId } of memberships) await payments.useMethod(stripeId, method.stripeId);
  // Lehnt auch die neue Zahlungsart ab, bleibt die Abbuchung offen; so steht es bei der Mitgliedschaft.
  for (const { stripeId, open } of memberships) if (open) await payments.retryInvoice(stripeId);
};

const finishCheckout: Handler = async (deps, tx, id) => {
  const { reference, status, charge, subscription } = await deps.payments.checkout(id);
  if (subscription) return syncMembership(deps, tx, subscription);
  if (!reference) return;
  if (status === 'expired') return abandonCheckout(tx, reference, 'expired');
  if (!('order_id' in reference) || !charge) return;
  const order = await tx.orders.findUniqueOrThrow({ where: { id: reference.order_id } });
  if (await completeOrder(tx, order.id, charge.paidAt)) {
    const notice = await messageNotice(tx, order.id);
    if (notice) {
      deps.after(() => deps.notifyMessage(notice));
      // Wer nur einen Anhang gekauft hat, hat die Nachricht schon vor sich.
      if (await tx.paid_messages.count({ where: { order_id: order.id } }))
        deps.after(() => deps.tellMessage({ id: notice.message_id }));
    }
    const request = await tx.requests.findUnique({ where: { order_id: order.id } });
    if (request) deps.after(() => deps.sendRequestEmail({ id: request.id, event: 'new' }));
    const call = await tx.bookings.findUnique({ where: { order_id: order.id } });
    if (call?.status === 'booked')
      deps.after(() => Promise.all(callEmails(call.id, 'booked').map(deps.sendCallEmail)));
    const seat = await tx.group_seats.findUnique({ where: { order_id: order.id } });
    if (seat?.status === 'booked') {
      const job = { id: seat.session_id, seat_id: seat.id, event: 'booked' } as const;
      deps.after(() =>
        Promise.all((['fan', 'creator'] as const).map((to) => deps.sendSessionEmail({ ...job, to }))),
      );
    }
    const asked = await questionNotices(tx, order.id);
    if (asked.length) deps.after(() => deps.tellCommunity(asked));
  }
  await saveCharge(deps, tx, order, { orderId: order.id }, charge);
};

const failCheckout: Handler = async ({ payments }, tx, id) => {
  const { reference } = await payments.checkout(id);
  if (reference) await abandonCheckout(tx, reference, 'failed');
};

const payInvoice: Handler = async (deps, tx, id) => {
  const { subscription, charge } = await deps.payments.invoice(id);
  const row = subscription ? await updateMembership(deps, tx, subscription) : null;
  // Eine Rechnung über null, etwa mit einem vollen Rabatt, hat keine Belastung.
  if (row && charge) await saveCharge(deps, tx, row, { subscriptionId: row.id }, charge, id);
  else if (subscription && charge) await bookPlanPayment(tx, subscription, charge);
};

const missInvoice: Handler = async (deps, tx, id) => {
  const { subscription, ...invoice } = await deps.payments.invoice(id);
  const row = subscription ? await updateMembership(deps, tx, subscription) : null;
  // Scheitert schon die erste Zahlung, gab es nie Zugang und damit nichts zu retten.
  if (row?.status === 'past_due') await openDunning(tx, row, { id, ...invoice });
};

/** Die Abrechnung einer Zahlung kommt oft erst nach dem Kauf. Unbekannte Zahlungen bucht später die Uhr. */
const settleCharge: Handler = async ({ payments }, tx, id) => {
  const payment = await tx.payments.findUnique({ where: { stripe_charge_id: id } });
  const costs = payment && (await payments.charge(id)).costs;
  if (payment && costs) await bookPayment(tx, payment.id, costs);
};

/** Zahlung zu einer Belastung, abgerechnet; ohne Abrechnung lässt sich nichts zurückbuchen. Fremde ergeben null. */
async function bookedPayment(payments: Payments, tx: DbLike, chargeId: string | null) {
  const payment = chargeId && (await tx.payments.findUnique({ where: { stripe_charge_id: chargeId } }));
  if (!payment) return null;
  if (payment.creator_net_minor === null) {
    const { costs } = await payments.charge(payment.stripe_charge_id!);
    if (costs) await bookPayment(tx, payment.id, costs);
  }
  return payment;
}

const syncRefund: Handler = async ({ payments }, tx, id) => {
  const refund = await payments.readRefund(id);
  const payment = await bookedPayment(payments, tx, refund.charge);
  if (!payment) return bookPlanRefund(tx, refund);
  await tx.$queryRaw`select id from payments where id = ${payment.id}::uuid for update`;
  let row = await tx.refunds.findFirst({
    where: refund.id ? { id: refund.id } : { stripe_refund_id: refund.stripeId },
  });
  // Im Dashboard von Stripe ausgelöst.
  row ??= await tx.refunds.create({
    data: {
      creator_id: payment.creator_id,
      payment_id: payment.id,
      amount_minor: refund.amount,
      reason: 'requested',
      stripe_refund_id: refund.stripeId,
    },
  });
  const ended = await applyRefund(tx, row.id, refund);
  if (ended) await payments.endMembership(ended);
};

const syncDispute: Handler = async ({ payments }, tx, id) => {
  const dispute = await payments.dispute(id);
  const payment = await bookedPayment(payments, tx, dispute.charge);
  if (!payment) return bookPlanDispute(tx, dispute);
  const ended = await applyDispute(tx, payment.id, dispute);
  if (ended) await payments.endMembership(ended);
};

const handlers: Record<string, Handler> = {
  'checkout.session.completed': finishCheckout,
  'checkout.session.async_payment_succeeded': finishCheckout,
  'checkout.session.expired': finishCheckout,
  'checkout.session.async_payment_failed': failCheckout,
  'customer.subscription.created': syncMembership,
  'customer.subscription.updated': syncMembership,
  'customer.subscription.deleted': syncMembership,
  'setup_intent.succeeded': finishSetup,
  'invoice.paid': payInvoice,
  'invoice.payment_failed': missInvoice,
  'charge.updated': settleCharge,
  'refund.created': syncRefund,
  'refund.updated': syncRefund,
  'refund.failed': syncRefund,
  'charge.dispute.created': syncDispute,
  'charge.dispute.updated': syncDispute,
  'charge.dispute.closed': syncDispute,
  // Kommen die Buchungen nach dem Entscheid, fehlt sonst deren Gebühr.
  'charge.dispute.funds_withdrawn': syncDispute,
  'charge.dispute.funds_reinstated': syncDispute,
};

const envelope = z.object({ data: z.object({ object: z.looseObject({ id: z.string() }) }) });

async function handle(deps: EventDeps & Pick<Live, 'after'>, tx: DbLike, type: string, payload: unknown) {
  if (type === 'identity.verification_session.verified') {
    return confirmGuardian(tx, envelope.parse(payload).data.object);
  }
  const handler = handlers[type];
  if (!handler) return;
  if (!deps.payments) throw new Error('STRIPE_SECRET_KEY fehlt, das Ereignis bleibt liegen');
  await handler({ ...deps, payments: deps.payments }, tx, envelope.parse(payload).data.object.id);
}

/** Verarbeitet ein gespeichertes Ereignis genau einmal. */
export async function processStripeEvent(deps: EventDeps, data: unknown) {
  const { db } = deps;
  const { id } = rowJob.parse(data);
  const later: (() => Promise<unknown>)[] = [];
  try {
    await db.$transaction(
      async (tx) => {
        const [event] = await tx.$queryRaw<{ type: string; payload: unknown; status: string }[]>`
          select type, payload, status from webhook_events where id = ${id}::uuid for update`;
        if (!event || event.status === 'processed') return;
        await handle({ ...deps, after: (task) => later.push(task) }, tx, event.type, event.payload);
        await tx.webhook_events.update({
          where: { id },
          data: {
            status: 'processed',
            processed_at: new Date(),
            attempts: { increment: 1 },
            last_error: null,
          },
        });
      },
      // Die Zeit reicht für mehrere Anfragen an Stripe.
      { timeout: 60_000 },
    );
  } catch (err) {
    await db.webhook_events.update({
      where: { id },
      data: { status: 'failed', attempts: { increment: 1 }, last_error: String(err).slice(0, 500) },
    });
    throw err;
  }
  // Geht eine Meldung verloren, sieht man die Änderung beim nächsten Laden.
  await Promise.allSettled(later.map((task) => task()));
}

/** Ereignisse, deren Versuche aufgebraucht sind, etwa weil Stripe eine Weile nicht erreichbar war. */
export const stuckEvents = (db: Db) =>
  db.webhook_events.findMany({
    where: {
      provider: 'stripe',
      status: { not: 'processed' },
      received_at: { lt: new Date(Date.now() - 10 * 60_000), gt: new Date(Date.now() - 3 * 24 * 3600_000) },
    },
    select: { id: true },
    orderBy: { received_at: 'asc' },
    take: 100,
  });
