import { z } from 'zod';
import {
  panelCommand,
  panelMode,
  panelView,
  type CommunityPanel,
  type PanelState,
} from '@aera/core/episode-panel';
import { creatorUrl } from '@aera/core/page';
import type { DbLike, creator_episodes } from '@aera/db';
import { editing, features } from '../lib/creators';
import { tally, view } from '../lib/episodes';
import { episodeSponsors } from '../lib/sponsors';
import { participation } from '../lib/fan-pass';
import { notFound, Problem } from '../lib/problem';
import type { App } from '../plugins/validation';

export async function studioPanel(db: DbLike, row?: creator_episodes): Promise<PanelState | null> {
  if (!row) return null;
  const { challenge } = await participation(db, row.creator_id, row.id, view(row).content);
  return {
    id: row.id,
    revision: row.panel_revision,
    mode: panelMode.nullable().parse(row.live_panel),
    challenge,
  };
}

export function episodePanelRoutes(app: App) {
  const { db, env } = app.ctx;
  const pending = new Map<string, Promise<CommunityPanel | null>>();

  async function current(handle: string) {
    const row = await db.creator_episodes.findFirst({
      where: {
        live_panel: { not: null },
        started_at: { not: null },
        ended_at: null,
        published_at: { not: null },
        creators: {
          handle,
          status: 'published',
          users_creators_owner_user_idTousers: { status: 'active' },
          creator_features: { some: { feature: 'stream_tools', enabled: true } },
        },
      },
    });
    if (!row) return null;
    const mode = panelMode.parse(row.live_panel);
    const [counts, sponsors] = await Promise.all([
      mode === 'poll' ? tally(db, [row.id]) : null,
      episodeSponsors(db, [row.id]),
    ]);
    const item = { ...view(row, counts?.get(row.id)), sponsor: sponsors.get(row.id) };
    const goal =
      mode === 'goal' ? (await participation(db, row.creator_id, row.id, item.content)).challenge : null;
    return panelView(mode, item, goal, handle, creatorUrl(env.WEB_ORIGIN, handle));
  }

  app.get(
    '/episodes/panel',
    {
      config: { perMinute: 180 },
      schema: { querystring: z.strictObject({ handle: z.string().min(1).max(40) }) },
    },
    async (req, reply) => {
      reply.header('cache-control', 'no-store');
      const { handle } = req.query;
      let result = pending.get(handle);
      if (!result) {
        result = current(handle).finally(() => pending.delete(handle));
        pending.set(handle, result);
      }
      return { panel: await result };
    },
  );

  app.post(
    '/episodes/panel',
    {
      config: { access: 'user', perMinute: 60 },
      schema: { body: panelCommand },
    },
    async (req) =>
      editing(req, async (tx, creator) => {
        const input = req.body;
        const { id } = input;
        // Share the same episode lock as votes and progress. Never replace a concurrent decision.
        await tx.$queryRaw`select id from creator_episodes where id=${id}::uuid and creator_id=${creator.id}::uuid for update`;
        const row = await tx.creator_episodes.findFirst({ where: { id, creator_id: creator.id } });
        if (!row) throw notFound();
        const item = view(row);
        if (
          !item.live ||
          !item.published ||
          row.version !== input.version ||
          row.panel_revision !== input.revision
        )
          throw new Problem(409, 'episode_changed', 'Die Regie hat sich geändert.');
        if (
          (input.action === 'voting' || input.mode !== null) &&
          (creator.status !== 'published' || !(await features(tx, creator.id)).has('stream_tools'))
        )
          throw new Problem(409, 'stream_off', 'Aktiviere zuerst die Stream-Werkzeuge.');
        if ((input.action === 'voting' || input.mode === 'poll') && !item.content.question)
          throw new Problem(409, 'poll_missing', 'Die Folge enthält keine Abstimmung.');
        if (input.action === 'display' && input.mode === 'goal' && !(await studioPanel(tx, row))?.challenge)
          throw new Problem(409, 'goal_missing', 'Für diese Folge ist kein Community-Ziel aktiv.');

        // Switching the source does not invalidate fans' open ballots or touch a running sale.
        return tx.creator_episodes.update({
          where: { id },
          data: {
            panel_revision: { increment: 1 },
            ...(input.action === 'display'
              ? { live_panel: input.mode }
              : {
                  content: { ...item.content, closed: input.closed },
                  version: { increment: 1 },
                  updated_at: new Date(),
                }),
          },
          select: { id: true, version: true, panel_revision: true },
        });
      }),
  );
}
