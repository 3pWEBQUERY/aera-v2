import { settleSeat, settleMemberSeat } from './football';
import type { Parcel } from '@aera/core/shop';
import { WISH_BPS } from '@aera/core/goals';
import { splitPayment } from '@aera/core/fees';
import { giftLabel } from '@aera/core/gifts';
import { passLabel } from '@aera/core/passes';
import { PAGE_LOCALES, storedLocale, type PageLocale } from '@aera/core/translation';
import type { Vat } from '@aera/core/vat';
import { draftBooking, openBooking, type BookingDraft } from './bookings';
import { draftQuestion, openQuestion, type QuestionDraft } from './forum';
import { giftCode, giftName } from './gifts';
import { draftSeat, openSeat } from './group-sessions';
import { triggerAutomations, triggerMembership } from './automations';
import { deliverPaidMessage, draftPaidMessage } from './inbox';
import type { DbLike, orders, payments, prices, Prisma, subscriptions } from './index';
import { planAt } from './plans';
import { alignCredit } from './credits';
import { planReward } from './fan-referrals';
import { bookReferralShare } from './referrals';
import { assignLicenseKey } from './license-keys';
import { bundleValues, splitSale } from './splits';
import { draftRequest, openRequest, type RequestDraft } from './requests';

/*
 * Bestellung, Freischaltung und Buchung an einer Stelle. API und Worker rufen diese Funktionen in ihrer Transaktion auf;
 * was nach einem Kauf sonst noch geschieht (Lizenzschlüssel, bezahlte Nachricht, Stream-Alert), hängt an `completeOrder`
 * und `syncSubscription`. Jede Funktion darf mehrmals mit denselben Angaben laufen.
 */

const HOUR = 3600 * 1000;
const DAY = 24 * HOUR;
/** So lange bleibt der Zugang nach einer gescheiterten Abbuchung bestehen (AN-5). */
export const GRACE_MS = 7 * DAY;
/** So lange gilt ein Creator nach der ersten Zahlung als neu; bis dahin folgt die Überweisung verzögert (AN-9). */
const NEW_CREATOR_MS = 90 * DAY;

export type Currency = 'CHF' | 'EUR' | 'USD';
/** Eine Position der Bestellung. `amount` steht in der kleinsten Einheit der Währung. */
export type OrderLine = { amount: number; priceId?: string } & (
  | { kind: 'post'; postId: string; accessHours?: number }
  | { kind: 'product'; productId: string; parcel?: Parcel }
  | { kind: 'course'; courseId: string }
  /** `productIds` und `courseIds`: was im Moment des Kaufs im Bundle steckt. `partners`: Anteile bei einem gemeinsamen Bundle (P-2). */
  | {
      kind: 'bundle';
      bundleId: string;
      productIds: string[];
      courseIds: string[];
      partners?: Record<string, number>;
    }
  /** `accessHours`: Dauer des Zeitpasses. */
  | { kind: 'pass'; passId: string; accessHours: number }
  | {
      kind: 'wish';
      contribution: {
        wish_id: string;
        title: string;
        thanks: string;
        amount_minor: number;
        fee_minor: number;
        anonymous: boolean;
        message: string;
      };
    }
  | { kind: 'tip'; message?: string }
  | { kind: 'paid_message'; seal: string; verified?: { id: string; key_id: string }; replyDays: number }
  | { kind: 'message_unlock'; messageUnlockId: string }
  | ({ kind: 'request' } & RequestDraft)
  | ({ kind: 'booking' } & BookingDraft)
  | { kind: 'group_session'; sessionId: string }
  | ({ kind: 'question' } & QuestionDraft)
  | {
      /** Eine Stufe für einige Monate oder ein Beitrag. */
      kind: 'gift';
      tierId?: string;
      months?: number;
      postId?: string;
      accessHours?: number;
      senderName?: string;
      recipientEmail?: string;
      message?: string;
    }
);

