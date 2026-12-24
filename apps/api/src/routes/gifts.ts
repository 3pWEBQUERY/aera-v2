import { cleanGiftCode } from '@aera/core/gifts';
import type { DbLike } from '@aera/db';
import { GiftError, giftName, giftPaid, redeemGift, type GiftProblem } from '@aera/db/gifts';
import { z } from 'zod';
import { publicCreators } from '../lib/fan-views';
import { notFound, Problem } from '../lib/problem';
import { requireAuth } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const params = z.object({ code: z.string().max(40).transform(cleanGiftCode) });
const problems: Record<GiftProblem, string> = {
  gift_unavailable: 'Dieses Geschenk gibt es nicht mehr',
  gift_redeemed: 'Dieses Geschenk ist schon eingelöst',
  own_page: 'Das ist die eigene Seite',
  already_owned: 'Du kannst diesen Beitrag schon lesen',
  already_member: 'Es läuft schon eine Mitgliedschaft auf dieser Stufe',
};

/** Verschenkte Mitgliedschaften ansehen und einlösen (E-10). Wer den Code kennt, hat das Geschenk. */
export async function giftRoutes(app: App) {
  const { db, env } = app.ctx;

  /** Schema `Gift`. */
  async function view(tx: DbLike, code: string, userId: string | null) {
    const gift = await tx.gifts.findUnique({
      where: { code },
      include: { creators: true, tiers: true, posts: true, order_items: { include: { orders: true } } },
    });
    const { status } = gift?.order_items.orders ?? {};
    // Eine offene Zahlung gibt es für niemanden.
    if (!gift || !status || ['pending', 'failed', 'expired'].includes(status)) throw notFound();
    const mine = userId !== null && gift.redeemed_by === userId;
    const access = mine
      ? await tx.entitlements.findFirst({
          where: { source_type: 'gift', source_id: gift.id, revoked_at: null },
        })
      : null;
    const creators = await publicCreators(tx, env, [gift.creators], userId);
    const usable = giftPaid(status) && gift.creators.status === 'published';
    return {
      code: gift.code,
      creator: creators.get(gift.creator_id)!,
      kind: gift.post_id ? 'post' : 'tier',
      name: giftName(gift),
      benefits: gift.tiers?.benefits ?? [],
      access_hours: gift.order_items.access_hours,
      target_path: gift.posts ? `/beitrag/${gift.posts.slug}` : null,
      months: gift.months,
      sender_name: gift.sender_name,
      message: gift.message,
      status: !usable ? 'unavailable' : gift.redeemed_at ? 'redeemed' : 'open',
      mine,
      starts_at: access?.starts_at ?? null,
      ends_at: access?.ends_at ?? null,
    };
  }

  app.get('/gifts/:code', { config: { perMinute: 30 }, schema: { params } }, (request) =>
    view(db, request.params.code, request.auth?.userId ?? null),
  );

  app.post(
    '/gifts/:code/redeem',
    { config: { access: 'user', guests: true, perMinute: 20 }, schema: { params } },
    async (request) => {
      const { userId } = requireAuth(request);
      const { code } = request.params;
      const gift = await db.gifts.findUnique({ where: { code } });
      if (!gift) throw notFound();
      try {
        return await db.$transaction(async (tx) => {
          await redeemGift(tx, gift.id, userId);
          return view(tx, code, userId);
        });
      } catch (err) {
        if (err instanceof GiftError) throw new Problem(409, err.code, problems[err.code]);
        throw err;
      }
    },
  );
}
