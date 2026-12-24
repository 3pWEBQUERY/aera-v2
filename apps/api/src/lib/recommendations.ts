import type { creators, DbLike } from '@aera/db';
import type { Env } from '../env';
import { creatorImages } from './creators';
import { siteUrl } from '@aera/db/domains';

/** Zeigt sich nur, solange beide Seiten online sind. */
const online = { status: 'published', review_status: { not: 'rejected' } };

/** Schema `RecommendedCreator`. */
export async function recommendedCreator(db: DbLike, env: Env, creator: creators) {
  const { avatar } = await creatorImages(db, env, creator);
  return {
    name: creator.name,
    handle: creator.handle,
    bio: creator.bio,
    avatar,
    url: await siteUrl(db, env.WEB_ORIGIN, creator),
  };
}

/** Empfehlungen auf der öffentlichen Seite, die älteste zuerst (W-5). */
export async function publicRecommendations(db: DbLike, env: Env, creatorId: string) {
  const rows = await db.creator_recommendations.findMany({
    where: {
      status: 'active',
      OR: [
        { creator_id: creatorId, creators_creator_recommendations_partner_idTocreators: online },
        { partner_id: creatorId, creators_creator_recommendations_creator_idTocreators: online },
      ],
    },
    include: {
      creators_creator_recommendations_partner_idTocreators: true,
      creators_creator_recommendations_creator_idTocreators: true,
    },
    orderBy: { answered_at: 'asc' },
  });
  return Promise.all(
    rows.map(async (row) => {
      const asked = row.creator_id === creatorId;
      const partner = asked
        ? row.creators_creator_recommendations_partner_idTocreators
        : row.creators_creator_recommendations_creator_idTocreators;
      return {
        ...(await recommendedCreator(db, env, partner)),
        note: asked ? row.creator_note : row.partner_note,
      };
    }),
  );
}
