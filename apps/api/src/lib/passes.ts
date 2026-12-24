import type { DbLike, Prisma, promo_codes } from '@aera/db';
import { salePrice } from './discount';
import { currentPrices, priceView } from './prices';

export const passInclude = { prices: currentPrices } satisfies Prisma.passesInclude;
type PassRow = Prisma.passesGetPayload<{ include: typeof passInclude }>;

/** Schema `Pass`. Mit `sales` steht neben dem Preis auch der einer laufenden Aktion. */
export const passView = (pass: PassRow, sales: promo_codes[] = []) => ({
  id: pass.id,
  hours: pass.hours,
  status: pass.status,
  prices: pass.prices.map((price) =>
    priceView(price, salePrice(sales, { kind: 'pass', id: pass.id }, price)),
  ),
});

/** Bis wann der Zeitpass dieser Person noch reicht. */
export async function passEnds(db: DbLike, creator_id: string, user_id: string | null) {
  if (!user_id) return null;
  const { _max } = await db.entitlements.aggregate({
    where: { creator_id, user_id, resource_type: 'pass', revoked_at: null, ends_at: { gt: new Date() } },
    _max: { ends_at: true },
  });
  return _max.ends_at;
}
