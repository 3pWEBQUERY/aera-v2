import { WIKI_REVISIONS_MAX } from '@aera/core/forum';
import type { creators, Prisma } from '@aera/db';
import { z } from 'zod';
import { forumViews, moderates, openForum, viewerView } from '../lib/forum';
import { checkMentions, forumBlocks } from '../lib/forum-write';
import { notFound, Problem } from '../lib/problem';
import { rateLimit } from '../lib/rate-limit';
import { requireAuth } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const forumParams = z.object({ forumId: z.uuid() });
const withUser = {
  users: { select: { id: true, display_name: true } },
} satisfies Prisma.forum_wiki_revisionsInclude;

/** Wiki-Seite je Forum (FO-19). Lesen darf sie, wer das Forum liest; schreiben Creator und Moderation. */
export async function forumWikiRoutes(app: App) {
  const { db, env, redis } = app.ctx;

  const nameOf = (creator: creators, user: { id: string; display_name: string | null }) =>
    user.id === creator.owner_user_id ? creator.name : (user.display_name ?? '');

  async function editable(request: Parameters<typeof openForum>[1], id: string) {
    const open = await openForum(db, request, { id });
    if (open.forum.kind !== 'forum') throw notFound();
    if (!moderates(open.viewer)) throw new Problem(403, 'forbidden', 'Das kann nur die Moderation');
    return open;
  }
  const wikiView = async (creator: creators, forum_id: string) => {
    const row = await db.forum_wiki_pages.findUnique({ where: { forum_id }, include: withUser });
    return (
      row && {
        blocks: row.blocks,
        revision: row.revision,
        updated_at: row.updated_at,
        updated_by: nameOf(creator, row.users),
      }
    );
  };

  app.get(
    '/creators/:handle/forums/:forumSlug/wiki',
    {
      schema: { params: z.object({ handle: z.string().max(60), forumSlug: z.string().max(100) }) },
    },
    async (request) => {
      const { handle, forumSlug: slug } = request.params;
      const { forum, creator, viewer } = await openForum(db, request, {
        slug,
        kind: 'forum',
        creators: { handle },
      });
      const [view] = await forumViews(db, env, creator, [forum], viewer);
      return {
        forum: view,
        viewer: await viewerView(db, creator, viewer),
        wiki: view!.can_read ? await wikiView(creator, forum.id) : null,
      };
    },
  );

  app.put(
    '/forums/:forumId/wiki',
    {
      config: { access: 'user', fromPages: true },
      schema: {
        params: forumParams,
        body: z.strictObject({
          blocks: forumBlocks,
          /** Fassung, auf der die Änderung beruht; 0, solange es keine gibt. */
          revision: z.number().int().min(0),
        }),
      },
    },
    async (request) => {
      const { userId } = requireAuth(request);
      const { forum, creator } = await editable(request, request.params.forumId);
      await rateLimit(redis, `forum:${userId}`, 10, 60);
      const { revision } = request.body;
      const blocks = await checkMentions(db, creator, forum.id, request.body.blocks);
      const next = { blocks, revision: revision + 1, updated_by: userId, updated_at: new Date() };
      const forum_id = forum.id;
      await db.$transaction(async (tx) => {
        // Hat inzwischen jemand anderes gespeichert, passt die Fassung nicht mehr und nichts geht verloren.
        const { count } = revision
          ? await tx.forum_wiki_pages.updateMany({ where: { forum_id, revision }, data: next })
          : await tx.forum_wiki_pages.createMany({
              data: { ...next, forum_id, creator_id: creator.id },
              skipDuplicates: true,
            });
        if (!count)
          throw new Problem(409, 'wiki_changed', 'Jemand anderes hat diese Seite inzwischen geändert');
        await tx.forum_wiki_revisions.create({
          data: { forum_id, revision: next.revision, blocks, user_id: userId },
        });
        await tx.forum_wiki_revisions.deleteMany({
          where: { forum_id, revision: { lte: next.revision - WIKI_REVISIONS_MAX } },
        });
      });
      return wikiView(creator, forum_id);
    },
  );

  app.get(
    '/forums/:forumId/wiki/revisions',
    { config: { access: 'user' }, schema: { params: forumParams } },
    async (request) => {
      const { forum, creator } = await editable(request, request.params.forumId);
      const rows = await db.forum_wiki_revisions.findMany({
        where: { forum_id: forum.id },
        select: { revision: true, created_at: true, ...withUser },
        orderBy: { revision: 'desc' },
      });
      return {
        items: rows.map((row) => ({
          revision: row.revision,
          created_at: row.created_at,
          author: nameOf(creator, row.users),
        })),
      };
    },
  );

  app.get(
    '/forums/:forumId/wiki/revisions/:revision',
    {
      config: { access: 'user' },
      schema: {
        params: forumParams.extend({
          revision: z.coerce
            .number()
            .int()
            .min(1)
            .max(2 ** 31 - 1),
        }),
      },
    },
    async (request) => {
      const { forumId, revision } = request.params;
      const { forum, creator } = await editable(request, forumId);
      const row = await db.forum_wiki_revisions.findUnique({
        where: { forum_id_revision: { forum_id: forum.id, revision } },
        include: withUser,
      });
      if (!row) throw notFound();
      return {
        blocks: row.blocks,
        revision,
        updated_at: row.created_at,
        updated_by: nameOf(creator, row.users),
      };
    },
  );
}
