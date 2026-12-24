import { campaignState } from '@aera/core/growth';
import type { DbLike, Prisma } from '@aera/db';
import { campaignOffer } from '@aera/db/campaigns';
import type { Env } from '../env';
import { runningSales, salePrice } from './discount';
import { imageView } from './images';
import { currentPrices, priceView } from './prices';

export const campaignInclude = { media_assets: true } satisfies Prisma.campaign_pagesInclude;
export type CampaignRow = Prisma.campaign_pagesGetPayload<{ include: typeof campaignInclude }>;

const shared = (env: Env, row: CampaignRow) => ({
  id: row.id,
  slug: row.slug,
  title: row.title,
  text: row.text,
  image: imageView(env, row.media_assets),
  starts_at: row.starts_at,
  ends_at: row.ends_at,
  state: campaignState(row),
});

/** Schema `Campaign`: die Aktionsseite im Studio. */
export async function campaignViews(db: DbLike, env: Env, rows: CampaignRow[]) {
  const waiting = await db.waitlist_entries.groupBy({
    by: ['campaign_page_id'],
    where: { campaign_page_id: { in: rows.map((row) => row.id) }, confirmed_at: { not: null } },
    _count: true,
  });
  return Promise.all(
    rows.map(async (row) => {
      const { kind, id, name, for_sale } = await campaignOffer(db, row);
      return {
        ...shared(env, row),
        status: row.status,
        offer: { kind, id, name, for_sale },
        waitlist_count: waiting.find((item) => item.campaign_page_id === row.id)?._count ?? 0,
        notified_at: row.notified_at,
      };
    }),
  );
}

/**
 * Schema `CampaignView`: was alle sehen. Der Name des Angebots kommt erst dazu, wenn es zu kaufen ist; vorher könnte er
 * einen Entwurf verraten.
 */
export async function publicCampaign(db: DbLike, env: Env, row: CampaignRow, userId: string | null) {
  const [offer, entry] = await Promise.all([
    campaignOffer(db, row),
    userId
      ? db.waitlist_entries.findFirst({
          where: { campaign_page_id: row.id, user_id: userId, confirmed_at: { not: null } },
        })
      : null,
  ]);
  const view = shared(env, row);
  const open = view.state === 'live' && offer.for_sale;
  const prices = open
    ? await db.prices.findMany({
        ...currentPrices,
        where: { ...currentPrices.where, [`${offer.kind}_id`]: offer.id },
      })
    : [];
  const sales = open ? await runningSales(db, row.creator_id) : [];
  return {
    ...view,
    offer: open
      ? {
          kind: offer.kind,
          id: offer.id,
          name: offer.name,
          path: offer.slug && `/${offer.kind === 'post' ? 'beitrag' : 'produkt'}/${offer.slug}`,
          prices: prices.map((price) => priceView(price, salePrice(sales, offer, price))),
        }
      : null,
    on_waitlist: Boolean(entry),
  };
}
