import { REFERRAL_MONTHS } from '@aera/core/fees';
import type { DbLike } from './index';

/** Creator wirbt Creator (W-2): ein Anteil an der Plattformgebühr des geworbenen Creators. */

/** Hält fest, wer einen neuen Creator geworben hat. Unbekannte Codes bleiben ohne Folgen. */
export async function recordReferral(tx: DbLike, code: string, referredCreatorId: string, shareBps: number) {
  const link = await tx.referral_links.findFirst({
    where: { code, kind: 'creator', creators: { status: { notIn: ['deleted', 'suspended'] } } },
  });
  if (!link || link.creator_id === referredCreatorId) return;
  const starts_at = new Date();
  const ends_at = new Date(starts_at);
  ends_at.setUTCMonth(ends_at.getUTCMonth() + REFERRAL_MONTHS);
  await tx.referral_conversions.createMany({
    data: {
      referral_link_id: link.id,
      referred_creator_id: referredCreatorId,
      share_bps: shareBps,
      starts_at,
      ends_at,
    },
    skipDuplicates: true,
  });
}

/**
 * Bucht den Anteil an der Plattformgebühr einer Zahlung. Gehört in dieselbe Transaktion wie die Buchung der Zahlung.
 * Bei einer Erstattung ist `platformFee` der zurückgegebene Teil der Gebühr als negativer Betrag. `sourceKey` nennt den
 * Anlass, etwa «payment/ch_1» oder «refund/re_1»; derselbe Anlass bucht nur einmal. Ergibt den gebuchten Anteil.
 */
export async function bookReferralShare(
  tx: DbLike,
  { paymentId, platformFee, sourceKey }: { paymentId: string; platformFee: number; sourceKey: string },
): Promise<number> {
  const payment = await tx.payments.findUniqueOrThrow({ where: { id: paymentId } });
  const at = payment.paid_at ?? payment.created_at;
  // Massgebend ist der Zeitpunkt der Zahlung, auch wenn die Erstattung nach Ablauf der zwölf Monate kommt.
  const conversion = await tx.referral_conversions.findFirst({
    where: { referred_creator_id: payment.creator_id, starts_at: { lte: at }, ends_at: { gt: at } },
    include: { referral_links: true },
  });
  if (!conversion) return 0;
  // Abgerundet, damit der Anteil nie grösser ist als vereinbart.
  const share = Math.sign(platformFee) * Math.floor((Math.abs(platformFee) * conversion.share_bps) / 10_000);
  if (!share) return 0;
  const source_key = `referral/${sourceKey}`;
  if (await tx.ledger_transactions.count({ where: { source_key } })) return 0;
  await tx.ledger_transactions.create({
    data: {
      kind: 'referral_share',
      payment_id: paymentId,
      source_key,
      ledger_entries: {
        create: [
          {
            creator_id: payment.creator_id,
            account: 'platform_fee',
            currency: payment.currency,
            amount_minor: share,
          },
          {
            creator_id: conversion.referral_links.creator_id,
            account: 'referral_share',
            currency: payment.currency,
            amount_minor: -share,
          },
        ],
      },
    },
  });
  return share;
}