export async function createOrder(
  tx: DbLike,
  order: {
    creatorId: string;
    userId: string;
    currency: Currency;
    line: OrderLine;
    checkoutTokenHash: Uint8Array<ArrayBuffer>;
    withdrawalWaiverAt: Date | null;
    /** Rabatt, auf Wunsch aus einem Code; `line.amount` ist schon der Betrag danach. */
    discount?: { promoCodeId?: string; amount: number };
    /** Herkunft des Kaufs (W-3). */
    trackingLinkId?: string;
    /** Fan, der den Creator empfohlen hat (W-4). */
    fanReferralLinkId?: string;
    /** So viel bezahlt das Guthaben (W-4). */
    credit?: number;
    utm?: Prisma.InputJsonObject;
  },
) {
  const { creatorId: creator_id, line } = order;
  const parcel = line.kind === 'product' ? line.parcel : undefined;
  const row = await tx.orders.create({
    data: {
      creator_id,
      user_id: order.userId,
      currency: order.currency,
      total_minor: line.amount - (order.credit ?? 0),
      credit_minor: order.credit ?? 0,
      promo_code_id: order.discount?.promoCodeId,
      discount_minor: order.discount?.amount,
      checkout_token_hash: order.checkoutTokenHash,
      withdrawal_waiver_at: order.withdrawalWaiverAt,
      tracking_link_id: order.trackingLinkId,
      fan_referral_link_id: order.fanReferralLinkId,
      utm: order.utm,
      wish_contributions: line.kind === 'wish' ? { create: line.contribution } : undefined,
      order_items: {
        create: parcel
          ? parcel.lines.map((l) => ({ kind: 'product', product_id: l.product, amount_minor: l.amount }))
          : {
              kind: line.kind,
              amount_minor: line.amount,
              price_id: line.priceId,
              access_hours: 'accessHours' in line ? line.accessHours : undefined,
              post_id: line.kind === 'post' ? line.postId : undefined,
              product_id: line.kind === 'product' ? line.productId : undefined,
              message_unlock_id: line.kind === 'message_unlock' ? line.messageUnlockId : undefined,
              bundle_id: line.kind === 'bundle' ? line.bundleId : undefined,
              bundle_product_ids: line.kind === 'bundle' ? line.productIds : undefined,
              bundle_values:
                line.kind === 'bundle'
                  ? await bundleValues(tx, [...line.productIds, ...line.courseIds], order.currency)
                  : undefined,
              bundle_course_ids: line.kind === 'bundle' ? line.courseIds : undefined,
              course_id: line.kind === 'course' ? line.courseId : undefined,
              bundle_shares: line.kind === 'bundle' ? line.partners : undefined,
              pass_id: line.kind === 'pass' ? line.passId : undefined,
              tip_message: line.kind === 'tip' ? line.message : undefined,
              gifts:
                line.kind === 'gift'
                  ? {
                      create: {
                        creator_id,
                        tier_id: line.tierId,
                        post_id: line.postId,
                        months: line.months,
                        code: giftCode(),
                        sender_name: line.senderName,
                        recipient_email: line.recipientEmail,
                        message: line.message,
                      },
                    }
                  : undefined,
            },
      },
    },
  });
  if (parcel) {
    const counts = new Map<string, { variant: string; product_id: string; quantity: number }>();
    for (const l of parcel.lines) {
      if (!l.variant) continue;
      const key = l.product + l.variant;
      counts.set(key, {
        product_id: l.product,
        variant: l.variant,
        quantity: l.qty + (counts.get(key)?.quantity ?? 0),
      });
    }
    await tx.shipments.create({
      data: {
        creator_id,
        order_id: row.id,
        details: parcel,
        postage: parcel.postage,
        shop_lines: { create: [...counts.values()] },
      },
    });
  }
  if (line.kind === 'paid_message') await draftPaidMessage(tx, row, line);
  if (line.kind === 'request') await draftRequest(tx, row, line);
  if (line.kind === 'booking') await draftBooking(tx, row, line);
  if (line.kind === 'group_session') await draftSeat(tx, row, line.sessionId);
  if (line.kind === 'question') await draftQuestion(tx, row, line);
  if (order.credit) await alignCredit(tx, row.id);
  return row;
}

/** Welche Zeile zu einer Zahlung gehört; Stripe trägt diese Angabe in jedem Ereignis. */
export type CheckoutReference = { order_id: string } | { subscription_id: string };

/** Schliesst einen Kauf, der nie bezahlt wurde; eingesetztes Guthaben kommt zurück. Ein bezahlter bleibt, wie er ist. */
export async function abandonCheckout(
  tx: DbLike,
  reference: CheckoutReference,
  status: 'expired' | 'failed',
) {
  if ('order_id' in reference) {
    // Stand und Guthaben in einer Anweisung, denn manche rufen diese Funktion ohne Transaktion auf.
    await tx.$executeRaw`
      with closed as (
        update orders set status = ${status} where id = ${reference.order_id}::uuid and status = 'pending' returning *
      )
      insert into credits (creator_id, user_id, currency, order_id, amount_minor, reason)
      select creator_id, user_id, currency, id, credit_minor, 'returned' from closed where credit_minor > 0`;
    await tx.fm_seats.updateMany({
      where: { order_id: reference.order_id, status: 'reserved', orders: { status } },
      data: { slot: null, status: 'cancelled' },
    });
  } else {
    await tx.subscriptions.updateMany({
      where: { id: reference.subscription_id, status: 'incomplete' },
      data: { status: 'canceled', ended_at: new Date() },
    });
    await tx.fm_seats.updateMany({
      where: {
        subscription_id: reference.subscription_id,
        subscriptions: { status: 'canceled' },
        status: 'reserved',
      },
      data: { slot: null, status: 'cancelled' },
    });
  }
}

