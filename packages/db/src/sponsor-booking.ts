import { periodStart, type SponsorBooking } from '@aera/core/market';
import type { DbLike } from './index';

// Preflight and payment use identical checks. A generic request, even for the
// same package and buyer, must never be attached without a checkout intent.
export async function bookingTarget(
  db: DbLike,
  intent: SponsorBooking,
  offer: {
    creator: string;
    buyer: string;
    package: string;
    title: string;
    days: number;
    amount: number;
    currency: string;
  },
  at: Date = new Date(),
) {
  const match = await db.brand_proposals.findFirst({
    where: {
      id: intent.proposal,
      creator_id: offer.creator,
      package_id: offer.package,
      package_title: offer.title,
      days: offer.days,
      amount: offer.amount,
      state: intent.period === 1 ? 'selected' : 'ordered',
      brand_campaigns: {
        user_id: offer.buyer,
        currency: offer.currency,
        months: { gte: intent.period },
        state: { in: ['open', 'closed'] },
      },
    },
    select: { id: true, campaign_id: true, selected_at: true, _count: { select: { brand_followups: true } } },
  });
  if (!match?.selected_at || periodStart(match.selected_at, intent.period - 1) > at) return;
  if (intent.period > 1 && match._count.brand_followups + 2 !== intent.period) return;
  return match;
}

/** Called inside completeOrder after the payment and the request were recorded.
 * Keep the sale intact if selection or period changed while the payment was pending. */
export async function attachSponsorBooking(tx: DbLike, requestId: string) {
  const [intent] = await tx.$queryRaw<SponsorBooking[]>`
    select b.proposal_id as proposal, b.period from sponsor_bookings b
    join brand_proposals p on p.id=b.proposal_id
    join brand_campaigns c on c.id=p.campaign_id
    where b.request_id=${requestId}::uuid for update of c`;
  if (!intent) return;
  const request = await tx.requests.findFirst({
    where: {
      id: requestId,
      status: 'open',
      brand_proposals: null,
      brand_followups: null,
      orders: { status: 'paid', paid_at: { not: null } },
    },
    include: { orders: { select: { currency: true, total_minor: true } } },
  });
  if (!request) return;
  const p = await bookingTarget(
    tx,
    intent,
    {
      creator: request.creator_id,
      buyer: request.user_id,
      package: request.request_type_id,
      title: request.title,
      days: request.delivery_days,
      amount: Number(request.orders.total_minor),
      currency: request.orders.currency,
    },
    request.created_at,
  );
  if (!p) return;
  if (intent.period > 1) {
    await tx.brand_followups.create({
      data: { proposal_id: p.id, period: intent.period, request_id: request.id },
    });
  }
  const updated_at = new Date();
  await tx.brand_proposals.update({
    where: { id: p.id },
    data: {
      state: 'ordered',
      ...(intent.period === 1 && { request_id: request.id }),
      updated_at,
      new_for_brand: true,
      new_for_creator: true,
      revision: { increment: 1 },
    },
  });
  await tx.brand_campaigns.update({ where: { id: p.campaign_id }, data: { updated_at } });
}
