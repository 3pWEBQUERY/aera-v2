import { randomInt } from 'node:crypto';
import { triggerAutomations } from './automations';
import type { Db, DbLike, gifts } from './index';

/** Ohne Zeichen, die man verwechselt (0 und O, 1 und I und L). */
const LETTERS = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const part = () => Array.from({ length: 4 }, () => LETTERS[randomInt(LETTERS.length)]).join('');
export const giftCode = () => [part(), part(), part()].join('-');

/** Name der verschenkten Stufe oder des Beitrags. */
export const giftName = (gift: { tiers: { name: string } | null; posts: { title: string } | null }) =>
  gift.tiers?.name ?? gift.posts?.title ?? '';

export type GiftProblem =
  'already_owned' | 'gift_unavailable' | 'gift_redeemed' | 'own_page' | 'already_member';
export class GiftError extends Error {
  constructor(readonly code: GiftProblem) {
    super(code);
  }
}

/** Nur bezahlt und nicht zurückgegeben lässt sich ein Geschenk einlösen. */
export const giftPaid = (status: string) => ['paid', 'partially_refunded'].includes(status);

/**
 * Löst ein Geschenk für dieses Konto ein (E-10). Der Zugang endet von selbst und verlängert sich nicht. Läuft schon ein
 * Geschenk derselben Stufe, schliesst das neue daran an.
 */
export async function redeemGift(tx: DbLike, giftId: string, userId: string): Promise<gifts> {
  await tx.$queryRaw`select id from gifts where id = ${giftId}::uuid for update`;
  // Zwei Geschenke derselben Person gleichzeitig: Das zweite soll das erste schon sehen.
  await tx.$queryRaw`select id from users where id = ${userId}::uuid for update`;
  const gift = await tx.gifts.findUniqueOrThrow({
    where: { id: giftId },
    include: { creators: true, order_items: { include: { orders: true } } },
  });
  const { creator_id, tier_id, post_id } = gift;
  if (gift.redeemed_by === userId) return gift;
  if (gift.redeemed_at) throw new GiftError('gift_redeemed');
  if (!giftPaid(gift.order_items.orders.status) || gift.creators.status !== 'published')
    throw new GiftError('gift_unavailable');
  if (gift.creators.owner_user_id === userId) throw new GiftError('own_page');
  if (post_id) {
    const [mine] = await tx.$queryRaw<{ ok: boolean }[]>`
      select can_access(${userId}::uuid, 'post', ${post_id}::uuid) as ok`;
    if (mine?.ok) throw new GiftError('already_owned');
    const hours = gift.order_items.access_hours;
    await tx.entitlements.create({
      data: {
        user_id: userId,
        creator_id,
        resource_type: 'post',
        resource_id: post_id,
        source_type: 'gift',
        source_id: giftId,
        ends_at: hours ? new Date(Date.now() + hours * 3600_000) : null,
      },
    });
    return finishGift(tx, gift, userId);
  }
  // Neben einer bezahlten Mitgliedschaft derselben Stufe ginge das Geschenk verloren.
  const running = await tx.subscriptions.count({
    where: { creator_id, user_id: userId, tier_id: tier_id!, ended_at: null, status: { not: 'incomplete' } },
  });
  if (running) throw new GiftError('already_member');

  const before = await tx.entitlements.count({
    where: {
      user_id: userId,
      resource_type: 'tier',
      resource_id: tier_id!,
      source_type: 'gift',
      revoked_at: null,
      ends_at: { gt: new Date() },
    },
  });
  await tx.$executeRaw`
    insert into entitlements (user_id, creator_id, resource_type, resource_id, source_type, source_id, starts_at, ends_at)
    select ${userId}::uuid, ${creator_id}::uuid, 'tier', ${tier_id}::uuid, 'gift', ${giftId}::uuid,
      s.at, s.at + make_interval(months => ${gift.months}::int)
    from (
      select coalesce(max(ends_at), now()) as at from entitlements
      where user_id = ${userId}::uuid and resource_type = 'tier' and resource_id = ${tier_id}::uuid
        and source_type = 'gift' and revoked_at is null and ends_at > now()
    ) s`;
  // Beschenkte sind neue Mitglieder, auch für den Willkommensablauf (B-8). Ein anschliessendes Geschenk verlängert nur.
  if (!before) {
    await triggerAutomations(tx, {
      creator_id,
      user_id: userId,
      trigger: 'member_started',
      source_key: giftId,
      data: { tier_id: tier_id! },
    });
  }
  return finishGift(tx, gift, userId);
}

async function finishGift(tx: DbLike, { id, creator_id }: gifts, userId: string) {
  await tx.follows.upsert({
    where: { creator_id_user_id: { creator_id, user_id: userId } },
    create: { creator_id, user_id: userId, source: 'checkout' },
    update: { unfollowed_at: null },
  });
  return tx.gifts.update({
    where: { id },
    data: { redeemed_by: userId, redeemed_at: new Date() },
  });
}

/** Reiht E-Mails an Beschenkte ein, sobald das Geschenk bezahlt ist. */
export async function queueGifts(db: Db, queue: (job: { id: string }) => Promise<unknown>) {
  const due = await db.gifts.findMany({
    where: {
      recipient_email: { not: null },
      emailed_at: null,
      redeemed_at: null,
      order_items: { orders: { status: 'paid' } },
    },
    orderBy: { created_at: 'asc' },
    take: 100,
  });
  for (const { id } of due) {
    await queue({ id });
    await db.gifts.update({ where: { id }, data: { emailed_at: new Date() } });
  }
}