/** Kauf und Abo machen zum Follower, ohne Zustimmung zu E-Mails. */
const follow = (tx: DbLike, creator_id: string, user_id: string) =>
  tx.follows.upsert({
    where: { creator_id_user_id: { creator_id, user_id } },
    create: { creator_id, user_id, source: 'checkout' },
    update: { unfollowed_at: null },
  });

/** Ab wann ein neuer Zeitpass zählt: gleich, oder wenn der laufende endet. */
async function passStart(tx: DbLike, order: Pick<orders, 'creator_id' | 'user_id'>, paidAt: Date) {
  const { _max } = await tx.entitlements.aggregate({
    where: {
      creator_id: order.creator_id,
      user_id: order.user_id,
      resource_type: 'pass',
      revoked_at: null,
      ends_at: { gt: paidAt },
    },
    _max: { ends_at: true },
  });
  return _max.ends_at ?? paidAt;
}

/**
 * Die Zahlung ist eingegangen: Bestellung abschliessen und freischalten. Ergibt null, wenn das schon geschehen ist.
 * `failed` und `expired` sind kein Hindernis, denn das Geld ist da.
 */
export async function completeOrder(tx: DbLike, orderId: string, paidAt: Date): Promise<orders | null> {
  const { count } = await tx.orders.updateMany({
    where: { id: orderId, status: { in: ['pending', 'failed', 'expired'] } },
    data: { status: 'paid', paid_at: paidAt },
  });
  if (!count) return null;
  const order = await tx.orders.findUniqueOrThrow({
    where: { id: orderId },
    include: { order_items: true, shipments: true },
  });
  if (order.shipments) {
    await tx.shop_mail.createMany({
      data: [{ order_id: order.id, event: 'seller' }],
      skipDuplicates: true,
    });
  }
  // War der Kauf schon abgelaufen, ist das Guthaben zurück und muss nochmals weg.
  await alignCredit(tx, order.id);
  const products = order.order_items.flatMap((item) =>
    [...item.bundle_product_ids, ...(item.product_id ? [item.product_id] : [])].map((id) => ({ item, id })),
  );
  const courses = order.order_items.flatMap((item) => [
    ...item.bundle_course_ids,
    ...(item.course_id ? [item.course_id] : []),
  ]);
  const access: Pick<
    Prisma.entitlementsCreateManyInput,
    'resource_type' | 'resource_id' | 'starts_at' | 'ends_at' | 'creator_id'
  >[] = courses.map((id) => ({
    resource_type: 'course',
    resource_id: id,
    creator_id: order.creator_id,
  }));
  // In einem gemeinsamen Bundle gehört jedes Produkt der Seite, die es anbietet (P-2).
  const sold = await tx.products.findMany({ where: { id: { in: products.map(({ id }) => id) } } });
  for (const { id, creator_id } of sold.filter((row) => !row.goods))
    access.push({ resource_type: 'product', resource_id: id, creator_id });
  for (const item of order.order_items) {
    const resource_id = item.post_id ?? item.message_unlock_id ?? item.pass_id;
    if (!resource_id) continue;
    // Miete und Zeitpass laufen ab der Zahlung (V-12, E-8), ein zweiter Zeitpass erst nach dem ersten.
    const starts = item.kind === 'pass' ? await passStart(tx, order, paidAt) : paidAt;
    access.push({
      creator_id: order.creator_id,
      resource_type: item.kind,
      resource_id,
      ...(item.kind === 'pass' && { starts_at: starts }),
      ends_at: item.access_hours ? new Date(starts.getTime() + item.access_hours * HOUR) : null,
    });
  }
  if (access.length) {
    await tx.entitlements.createMany({
      data: access.map((item) => ({
        ...item,
        user_id: order.user_id,
        source_type: 'order',
        source_id: order.id,
      })),
    });
    for (const id of new Set([order.creator_id, ...access.map((item) => item.creator_id)]))
      await follow(tx, id, order.user_id);
  }
  if (products.length) await settleSeat(tx, orderId, paidAt);
  if (order.order_items.some((item) => item.kind === 'paid_message')) await deliverPaidMessage(tx, order.id);
  if (order.order_items.some((item) => item.kind === 'request')) await openRequest(tx, order.id, paidAt);
  if (order.order_items.some((item) => item.kind === 'booking')) await openBooking(tx, order.id, paidAt);
  if (order.order_items.some((item) => item.kind === 'group_session')) await openSeat(tx, order.id, paidAt);
  if (order.order_items.some((item) => item.kind === 'question')) await openQuestion(tx, order, paidAt);
  const licensed = sold.filter((product) => product.kind === 'license_key');
  // Immer in derselben Reihenfolge, damit sich zwei Käufe nicht gegenseitig sperren.
  for (const { id } of licensed.sort((a, b) => (a.id < b.id ? -1 : 1)))
    // Ist der letzte Schlüssel während der Zahlung weggegangen, wartet der Kauf auf Nachschub.
    for (const { item } of products.filter((product) => product.id === id))
      await assignLicenseKey(tx, id, item.id);
  const item_ids = [
    ...products.map(({ id }) => id),
    ...courses,
    ...order.order_items.flatMap((item) => item.post_id ?? []),
  ];
  const trigger =
    item_ids.length || order.order_items.some((item) => item.kind === 'pass')
      ? 'purchased'
      : order.order_items.some((item) => item.kind === 'tip')
        ? 'tipped'
        : null;
  if (trigger) {
    const { creator_id: seller, user_id } = order;
    // Auch die Regeln der Partner gelten, denn sie haben eigene Produkte verkauft.
    for (const creator_id of new Set([seller, ...sold.map((product) => product.creator_id)]))
      await triggerAutomations(tx, {
        creator_id,
        user_id,
        trigger,
        source_key: order.id,
        data: { item_ids },
      });
  }
  return order;
}

