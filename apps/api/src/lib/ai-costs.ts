import type { AiUsage } from '@aera/core/ai';
import type { DbLike } from '@aera/db';
import { aiUsage } from '@aera/db/ai';
import { aiExchangeRates, exchangeOn } from './ai-exchange';

// Kurs auf zwölf Nachkommastellen, Geldbeträge erst nach Umrechnung je Tageszeile runden.
const SCALE = 1_000_000_000_000n;
function toChf(usdNano: string, rate: number) {
  const scaled = BigInt(Math.round(rate * Number(SCALE)));
  return ((BigInt(usdNano) * scaled + SCALE / 2n) / SCALE).toString();
}

export async function aiCostReport(db: DbLike, days: number, now: Date): Promise<AiUsage[]> {
  const rows = await aiUsage(db, days, now);
  if (!rows.length) return [];
  // Absteigend nach Tag. Nur Kurse für den tatsächlichen Nutzungszeitraum laden.
  const rates = await aiExchangeRates(db, rows.at(-1)!.day, rows[0]!.day);
  return rows.map((row) => {
    const fx = row.usdNano === null ? null : exchangeOn(rates, row.day);
    return {
      ...row,
      chfNano: row.usdNano !== null && fx ? toChf(row.usdNano, fx.rate) : null,
      fxDay: fx?.day ?? null,
      chfPerUsd: fx?.rate ?? null,
    };
  });
}
