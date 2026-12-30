import { CREATOR_TYPES, DEFAULT_COLOR } from '@aera/core/onboarding';
import { domainUrl } from '@aera/core/domain';
import { creatorUrl } from '@aera/core/page';
import { z } from 'zod';
import { discoveryPostIds, discoverRows, discoverTypes, feedCreators, feedRows } from '../lib/discover';
import { publicCreators } from '../lib/fan-views';
import { avatarView } from '../lib/images';
import { pageQuery } from '../lib/pagination';
import { postInclude, postViews } from '../lib/posts';
import { Problem } from '../lib/problem';
import { timeCursor, timeCursorOf } from '../lib/time-cursor';
import { requestPageLocale } from '../lib/users';
import { requireAuth } from '../plugins/sessions';
import type { App } from '../plugins/validation';

function readCursor(cursor: string | undefined) {
  if (cursor === undefined) return undefined;
  const after = timeCursor.safeParse(cursor);
  if (!after.success) throw new Problem(400, 'bad_request', 'Cursor ist ungültig');
  return { time: after.data[0], id: after.data[1] };
}
function cut(rows: { id: string; at: Date }[], limit: number) {
  const shown = rows.slice(0, limit);
  const last = rows.length > limit ? shown.at(-1) : undefined;
  return { ids: shown.map((row) => row.id), next_cursor: last ? timeCursorOf(last.at, last.id) : null };
}

/** Mitgliederbereich: Neues von gefolgten Creatorn und die Suche nach weiteren. */
export async function discoverRoutes(app: App) {
  const { db, env } = app.ctx;

  /** Auch ohne Konto. Zahlen zu Followern oder Mitgliedern nennt die Liste nicht. */
  app.get(
    '/creators',
    {
      schema: {
        querystring: pageQuery.extend({
          query: z.string().trim().max(100).optional(),
          /** Mehrere Tätigkeiten, mit Komma getrennt. */
          types: z
            .string()
            .max(200)
            .transform((value) => value.split(','))
            .pipe(z.array(z.enum(CREATOR_TYPES)))
            .optional(),
          /** Nur Creator, denen man noch nicht folgt. */
          suggested: z.enum(['true']).optional(),
        }),
      },
    },
    async (request) => {
      const { cursor, limit, query, types, suggested } = request.query;
      const userId = request.auth?.userId ?? null;
      const [rows, all] = await Promise.all([
        discoverRows(db, {
          query,
          types,
          unknownTo: (suggested && userId) || undefined,
          after: readCursor(cursor),
          limit: limit + 1,
        }),
        discoverTypes(db),
      ]);
      const { ids, next_cursor } = cut(rows, limit);
      const creators = await db.creators.findMany({
        where: { id: { in: ids } },
        include: { themes: { select: { accent_color: true } } },
      });
      const [views, domains] = await Promise.all([
        publicCreators(db, env, creators, userId),
        db.custom_domains.findMany({
          where: { creator_id: { in: ids }, is_primary: true, status: 'active' },
          select: { creator_id: true, hostname: true },
        }),
      ]);
      const primary = new Map(domains.map((row) => [row.creator_id, row.hostname]));
      return {
        items: ids.map((id) => {
          const { creator_types, themes } = creators.find((c) => c.id === id)!;
          const view = views.get(id)!;
          const host = primary.get(id);
          const url = host ? domainUrl(env.WEB_ORIGIN, host) : creatorUrl(env.WEB_ORIGIN, view.handle);
          return { ...view, url, creator_types, accent_color: themes?.accent_color ?? DEFAULT_COLOR };
        }),
        next_cursor,
        types: all,
      };
    },
  );

  app.get('/feed/creators', { config: { access: 'user' } }, async (request) => {
    const { newest, popular } = await feedCreators(db, requireAuth(request).userId);
    const creators = await db.creators.findMany({
      where: { id: { in: [...newest, ...popular] }, status: 'published', review_status: { not: 'rejected' } },
      select: {
        id: true,
        handle: true,
        name: true,
        media_assets_creators_id_avatar_media_idTomedia_assets: true,
      },
    });
    const refs = (ids: string[]) =>
      ids.flatMap((id) => {
        const row = creators.find((c) => c.id === id);
        return row
          ? [
              {
                id,
                name: row.name,
                handle: row.handle,
                avatar: avatarView(env, row.media_assets_creators_id_avatar_media_idTomedia_assets),
              },
            ]
          : [];
      });
    return { newest: refs(newest), popular: refs(popular) };
  });

  app.get(
    '/feed',
    {
      config: { access: 'user' },
      schema: { querystring: pageQuery.extend({ discover: z.enum(['true']).optional() }) },
    },
    async (request) => {
      const { userId } = requireAuth(request);
      const { cursor, limit } = request.query;
      const { ids: followed, next_cursor } = cut(
        await feedRows(db, userId, { after: readCursor(cursor), limit: limit + 1 }),
        limit,
      );
      const discover = request.query.discover === 'true' && !cursor && followed.length === 0;
      const ids = discover ? await discoveryPostIds(db, userId, limit) : followed;
      const viewerId = discover ? null : userId;
      const posts = await db.posts.findMany({ where: { id: { in: ids } }, include: postInclude });
      const creators = await db.creators.findMany({
        where: { id: { in: posts.map((post) => post.creator_id) } },
      });
      const [views, people] = await Promise.all([
        Promise.all(
          creators.map((creator) =>
            postViews(
              db,
              env,
              creator,
              posts.filter((post) => post.creator_id === creator.id),
              { kind: 'user', userId: viewerId },
              requestPageLocale(request),
            ),
          ),
        ),
        publicCreators(db, env, creators, viewerId),
      ]);
      const byId = new Map(views.flat().map((view) => [view.id, view]));
      return {
        items: ids.flatMap((id) => {
          const post = byId.get(id);
          if (!post || (discover && !post.has_access)) return [];
          const { handle, name, avatar } = people.get(post.creator_id)!;
          return [{ creator: { id: post.creator_id, handle, name, avatar }, post }];
        }),
        next_cursor,
      };
    },
  );
}