/** Stand einer Mitgliedschaft bei Stripe, in unserer Sprache. */
export interface SubscriptionState {
  stripeId: string;
  status: 'incomplete' | 'active' | 'past_due' | 'canceled';
  periodStart: Date;
  periodEnd: Date;
  cancelAtPeriodEnd: boolean;
  canceledAt: Date | null;
  endedAt: Date | null;
  /** Unser Preis, auf dem Stripe die nächste Rechnung stellt. */
  priceId?: string | null;
  /** Bis zum Ende der Zeit kostet sie nichts: in der Probezeit, nach einer Pause oder einem Wechsel auf später. */
  trialing?: boolean;
}

const monthly = (price: { amount_minor: bigint; billing_interval: string }) =>
  Math.round(Number(price.amount_minor) / (price.billing_interval === 'year' ? 12 : 1));

/** Eine Probezeit zählt erst zum wiederkehrenden Umsatz, wenn sie in eine bezahlte Mitgliedschaft übergeht (E-10). */
export const inTrial = (row: Pick<subscriptions, 'trial_ends_at' | 'trial_converted_at'>) =>
  row.trial_ends_at !== null && row.trial_converted_at === null;

/** Was sich zwischen zwei Ständen ereignet hat (Tabelle `subscription_events`). */
function changes(before: subscriptions, now: SubscriptionState): string[] {
  const from = before.status;
  if (now.status === 'incomplete') return [];
  if (now.status === 'canceled') return from === 'canceled' || from === 'incomplete' ? [] : ['canceled'];
  // Auch nach einem abgebrochenen Beginn, wenn Stripe die Mitgliedschaft doch angelegt hat.
  if (from === 'incomplete' || !before.current_period_start) return ['started'];
  const events: string[] = [];
  if (now.status === 'past_due' && from === 'active') events.push('payment_failed');
  const converted = inTrial(before) && now.status === 'active' && !now.trialing;
  if (converted) events.push('trial_converted');
  if (now.status === 'active' && from === 'past_due') events.push('payment_recovered');
  else if (
    !converted &&
    now.status === 'active' &&
    before.current_period_end &&
    now.periodEnd > before.current_period_end
  )
    events.push('renewed');
  if (now.cancelAtPeriodEnd !== before.cancel_at_period_end)
    events.push(now.cancelAtPeriodEnd ? 'cancel_scheduled' : 'cancel_reverted');
  return events;
}

/** Wie sich ein Wechsel in den Auswertungen nennt: nach dem Wert je Monat, bei gleicher Stufe nach dem Zeitraum. */
function changeType(from: prices, to: prices) {
  if (from.tier_id === to.tier_id && from.billing_interval !== to.billing_interval) return 'interval_changed';
  return monthly(to) > monthly(from) ? 'upgraded' : 'downgraded';
}

