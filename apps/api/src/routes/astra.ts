import type { AstraHistory, AstraTurn } from '@aera/core/assistant';
import { PAGE_LOCALES } from '@aera/core/translation';
import { Prisma, type astra_turns } from '@aera/db';
import { aiAvailable } from '@aera/db/ai';
import { z } from 'zod';
import { askAstra, astraSettings } from '../lib/astra';
import { checkJobs, studioClient, type Job, type Schemas } from '../lib/astra-tools';
import { notFound, Problem } from '../lib/problem';
import { rateLimit } from '../lib/rate-limit';
import { isPage } from '../plugins/protection';
import { requireCreator } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const input = z.strictObject({
  prompt: z
    .string()
    .trim()
    .min(1)
    .max(3000)
    .refine((s) => !s.includes('\0')),
  source: z.enum(['voice', 'text']),
  area: z.string().max(80).optional(),
  locale: z.enum(PAGE_LOCALES),
  consent: z.literal(true),
});
const config = { access: 'user', fromPages: true } as const;
const json = (o: unknown) => JSON.parse(JSON.stringify(o)) as Prisma.InputJsonValue;
const changed = () => new Problem(409, 'astra_stale', 'Dieser Auftrag ist nicht mehr offen.');
const view = (row: astra_turns): AstraTurn => ({
  id: row.id,
  createdAt: row.created_at.toISOString(),
  source: row.source as AstraTurn['source'],
  prompt: row.prompt,
  answer: row.answer,
  state: row.state as AstraTurn['state'],
  steps: row.steps as unknown as AstraTurn['steps'],
  completed: row.completed,
});
const key = ({ creatorId, userId }: { creatorId: string; userId: string }) => ({
  creator_id: creatorId,
  owner_id: userId,
});
const ago = (minutes: number) => new Date(Date.now() - minutes * 60000);

export function astraRoutes(root: App, schemas: Schemas) {
  return async (app: App) => {
    const ctx = app.ctx;
    const { db, env, redis } = ctx;
    const url = '/studio/astra';
    // Die Sitzung darf nur von der Plattform und ihren eigenen Subdomains aus arbeiten.
    // Andere verknüpfte Domains haben keinen Zugriff auf den Assistenten.
    app.addHook('onRequest', async (req) => {
      const { origin } = req.headers;
      if (origin && origin !== env.WEB_ORIGIN && !isPage(origin, env.WEB_ORIGIN))
        throw new Problem(403, 'origin_mismatch', 'Ungültige Herkunft.');
    });
    async function expire(where: ReturnType<typeof key>) {
      await db.astra_turns.updateMany({
        where: { ...where, state: 'pending', created_at: { lt: ago(30) } },
        data: {
          state: 'cancelled',
          plan: Prisma.DbNull,
          answer: 'Vorschlag abgelaufen. Bitte frage erneut.',
        },
      });
      await db.astra_turns.updateMany({
        where: { ...where, state: 'running', updated_at: { lt: ago(10) } },
        data: {
          state: 'failed',
          plan: Prisma.DbNull,
          answer: 'Der Vorgang wurde unterbrochen. Prüfe den aktuellen Stand im Studio.',
        },
      });
    }
    app.get(url, { config }, async (req, reply): Promise<AstraHistory> => {
      reply.header('cache-control', 'private, no-store');
      const where = key(requireCreator(req));
      await expire(where);
      const settings = await astraSettings(ctx);
      const available = !!env.OPENAI_API_KEY && (await aiAvailable(db, settings));
      const rows = await db.astra_turns.findMany({ where, orderBy: { id: 'desc' }, take: 100 });
      return { model: settings.model, available, turns: rows.reverse().map(view) };
    });
    app.post(url, { config, schema: { body: input } }, async (req, reply) => {
      reply.header('cache-control', 'private, no-store');
      const where = key(requireCreator(req));
      await rateLimit(redis, 'astra-minute:' + where.creator_id, 10, 60);
      await rateLimit(redis, 'astra-day:' + where.creator_id, 100, 86400);
      await expire(where);
      const recent = await db.astra_turns.findMany({ where, orderBy: { id: 'desc' }, take: 8 });
      const client = studioClient(root, req, where.creator_id);
      const { answer, changes } = await askAstra(
        ctx,
        client,
        schemas,
        req.body,
        recent.reverse().map(view),
      ).catch((err) => {
        if (err instanceof Problem) throw err;
        throw new Problem(503, 'ai_unavailable', 'Astra konnte diesen Auftrag nicht vorbereiten.');
      });
      const row = await db.$transaction(async (tx) => {
        const { prompt, source } = req.body;
        const turn = await tx.astra_turns.create({
          data: {
            ...where,
            prompt,
            source,
            answer,
            state: changes.length ? 'pending' : 'answered',
            steps: json(changes.map((c) => c.step)),
            ...(changes.length && { plan: json(changes.map((c) => c.job)) }),
          },
        });
        const older = await tx.astra_turns.findMany({
          where,
          orderBy: { id: 'desc' },
          skip: 100,
          select: { id: true },
        });
        if (older.length)
          await tx.astra_turns.deleteMany({
            where: { ...where, state: { not: 'running' }, id: { in: older.map((t) => t.id) } },
          });
        return turn;
      });
      return view(row);
    });
    app.post(
      url + '/:id/decision',
      {
        config,
        schema: { body: z.strictObject({ apply: z.boolean() }), params: z.object({ id: z.uuid() }) },
      },
      async (req, reply) => {
        reply.header('cache-control', 'private, no-store');
        const owner = key(requireCreator(req));
        const where = { ...owner, id: req.params.id };
        const row = await db.astra_turns.findFirst({ where });
        if (!row) throw notFound();
        const { apply } = req.body;
        const pending = { ...where, state: 'pending', ...(apply && { created_at: { gte: ago(30) } }) };
        const claimed = await db.astra_turns.updateMany({
          where: pending,
          data: {
            state: apply ? 'running' : 'cancelled',
            updated_at: new Date(),
            plan: Prisma.DbNull,
          },
        });
        if (!claimed.count) throw changed();
        if (!apply) return view({ ...row, state: 'cancelled' });
        const client = studioClient(root, req, owner.creator_id);
        let completed = 0;
        try {
          const settings = await astraSettings(ctx);
          if (!settings.enabled) throw new Problem(409, 'ai_disabled', 'Astra ist deaktiviert.');
          const jobs = row.plan as unknown as Job[];
          const tasks = await checkJobs(client, jobs, schemas);
          for (const task of tasks) {
            await task.run(client);
            completed++;
            await db.astra_turns.update({ where, data: { completed, updated_at: new Date() } });
          }
          return view(
            await db.astra_turns.update({ where, data: { state: 'done', updated_at: new Date() } }),
          );
        } catch (error) {
          const answer =
            (completed
              ? completed + ' von ' + (row.steps as unknown[]).length + ' Schritten übernommen. '
              : '') +
            (error instanceof Problem
              ? error.message
              : 'Der Auftrag konnte nicht abgeschlossen werden. Prüfe den Stand im Studio.');
          return view(
            await db.astra_turns.update({
              where,
              data: { state: 'failed', answer, completed, updated_at: new Date() },
            }),
          );
        }
      },
    );
    app.delete(url, { config }, async (req, reply) => {
      const where = key(requireCreator(req));
      await expire(where);
      await db.astra_turns.deleteMany({ where: { ...where, state: { not: 'running' } } });
      return reply.code(204).send();
    });
  };
}
