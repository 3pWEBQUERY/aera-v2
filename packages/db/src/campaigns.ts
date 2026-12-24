import { isClosing } from './deletion';
import type { campaign_pages, DbLike } from './index';

/** Angebot hinter einer Aktionsseite (W-6). `for_sale` sagt, ob es gerade jemand kaufen kann. */
export interface CampaignOffer {
  kind: 'tier' | 'product' | 'post';
  id: string;
  name: string;
  slug: string | null;
  for_sale: boolean;
}

export async function campaignOffer(
  db: DbLike,
  page: Pick<campaign_pages, 'creator_id' | 'tier_id' | 'product_id' | 'post_id'>,
): Promise<CampaignOffer> {
  const { creator_id } = page;
  const kind = page.tier_id ? 'tier' : page.product_id ? 'product' : 'post';
  const id = (page.tier_id ?? page.product_id ?? page.post_id)!;
  const feature = { tier: 'memberships', product: 'shop', post: 'posts' }[kind];
  const [enabled, account, closing, price] = await Promise.all([
    db.creator_features.count({ where: { creator_id, feature, enabled: true } }),
    db.payout_accounts.count({ where: { creator_id, payouts_enabled: true } }),
    isClosing(db, creator_id),
    db.prices.count({ where: { creator_id, [`${kind}_id`]: id, valid_until: null } }),
  ]);
  const open = Boolean(enabled && account && price) && !closing;
  if (kind === 'tier') {
    const tier = await db.tiers.findUniqueOrThrow({ where: { id } });
    return { kind, id, name: tier.name, slug: null, for_sale: open && tier.status === 'published' };
  }
  if (kind === 'product') {
    const product = await db.products.findUniqueOrThrow({ where: { id } });
    const stocked =
      product.kind !== 'license_key' ||
      (await db.license_keys.count({ where: { product_id: id, order_item_id: null } })) > 0;
    const for_sale = open && stocked && product.status === 'published' && !product.deleted_at;
    return { kind, id, name: product.name, slug: product.slug, for_sale };
  }
  const post = await db.posts.findUniqueOrThrow({ where: { id }, include: { post_access_rules: true } });
  const sold = post.post_access_rules.some(
    (rule) => rule.kind === 'purchase' && (!rule.available_from || rule.available_from <= new Date()),
  );
  return {
    kind,
    id,
    name: post.title,
    slug: post.slug,
    for_sale: open && sold && post.status === 'published' && !post.deleted_at,
  };
}