/** Stellt die Mitgliedschaft auf einen anderen Preis um, samt Stufe. Der Zugang folgt mit `alignAccess`. */
export async function applyPrice(tx: DbLike, subscriptionId: string, priceId: string) {
  const row = await tx.subscriptions.findUniqueOrThrow({
    where: { id: subscriptionId },
    include: { prices_subscriptions_creator_id_price_idToprices: true },
  });
  const from = row.prices_subscriptions_creator_id_price_idToprices;
  const to = await tx.prices.findUniqueOrThrow({ where: { id: priceId } });
  await tx.subscriptions.update({
    where: { id: row.id },
    data: { tier_id: to.tier_id!, price_id: to.id, pending_tier_id: null, pending_price_id: null },
  });
  if (from.id === to.id) return;
  await tx.subscription_events.create({
    data: {
      creator_id: row.creator_id,
      subscription_id: row.id,
      type: changeType(from, to),
      mrr_delta_minor: inTrial(row) ? 0 : monthly(to) - monthly(from),
    },
  });
}

/**
 * Richtet den Zugang nach der Mitgliedschaft. Er reicht bis zum Ende der bezahlten Zeit plus Karenz; nach einer
 * gescheiterten Abbuchung beginnt die Karenz mit der neuen, unbezahlten Zeit. In einer Pause ruht er (AN-4).
 */
export async function alignAccess(tx: DbLike, row: subscriptions) {
  const source = { source_type: 'subscription', source_id: row.id, resource_type: 'tier' };
  const paidUntil = row.status === 'past_due' ? row.current_period_start : row.current_period_end;
  const ends_at = new Date((paidUntil?.getTime() ?? 0) + (row.cancel_at_period_end ? 0 : GRACE_MS));
  // Kommt ein Ereignis sehr spät, ist die Zeit schon um.
  const live = ['active', 'past_due'].includes(row.status) && ends_at > new Date();
  // Endet die Mitgliedschaft oder wechselt die Stufe, endet der bisherige Zugang.
  await tx.entitlements.updateMany({
    where: { ...source, revoked_at: null, ...(live && { resource_id: { not: row.tier_id } }) },
    data: { revoked_at: new Date(), revoke_reason: 'ended' },
  });
  if (!live) return;
  const { count } = await tx.entitlements.updateMany({
    where: { ...source, resource_id: row.tier_id, revoked_at: null },
    data: { ends_at },
  });
  if (!count) {
    await tx.entitlements.create({
      data: {
        ...source,
        resource_id: row.tier_id,
        user_id: row.user_id,
        creator_id: row.creator_id,
        ends_at,
      },
    });
  }
}

/** Löst den Wechselrabatt ein und hält fest, dass jemand aus dem Patreon-Import hier dabei ist (W-1). */
async function finishInvite(tx: DbLike, { id, creator_id, user_id }: subscriptions) {
  await tx.offers.updateMany({
    where: { redeemed_subscription_id: id, redeemed_at: null },
    data: { redeemed_at: new Date() },
  });
  const { email } = await tx.users.findUniqueOrThrow({ where: { id: user_id } });
  await tx.import_members.updateMany({
    where: {
      creator_id,
      joined_subscription_id: null,
      // Wer sich hier mit einer anderen Adresse anmeldet, ist am eingelösten Rabatt zu erkennen.
      OR: [{ offers: { redeemed_subscription_id: id } }, ...(email ? [{ email }] : [])],
    },
    data: { joined_subscription_id: id },
  });
}

