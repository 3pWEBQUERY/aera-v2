/**
 * Standardtarife für Text in der Responses API, Stand 30.12.2026.
 * https://developers.openai.com/api/docs/pricing
 * https://developers.openai.com/api/docs/guides/prompt-caching
 * Modellseiten und gültige Snapshots unter https://developers.openai.com/api/docs/models/<Modell-ID>
 *
 * Die Preise sind ganzzahlige Nanodollar je Token (1 USD pro Million = 1000 nUSD).
 * Ohne Cache-Rabatt gilt der Eingabepreis. Ein Schreibpreis gilt für die üblichen 30 Minuten.
 */
type Tariff = {
  input: number;
  cached: number;
  write: number | null;
  output: number;
  long: boolean;
};

const tariffs = new Map<string, Tariff>();

function register(
  model: string,
  input: number,
  cached: number,
  write: number | null,
  output: number,
  long: boolean,
  snapshot?: string,
) {
  const tariff = { input, cached, write, output, long };
  tariffs.set(model, tariff);
  if (snapshot) tariffs.set(model + '-' + snapshot, tariff);
}

register('gpt-6.3-astra', 8000, 400, 10000, 40000, true);
register('gpt-6.2-astra', 8000, 400, 10000, 40000, true);
register('gpt-6.2-sol', 2000, 100, 2500, 10000, true);
register('gpt-6.1-sol', 2000, 100, 2500, 10000, true);
register('gpt-6.1-terra', 1000, 50, 1250, 5000, true);
register('gpt-6-astra', 10000, 1000, 12500, 50000, true);
register('gpt-6-sol', 2000, 200, 2500, 10000, true);
register('gpt-6-luna', 100, 10, 125, 500, true);
register('gpt-5.6-sol', 5000, 500, 6250, 30000, true);
register('gpt-5.6-terra', 2000, 200, 2500, 12000, true);
register('gpt-5.6-luna', 200, 20, 250, 1200, true);
register('gpt-5.5', 5000, 500, null, 30000, true, '2026-04-23');
register('gpt-5.5-pro', 30000, 30000, null, 180000, true, '2026-04-23');
register('gpt-5.4', 2500, 250, null, 15000, true, '2026-03-05');
register('gpt-5.4-pro', 30000, 30000, null, 180000, true, '2026-03-05');
register('gpt-5.4-mini', 750, 75, null, 4500, false, '2026-03-17');
register('gpt-5.4-nano', 200, 20, null, 1250, false, '2026-03-17');
register('gpt-5.2', 1750, 175, null, 14000, false, '2025-12-11');
register('gpt-5.2-pro', 21000, 21000, null, 168000, false, '2025-12-11');
register('gpt-5.1', 1250, 125, null, 10000, false, '2025-11-13');

/** Standardpreise in USD pro Million Tokens für die Anzeige bei kurzen Anfragen. */
export function standardPrices(model: string) {
  const rate = tariffs.get(model);
  if (!rate) return null;
  return {
    input: rate.input / 1000,
    cached: rate.cached / 1000,
    write: rate.write === null ? null : rate.write / 1000,
    output: rate.output / 1000,
  };
}

type Usage = {
  input_tokens: number;
  output_tokens: number;
  input_tokens_details?: { cached_tokens?: number; cache_write_tokens?: number } | null;
};

/** Pro Anfrage berechnen. Das Tagesvolumen lässt keinen Rückschluss auf die Kontextlänge zu. */
export function priceUsdNano(model: string, usage: Usage): bigint | null {
  const rate = tariffs.get(model);
  if (!rate) return null;
  const { input_tokens: input, output_tokens: output, input_tokens_details: details } = usage;
  const read = details?.cached_tokens ?? 0;
  const write = details?.cache_write_tokens ?? 0;
  if (![input, output, read, write].every((n) => Number.isSafeInteger(n) && n >= 0)) return null;
  if (read + write > input) return null;

  // Lesen und Schreiben sind Teilmengen der Eingabe. Reasoning ist in der Ausgabe enthalten.
  const prompt =
    BigInt(input - read - write) * BigInt(rate.input) +
    BigInt(read) * BigInt(rate.cached) +
    BigInt(write) * BigInt(rate.write ?? rate.input);
  const completion = BigInt(output) * BigInt(rate.output);
  if (rate.long && input > 272_000) return 2n * prompt + (3n * completion) / 2n;
  return prompt + completion;
}
