import { draftInput } from '@aera/core/assistant';
import { aiAvailable, aiSettings, beginAiCall } from '@aera/db/ai';
import { assistantReport, draftWriter } from '../lib/creator-assistant';
import { Problem } from '../lib/problem';
import { rateLimit } from '../lib/rate-limit';
import { requireCreator } from '../plugins/sessions';
import type { App } from '../plugins/validation';

export async function assistantRoutes(app: App) {
  const { db, env, redis } = app.ctx;
  const settings = () => aiSettings(db, 'drafts', env.CREATOR_AI_MODEL ?? '');
  const live = !!env.STRIPE_SECRET_KEY?.match(/^(sk|rk)_live_/) && !env.STRIPE_API_URL;
  app.get('/studio/assistant', { config: { access: 'user' } }, async (request, reply) => {
    reply.header('cache-control', 'private, no-store');
    const { creatorId } = requireCreator(request);
    const available = !!env.OPENAI_API_KEY && (await aiAvailable(db, await settings()));
    return assistantReport(db, creatorId, live, available);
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
      const config = await settings();
      if (!env.OPENAI_API_KEY || !config.enabled || !config.model)
        throw new Problem(409, 'ai_disabled', 'KI-Entwürfe sind ausgeschaltet');
      await rateLimit(redis, 'creator-draft-minute:' + creatorId, 4, 60);
      await rateLimit(redis, 'creator-draft-day:' + creatorId, 30, 86400);
      const write = draftWriter(env.OPENAI_API_KEY, config.model, env.OPENAI_BASE_URL);
      const finish = await beginAiCall(db, config);
      if (!finish) throw new Problem(429, 'too_many_requests', 'Das Tageslimit für KI-Entwürfe ist erreicht');
      try {
        return await write(request.body, finish);
      } catch {
        // Keine Eingaben, Antworten oder Fehler des Anbieters in Logs oder Problemtexten.
        throw new Problem(503, 'ai_unavailable', 'Der Entwurf konnte nicht erstellt werden');
      }
    },
  );
}