/** Übernimmt den Stand einer Mitgliedschaft von Stripe und richtet den Zugang danach. */
export async function syncSubscription(tx: DbLike, subscriptionId: string, now: SubscriptionState) {
  await tx.$queryRaw`select id from subscriptions where id = ${subscriptionId}::uuid for update`;
  const before = await tx.subscriptions.findUniqueOrThrow({ where: { id: subscriptionId } });
  const events = changes(before, now);
  // Ein Wechsel auf später gilt ab der neuen Zeit. Einen unbekannten Preis hat Stripe schon, wir noch nicht.
  const renewed = before.current_period_end && now.periodEnd > before.current_period_end;
  const price =
    before.pending_price_id && renewed
      ? before.pending_price_id
      : now.priceId && ![before.price_id, before.pending_price_id].includes(now.priceId)
        ? now.priceId
        : null;
  if (price) await applyPrice(tx, subscriptionId, price);
  // Von einer Pause weiss Stripe nichts; dort ist nur die nächste Abbuchung verschoben.
  const paused = before.status === 'paused' && now.status !== 'canceled';
  const begins = events.includes('started') && now.trialing;
  const trial = begins || inTrial(before);
  const subscription = await tx.subscriptions.update({
    where: { id: subscriptionId },
    data: {
      stripe_subscription_id: now.stripeId,
      status: paused ? 'paused' : now.status,
      current_period_start: now.periodStart,
      current_period_end: now.periodEnd,
      cancel_at_period_end: now.cancelAtPeriodEnd,
      canceled_at: now.canceledAt,
      ended_at: now.endedAt,
      ...(trial && now.trialing && { trial_ends_at: now.periodEnd }),
      ...(events.includes('trial_converted') && { trial_converted_at: new Date() }),
    },
    include: { prices_subscriptions_creator_id_price_idToprices: true },
  });
  const { creator_id, user_id } = subscription;
  const value = monthly(subscription.prices_subscriptions_creator_id_price_idToprices);
  if (events.length) {
    await tx.subscription_events.createMany({
      data: events.map((type) => ({
        creator_id,
        subscription_id: subscription.id,
        type,
        mrr_delta_minor:
          type === 'trial_converted' || (type === 'started' && !trial)
            ? value
            : type === 'canceled' && !trial
              ? -value
              : 0,
      })),
    });
  }
  await alignAccess(tx, subscription);
  if (subscription.status === 'active') await settleMemberSeat(tx, subscription.id);
  if (subscription.status === 'canceled')
    await tx.fm_seats.updateMany({
      where: { subscription_id: subscription.id, status: 'reserved' },
      data: { slot: null, status: 'cancelled' },
    });
  // Bezahlt oder beendet: So oder so ist nichts mehr zu retten.
  if (now.status === 'active' || now.status === 'canceled') {
    await tx.dunning_cases.updateMany({
      where: { subscription_id: subscriptionId, status: 'open' },
      data: { status: now.status === 'active' ? 'recovered' : 'lost', closed_at: new Date() },
    });
  }
  if (events.includes('started')) {
    await follow(tx, creator_id, user_id);
    await finishInvite(tx, subscription);
    await triggerMembership(tx, subscription, 'member_started');
  }
  if (events.includes('cancel_scheduled')) await triggerMembership(tx, subscription, 'member_canceling');
  if (events.includes('canceled')) await triggerMembership(tx, subscription, 'member_ended');
  return { subscription, events };
}

export type PaymentMethod = 'card' | 'apple_pay' | 'google_pay' | 'twint' | 'sepa_debit';

/**
 * Der Beleg behält den Namen vom Kauftag, selbst wenn das Angebot später umbenannt wird.
 * Bei Geschenken enthält der gespeicherte Text auch den lokalisierten Zusatz und die Laufzeit.
 */
export function receiptItemName(
  locale: PageLocale,
  saved: string | null,
  item: { gifts: { months: number | null } | null; passes: { hours: number } | null } | undefined,
) {
  if (item?.passes) return passLabel(locale, item.passes.hours);
  if (!item?.gifts || !saved) return saved;
  const { months } = item.gifts;
  for (const source of PAGE_LOCALES) {
    const prefix = giftLabel(source, '');
    if (!saved.startsWith(prefix)) continue;
    const suffix = giftLabel(source, '', months).slice(prefix.length);
    if (!saved.endsWith(suffix)) continue;
    const original = saved.slice(prefix.length, saved.length - suffix.length);
    return giftLabel(locale, original, months);
  }
  return saved;
}

/** Was bezahlt wurde, mit dem Namen von heute. Trinkgeld und Nachrichten haben keinen eigenen Namen. */
async function itemName(tx: DbLike, target: { orderId: string } | { subscriptionId: string }) {
  if ('subscriptionId' in target) {
    const { tiers_subscriptions_creator_id_tier_idTotiers: tier } = await tx.subscriptions.findUniqueOrThrow({
      where: { id: target.subscriptionId },
      include: { tiers_subscriptions_creator_id_tier_idTotiers: true },
    });
    return tier.name;
  }
  const shipment = await tx.shipments.findUnique({ where: { order_id: target.orderId } });
  if (shipment)
    return (shipment.details as Parcel).lines
      .map((l) => l.qty + ' × ' + l.name)
      .join(', ')
      .slice(0, 150);
  const item = await tx.order_items.findFirst({
    where: { order_id: target.orderId },
    include: {
      posts: true,
      products: true,
      courses: true,
      bundles: true,
      passes: true,
      gifts: { include: { tiers: true, posts: true } },
      orders: {
        include: {
          users: true,
          wish_contributions: true,
          requests: true,
          bookings: true,
          group_seats: { include: { group_sessions: true } },
        },
      },
    },
  });
  const locale = storedLocale(item?.orders.users.locale);
  if (item?.gifts) return giftLabel(locale, giftName(item.gifts), item.gifts.months);
  if (item?.passes) return passLabel(locale, item.passes.hours);
  return (
    item?.orders.wish_contributions?.title ??
    item?.posts?.title ??
    item?.products?.name ??
    item?.courses?.name ??
    item?.bundles?.name ??
    item?.orders.requests?.title ??
    item?.orders.bookings?.title ??
    item?.orders.group_seats?.group_sessions.title ??
    null
  );
}

