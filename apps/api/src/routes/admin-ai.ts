import { AI_DEFAULT_MODEL, AI_FEATURES, type AiFeature, type AiReport, type AiSettings } from '@aera/core/ai';
import { aiSettings, beginAiCall, lockAiFeature } from '@aera/db/ai';
import OpenAI from 'openai';
import { z } from 'zod';
import { aiCostReport } from '../lib/ai-costs';
import { audit } from '../lib/audit';
import { Problem } from '../lib/problem';
import { rateLimit } from '../lib/rate-limit';
import { requireAuth } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const config = { role: 'admin' } as const;
const update = z.strictObject({
  model: z
    .string()
    .trim()
    .min(1)
    .max(128)
    .regex(/^[a-zA-Z0-9._-]+$/),
  revision: z.int().nonnegative(),
  enabled: z.boolean(),
  dailyLimit: z.int().min(1).max(1_000_000).nullable(),
});
const conflict = () => new Problem(409, 'ai_conflict', 'Die KI-Einstellungen wurden inzwischen geändert');

// Der Projektkatalog enthält auch Audio-, Bild-, Such- und Spezialmodelle. Nur allgemeine
// Textmodelle anbieten. Erst eine erfolgreiche Anfrage prüft die benötigten Funktionen.
async function catalog(client: OpenAI | null) {
  if (!client) return null;
  try {
    const { data } = await client.models.list({ timeout: 5000 });
    const models = data
      .map((m) => m.id)
      .filter((id) =>
        /^gpt-(?:[5-9]|[1-9]\d+)(?:\.\d+)?(?:-(?:astra|sol|terra|luna|mini|nano|pro))?(?:-\d{4}-\d{2}-\d{2})?$/.test(
          id,
        ),
      );
    return [...new Set(models)].sort((a, b) => b.localeCompare(a, 'en', { numeric: true }));
  } catch {
    return null;
  }
}

async function probe(
  client: OpenAI,
  model: string,
  feature: AiFeature,
  finish: NonNullable<Awaited<ReturnType<typeof beginAiCall>>>,
) {
  let usage: OpenAI.Responses.ResponseUsage | undefined;
  let valid = false;
  try {
    const response = await client.responses.create({
      model,
      store: false,
      max_output_tokens: 500,
      ...(feature === 'drafts'
        ? { input: 'Antworte mit OK.' }
        : {
            input: 'Gib eine leere Liste von Clips aus.',
            reasoning: { effort: 'medium' as const },
            text: {
              format: {
                type: 'json_schema' as const,
                name: 'clips',
                strict: true,
                schema: {
                  type: 'object',
                  additionalProperties: false,
                  required: ['clips'],
                  properties: { clips: { type: 'array', items: { type: 'string' } } },
                },
              },
            },
          }),
    });
    usage = response.usage;
    valid =
      response.status === 'completed' &&
      !!response.output_text?.trim() &&
      (feature === 'drafts' ||
        z.object({ clips: z.array(z.string()).max(0) }).safeParse(JSON.parse(response.output_text)).success);
  } catch {
    // Keine Antworten, internen URLs oder Fehlermeldungen des Anbieters weitergeben.
  } finally {
    await finish(valid ? 'success' : 'failed', usage);
  }
  if (!valid) throw new Problem(503, 'ai_test_failed', 'Das Modell hat die Funktionsprüfung nicht bestanden');
}

export async function adminAiRoutes(app: App) {
  const { db, env, redis } = app.ctx;
  const client = env.OPENAI_API_KEY
    ? new OpenAI({ apiKey: env.OPENAI_API_KEY, baseURL: env.OPENAI_BASE_URL, maxRetries: 0, timeout: 20_000 })
    : null;
  const fallback = (feature: AiFeature) =>
    feature === 'drafts' ? (env.CREATOR_AI_MODEL ?? '') : AI_DEFAULT_MODEL;
  const settings = (feature: AiFeature) => aiSettings(db, feature, fallback(feature));

  app.get(
    '/admin/ai',
    {
      config,
      schema: { querystring: z.object({ days: z.coerce.number().int().min(1).max(365).default(30) }) },
    },
    async (request, reply): Promise<AiReport> => {
      reply.header('cache-control', 'private, no-store');
      const { days } = request.query;
      const now = new Date();
      const [models, current, usage] = await Promise.all([
        catalog(client),
        Promise.all(AI_FEATURES.map(settings)),
        aiCostReport(db, days, now),
      ]);
      return {
        today: now.toISOString().slice(0, 10),
        days,
        settings: current,
        usage,
        keyConfigured: !!client,
        catalogAvailable: models !== null,
        models: models ?? [],
      };
    },
  );

  app.put(
    '/admin/ai/:feature',
    {
      config,
      schema: { params: z.object({ feature: z.enum(AI_FEATURES) }), body: update },
    },
    async (request, reply): Promise<AiSettings> => {
      reply.header('cache-control', 'private, no-store');
      const { feature } = request.params;
      const { model, enabled, dailyLimit, revision } = request.body;
      const before = await settings(feature);
      if (before.revision !== revision) throw conflict();
      if (!client && (enabled || model !== before.model))
        throw new Problem(409, 'ai_disabled', 'Der API-Schlüssel fehlt');
      if (client && model !== before.model) {
        await rateLimit(redis, 'admin-ai-probe:' + requireAuth(request).userId, 10, 60);
        const models = await catalog(client);
        if (!models)
          throw new Problem(503, 'ai_catalog_unavailable', 'Der Modellkatalog ist nicht erreichbar');
        if (!models.includes(model))
          throw new Problem(422, 'ai_model_unknown', 'Das Modell ist nicht verfügbar');
        const finish = await beginAiCall(db, before, model);
        if (!finish) {
          if ((await settings(feature)).revision !== revision) throw conflict();
          throw new Problem(429, 'too_many_requests', 'Das KI-Tageslimit ist erreicht');
        }
        await probe(client, model, feature, finish);
      }
      return db.$transaction(async (tx) => {
        await lockAiFeature(tx, feature);
        const latest = await aiSettings(tx, feature, fallback(feature));
        if (latest.revision !== revision) throw conflict();
        if (latest.model === model && latest.enabled === enabled && latest.dailyLimit === dailyLimit)
          return latest;
        const data = {
          model,
          enabled,
          daily_limit: dailyLimit,
          revision: revision + 1,
          updated_at: new Date(),
        };
        await tx.ai_settings.upsert({ where: { feature }, create: { feature, ...data }, update: data });
        await audit(tx, request, {
          action: 'ai.settings',
          target_type: 'ai',
          target_id: feature,
          details: {
            title: model,
            model,
            enabled,
            dailyLimit,
            previousModel: latest.model,
            previousEnabled: latest.enabled,
            previousDailyLimit: latest.dailyLimit,
          },
        });
        return aiSettings(tx, feature, fallback(feature));
      });
    },
  );
}
