import type { Prisma, DbLike } from '@aera/db';

const account = { status: 'active', deletion_requests: { isNot: { status: 'scheduled' } } };
const published = { status: 'published', users_creators_owner_user_idTousers: account };
export const eligible: Prisma.brand_proposalsWhereInput = {
  state: 'ordered',
  creators: published,
  brand_campaigns: { state: { in: ['open', 'closed'] }, users: account },
  requests: {
    status: { in: ['accepted', 'delivering', 'delivered'] },
    orders: { status: 'paid', paid_at: { not: null } },
  },
};

// Only the brand name may leave the private workspace. Recheck eligibility on every read.
export async function episodeSponsors(db: DbLike, ids: string[]) {
  const names = new Map<string, string>();
  if (!ids.length) return names;
  const rows = await db.episode_partners.findMany({
    where: {
      episode_id: { in: ids },
      approved_at: { not: null },
      brand_proposals: eligible,
      creator_episodes: { published_at: { not: null } },
    },
    select: {
      episode_id: true,
      creator_episodes: { select: { creator_id: true } },
      brand_proposals: { select: { creator_id: true, brand_campaigns: { select: { brand: true } } } },
    },
  });
  for (const { episode_id, creator_episodes, brand_proposals } of rows)
    if (creator_episodes.creator_id === brand_proposals.creator_id)
      names.set(episode_id, brand_proposals.brand_campaigns.brand);
  return names;
}