/** Hält eine eingegangene Zahlung fest, je Belastung bei Stripe genau einmal. Verteilt wird sie mit `bookPayment`. */
export async function recordPayment(
  tx: DbLike,
  payment: {
    creatorId: string;
    userId: string;
    for: { orderId: string } | { subscriptionId: string };
    method: PaymentMethod;
    currency: Currency;
    gross: number;
    tax: number;
    /** Woraus `tax` entstand; steht so auf dem Beleg. */
    vat?: Vat | null;
    chargeId: string;
    liveMode?: boolean;
    invoiceId?: string;
    riskLevel?: 'normal' | 'elevated' | 'highest';
    /** Die Abbuchung war zuvor gescheitert. */
    recovered?: boolean;
    paidAt: Date;
  },
): Promise<payments> {
  const known = await tx.payments.findUnique({ where: { stripe_charge_id: payment.chargeId } });
  if (known) return known;
  const [receipt] = await tx.$queryRaw<{ n: bigint }[]>`select nextval('receipt_numbers') as n`;
  const row = await tx.payments.create({
    data: {
      creator_id: payment.creatorId,
      user_id: payment.userId,
      order_id: 'orderId' in payment.for ? payment.for.orderId : null,
      subscription_id: 'subscriptionId' in payment.for ? payment.for.subscriptionId : null,
      // Bleibt so auf dem Beleg, auch nach einem Wechsel der Stufe oder einem neuen Namen.
      item_name: await itemName(tx, payment.for),
      status: 'succeeded',
      method: payment.method,
      currency: payment.currency,
      gross_minor: payment.gross,
      tax_minor: payment.tax,
      stripe_charge_id: payment.chargeId,
      stripe_invoice_id: payment.invoiceId,
      risk_level: payment.riskLevel,
      is_recovered: payment.recovered,
      receipt_number: `${payment.paidAt.getUTCFullYear()}-${String(receipt!.n).padStart(6, '0')}`,
      paid_at: payment.paidAt,
      live_mode: payment.liveMode,
      ...(payment.vat &&
        payment.tax > 0 && {
          tax_records: {
            create: {
              country: payment.vat.country,
              rate_bps: payment.vat.rateBps,
              taxable_minor: payment.gross - payment.tax,
              tax_minor: payment.tax,
              currency: payment.currency,
              vat_number: payment.vat.number,
            },
          },
        }),
    },
  });
  await planReward(tx, row);
  return row;
}

/**
 * Bucht eine Zahlung, sobald Stripe ihre Kosten nennt: Gebühren und Anteil festhalten, Kontobuch schreiben und die
 * Überweisung an den Creator vormerken. Ergibt false, wenn die Zahlung schon gebucht ist.
 */
