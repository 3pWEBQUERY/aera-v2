import { draftInput } from '@aera/core/assistant';
import { assistantReport, draftWriter } from '../lib/creator-assistant';
import { Problem } from '../lib/problem';
import { rateLimit } from '../lib/rate-limit';
import { requireCreator } from '../plugins/sessions';
import type { App } from '../plugins/validation';

export async function assistantRoutes(app: App) {
  const { db, env, redis } = app.ctx;
  const write =
    env.OPENAI_API_KEY && env.CREATOR_AI_MODEL
      ? draftWriter(env.OPENAI_API_KEY, env.CREATOR_AI_MODEL, env.OPENAI_BASE_URL)
      : null;
  const live = !!env.STRIPE_SECRET_KEY?.match(/^(sk|rk)_live_/) && !env.STRIPE_API_URL;
  app.get('/studio/assistant', { config: { access: 'user' } }, async (request, reply) => {
    reply.header('cache-control', 'private, no-store');
    const { creatorId } = requireCreator(request);
    return assistantReport(db, creatorId, live, !!write);
  });

  app.post(
    '/studio/assistant/draft',
    {
      config: { access: 'user' },
      schema: { body: draftInput },
    },
    async (request, reply) => {
      reply.header('cache-control', 'private, no-store');
      const { creatorId } = requireCreator(request);
      if (!write) throw new Problem(409, 'ai_disabled', 'KI-Entwürfe sind ausgeschaltet');
      await rateLimit(redis, 'creator-draft-minute:' + creatorId, 4, 60);
      await rateLimit(redis, 'creator-draft-day:' + creatorId, 30, 86400);
      try {
        return await write(request.body);
      } catch {
        // Keine Eingaben, Antworten oder Fehler des Anbieters in Logs oder Problemtexten.
        throw new Problem(503, 'ai_unavailable', 'Der Entwurf konnte nicht erstellt werden');
      }
    },
  );
}
