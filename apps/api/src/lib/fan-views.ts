import type { creators, DbLike, payment_methods } from '@aera/db';
import type { Env } from '../env';
import { creatorImages } from './creators';

export const money = (amount: number | bigint, currency: string) => ({
  amount_minor: Number(amount),
  currency,
});

/** Schema `PublicCreator` für alle Seiten einer Liste, aus Sicht dieser Person; null steht für Besucher ohne Konto. */
export async function publicCreators(db: DbLike, env: Env, rows: creators[], user_id: string | null) {
  const creators = [...new Map(rows.map((row) => [row.id, row])).values()];
  const creator_id = { in: creators.map((row) => row.id) };
  const now = new Date();
  const [follows, members] = await Promise.all([
    user_id === null ? [] : db.follows.findMany({ where: { creator_id, user_id, unfollowed_at: null } }),
    user_id === null
      ? []
      : db.entitlements.findMany({
          where: {
            creator_id,
            user_id,
            resource_type: 'tier',
            revoked_at: null,
            starts_at: { lte: now },
            OR: [{ ends_at: null }, { ends_at: { gt: now } }],
          },
          orderBy: { created_at: 'desc' },
        }),
  ]);
  const views = await Promise.all(
    creators.map(async (creator) => {
      const follow = follows.find((row) => row.creator_id === creator.id);
      return {
        id: creator.id,
        handle: creator.handle,
        name: creator.name,
        bio: creator.bio,
        ...(await creatorImages(db, env, creator)),
        following: follow !== undefined,
        email_opt_in: Boolean(follow?.email_opt_in_at),
        default_currency: creator.default_currency,
        membership_tier_id: members.find((row) => row.creator_id === creator.id)?.resource_id ?? null,
      };
    }),
  );
  return new Map(views.map((view) => [view.id, view]));
}

/** Schema `PaymentMethod` aus openapi.yaml. */
export const methodView = (method: payment_methods) => ({
  id: method.id,
  type: method.type,
  wallet: method.wallet,
  currency: method.currency,
  brand: method.brand,
  last4: method.last4,
  exp_month: method.exp_month,
  exp_year: method.exp_year,
  is_default: method.is_default,
});