export async function bookPayment(
  tx: DbLike,
  paymentId: string,
  costs: { processingFee: number; settlementCurrency: string; settlementRate: number },
): Promise<boolean> {
  await tx.$queryRaw`select id from payments where id = ${paymentId}::uuid for update`;
  const payment = await tx.payments.findUniqueOrThrow({
    where: { id: paymentId },
    include: {
      creators: true,
      orders: {
        include: { order_items: true, wish_contributions: true, shipments: { select: { postage: true } } },
      },
    },
  });
  if (payment.creator_net_minor !== null) return false;
  const { creator_id, currency, paid_at } = payment;
  const kind = payment.orders?.order_items[0]?.kind ?? 'subscription';
  // Die Abrechnung kommt manchmal erst später; es zählt der Tarif zur Zeit der Zahlung.
  const plan = await tx.creator_plans.findFirst({
    where: {
      creator_id,
      started_at: { lte: paid_at! },
      OR: [{ ended_at: null }, { ended_at: { gt: paid_at! } }],
    },
    orderBy: { started_at: 'desc' },
  });
  // Die Regel für einen einzelnen Creator geht der allgemeinen vor.
  const wish = payment.orders?.wish_contributions;
  const rule = wish
    ? { fee_bps: WISH_BPS }
    : await tx.fee_rules.findFirstOrThrow({
        where: {
          plan_code: await planAt(tx, plan, paid_at!),
          item_kind: kind,
          valid_from: { lte: paid_at! },
          AND: [
            { OR: [{ creator_id }, { creator_id: null }] },
            { OR: [{ valid_until: null }, { valid_until: { gt: paid_at! } }] },
          ],
        },
        orderBy: { creator_id: { sort: 'asc', nulls: 'last' } },
      });
  const gross = Number(payment.gross_minor);
  const tax = Number(payment.tax_minor);
  const { processingFee } = costs;
  const shipping = payment.orders?.shipments?.postage ?? 0;
  const shippingNet = shipping ? shipping - Math.round((tax * shipping) / gross) : 0;
  // Die 8 % werden auf den Wunschbetrag aufgeschlagen. Zahlungsgebühren und Steuer
  // trägt Ovateo auch dann, wenn sie den Aufschlag übersteigen.
  if (wish && (gross !== wish.amount_minor + wish.fee_minor || kind !== 'wish'))
    throw new Error('Wunschbetrag stimmt nicht mit Zahlung überein');
  const subsidy = wish ? Math.max(0, processingFee + tax - wish.fee_minor) : 0;
  const platformFee = wish
    ? Math.max(0, wish.fee_minor - processingFee - tax)
    : splitPayment({
        gross: gross - shippingNet,
        tax,
        processingFee,
        feeBps: rule.fee_bps,
      }).platformFee;
  const creatorNet = gross + subsidy - tax - processingFee - platformFee;
  await tx.payments.update({
    where: { id: paymentId },
    data: {
      wish_cost_minor: subsidy,
      processing_fee_minor: processingFee,
      platform_fee_bps: rule.fee_bps,
      platform_fee_minor: platformFee,
      creator_net_minor: creatorNet,
      settlement_currency: costs.settlementCurrency,
      settlement_rate: costs.settlementRate,
    },
  });
  await tx.ledger_transactions.create({
    data: {
      kind: 'payment',
      payment_id: paymentId,
      source_key: `payment/${payment.stripe_charge_id}`,
      ledger_entries: {
        create: (
          [
            ['gross', gross],
            ['tax', -tax],
            ['processing_fee', -processingFee],
            ['platform_cost', subsidy],
            ['platform_fee', -platformFee],
            ['creator_balance', -creatorNet],
          ] as const
        )
          .filter(([, amount]) => amount !== 0)
          .map(([account, amount_minor]) => ({ creator_id, account, currency, amount_minor })),
      },
    },
  });
  await bookReferralShare(tx, {
    paymentId,
    platformFee,
    sourceKey: `payment/${payment.stripe_charge_id}`,
  });
  const shares = wish
    ? []
    : await splitSale(tx, payment, creatorNet - shippingNet, `payment/${payment.stripe_charge_id}`);
  if (creatorNet > 0) {
    const first = await tx.payments.aggregate({
      where: { creator_id, paid_at: { not: null } },
      _min: { paid_at: true },
    });
    // Im Direktkontakt fliesst das Geld erst nach der Antwort, der Lieferung oder dem Call (D-2, D-6 bis D-8, FO-18). Das kann
    // vor der Abrechnung geschehen.
    const order_id = payment.order_id!;
    const waiting =
      (kind === 'paid_message' &&
        !(await tx.paid_messages.count({ where: { order_id, status: 'answered' } }))) ||
      (kind === 'request' && !(await tx.requests.count({ where: { order_id, status: 'delivered' } }))) ||
      (kind === 'booking' && !(await tx.bookings.count({ where: { order_id, status: 'completed' } }))) ||
      (kind === 'group_session' &&
        !(await tx.group_seats.count({ where: { order_id, status: 'completed' } }))) ||
      (kind === 'question' &&
        !(await tx.forum_paid_questions.count({ where: { order_id, status: 'answered' } })));
    const isNew = paid_at!.getTime() - first._min.paid_at!.getTime() < NEW_CREATOR_MS;
    const amounts = new Map<string, number>();
    for (const { creatorId, amount } of shares)
      amounts.set(creatorId, (amounts.get(creatorId) ?? 0) + amount);
    const rest = creatorNet - shares.reduce((sum, { amount }) => sum + amount, 0);
    // Das Risiko hängt an der Zahlung, darum wartet jeder Anteil so lange wie der des Verkäufers.
    const plan = (creator_id: string, kind: 'sale' | 'split', amount_minor: number) => ({
      creator_id,
      payment_id: paymentId,
      kind,
      currency,
      amount_minor,
      status: waiting ? 'awaiting_delivery' : 'scheduled',
      release_at: new Date(paid_at!.getTime() + (isNew ? payment.creators.transfer_delay_days * DAY : 0)),
    });
    await tx.transfers.createMany({
      data: [
        plan(creator_id, 'sale', rest),
        ...[...amounts].map(([creatorId, amount]) => plan(creatorId, 'split', amount)),
      ],
    });
  }
  return true;
}
