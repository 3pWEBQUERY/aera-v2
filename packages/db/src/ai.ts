import type { AiFeature, AiSettings, AiUsage } from '@aera/core/ai';
import { priceUsdNano } from '@aera/core/ai-pricing';
import type { Db, DbLike, Prisma } from './index';

export async function aiSettings(db: DbLike, feature: AiFeature, fallback: string): Promise<AiSettings> {
  const row = await db.ai_settings.findUnique({ where: { feature } });
  return {
    feature,
    model: row?.model ?? fallback,
    enabled: row?.enabled ?? !!fallback,
    dailyLimit: row?.daily_limit ?? null,
    revision: row?.revision ?? 0,
    updatedAt: row?.updated_at.toISOString() ?? null,
  };
}

const utcDay = (now = new Date()) => new Date(now.toISOString().slice(0, 10) + 'T00:00:00Z');

// Modellwechsel und Reservierungen derselben Funktion müssen auch zwischen API und Worker
// serialisiert sein. Die Sperre endet vor jedem Netzaufruf.
export async function lockAiFeature(tx: Prisma.TransactionClient, feature: AiFeature) {
  await tx.$executeRaw`select pg_advisory_xact_lock(173706, ${feature === 'drafts' ? 1 : feature === 'highlights' ? 2 : 3}::int)`;
}

async function underLimit(db: DbLike, { feature, dailyLimit }: AiSettings, day: Date) {
  if (dailyLimit === null) return true;
  const total = await db.ai_usage_daily.aggregate({ where: { day, feature }, _sum: { requests: true } });
  return (total._sum.requests ?? 0) < dailyLimit;
}

export async function aiAvailable(db: DbLike, settings: AiSettings) {
  return !!settings.model && settings.enabled && underLimit(db, settings, utcDay());
}

type TokenUsage = {
  input_tokens: number;
  output_tokens: number;
  input_tokens_details?: { cached_tokens?: number; cache_write_tokens?: number } | null;
  output_tokens_details?: { reasoning_tokens?: number } | null;
};

/**
 * Der Start zählt sofort zum Tageslimit, auch bei parallelen Anfragen oder einem Abbruch.
 * Für einen Modelltest gilt das bisherige Limit. Das Wunschmodell wird dabei noch nicht aktiv.
 */
export async function beginAiCall(db: Db, settings: AiSettings, probeModel?: string) {
  const { feature } = settings;
  const model = probeModel ?? settings.model;
  if (!model || (!settings.enabled && !probeModel)) return null;
  const key = await db.$transaction(async (tx) => {
    await lockAiFeature(tx, feature);
    const day = utcDay();
    const current = await tx.ai_settings.findUnique({ where: { feature } });
    if ((current?.revision ?? 0) !== settings.revision || !(await underLimit(tx, settings, day))) return null;
    const id = { day, feature, model };
    await tx.ai_usage_daily.upsert({
      where: { day_feature_model: id },
      create: { ...id, requests: 1 },
      update: { requests: { increment: 1 } },
    });
    return id;
  });
  if (!key) return null;
  let finished = false;
  return async (status: 'success' | 'failed', usage?: TokenUsage | null) => {
    if (finished) return;
    finished = true;
    try {
      // Der Kontextaufschlag gilt pro Aufruf. Eine Tagesrechnung aus der Tokensumme wäre falsch.
      const usd = usage ? priceUsdNano(model, usage) : null;
      await db.ai_usage_daily.update({
        where: { day_feature_model: key },
        data: {
          succeeded: { increment: status === 'success' ? 1 : 0 },
          failed: { increment: status === 'failed' ? 1 : 0 },
          ...(usage && {
            measured: { increment: 1 },
            ...(usd !== null && { priced: { increment: 1 }, usd_nano: { increment: usd } }),
            cache_write_tokens: { increment: usage.input_tokens_details?.cache_write_tokens ?? 0 },
            input_tokens: { increment: usage.input_tokens },
            output_tokens: { increment: usage.output_tokens },
            cached_tokens: { increment: usage.input_tokens_details?.cached_tokens ?? 0 },
            reasoning_tokens: { increment: usage.output_tokens_details?.reasoning_tokens ?? 0 },
          }),
        },
      });
    } catch {
      // Ein zweiter Modellaufruf wegen einer fehlgeschlagenen Messung würde doppelt kosten.
      console.error('KI-Verbrauch konnte nicht abgeschlossen werden', feature);
    }
  };
}

export type AiUsageUsd = Omit<AiUsage, 'chfNano' | 'fxDay' | 'chfPerUsd'>;

export async function aiUsage(db: DbLike, days: number, now: Date): Promise<AiUsageUsd[]> {
  const day = utcDay(now);
  const rows = await db.ai_usage_daily.findMany({
    where: { day: { gte: new Date(day.getTime() - (days - 1) * 86400000), lte: day } },
    orderBy: [{ day: 'desc' }, { feature: 'asc' }, { model: 'asc' }],
  });
  return rows.map((row) => ({
    feature: row.feature as AiFeature,
    model: row.model,
    day: row.day.toISOString().slice(0, 10),
    requests: row.requests,
    succeeded: row.succeeded,
    failed: row.failed,
    measured: row.measured,
    priced: row.priced,
    usdNano: row.priced > 0 ? row.usd_nano.toString() : null,
    input: Number(row.input_tokens),
    cached: Number(row.cached_tokens),
    output: Number(row.output_tokens),
    reasoning: Number(row.reasoning_tokens),
  }));
}
