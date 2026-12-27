import { boardQuery, deskQuery, marketAction } from '@aera/core/market';
import { requireAuth, requireCreator, teamRoleRequired } from '../plugins/sessions';
import type { App } from '../plugins/validation';
import { change, detail, publicBoard, workspace } from '../lib/market';

export async function marketRoutes(app: App) {
  const { db } = app.ctx;
  app.get('/me/partnerships/activity', { config: { access: 'user' } }, async (req, reply) => {
    reply.header('cache-control', 'private, no-store');
    const auth = requireAuth(req);
    if (auth.team) throw teamRoleRequired();
    const [brand, creator] = await Promise.all([
      db.brand_proposals.findFirst({
        where: { new_for_brand: true, brand_campaigns: { user_id: auth.userId } },
        select: { id: true },
      }),
      auth.creatorId
        ? db.brand_proposals.findFirst({
            where: { new_for_creator: true, creator_id: auth.creatorId },
            select: { id: true },
          })
        : null,
    ]);
    return { brand: !!brand, creator: !!creator };
  });
  app.get('/sponsoring/campaigns', { schema: { querystring: boardQuery } }, async (req, reply) => {
    reply.header('cache-control', 'no-store');
    return publicBoard(db, req.query);
  });
  app.get(
    '/me/partnerships',
    { config: { access: 'user' }, schema: { querystring: deskQuery } },
    async (req, reply) => {
      reply.header('cache-control', 'private, no-store');
      const auth = requireAuth(req);
      if (auth.team) throw teamRoleRequired();
      if (req.query.campaign) return detail(db, auth, req.query.campaign, req.query.thread);
      return workspace(db, auth, req.query);
    },
  );
  app.post(
    '/sponsoring/manage',
    { config: { access: 'user', perMinute: 30 }, schema: { body: marketAction } },
    async (req, reply) => {
      reply.header('cache-control', 'private, no-store');
      const auth = requireAuth(req);
      if (auth.team) throw teamRoleRequired();
      if (req.body.action === 'apply' || req.body.action === 'withdraw') requireCreator(req);
      return db.$transaction((tx) => change(tx, auth, req.body));
    },
  );
}
