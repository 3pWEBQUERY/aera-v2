import { expect, it } from 'vitest';
import { priceUsdNano, standardPrices } from '../src/ai-pricing';

const astra = 'gpt-6.3-astra';

it('berechnet auch kleine Beträge beider bisherigen Astra-Aufrufe vor jeder Rundung', () => {
  expect(priceUsdNano(astra, { input_tokens: 134, output_tokens: 44 })).toBe(2_832_000n);
  expect(priceUsdNano(astra, { input_tokens: 528, output_tokens: 133 })).toBe(9_544_000n);
  expect(standardPrices(astra)).toEqual({ input: 8, cached: 0.4, write: 10, output: 40 });
});

it('bewertet Eingabe, Cache-Lesen und Cache-Schreiben getrennt und zählt Reasoning einmal', () => {
  const response = {
    input_tokens: 3000,
    input_tokens_details: { cached_tokens: 1024, cache_write_tokens: 1024 },
    output_tokens: 40,
    output_tokens_details: { reasoning_tokens: 25 },
  };
  expect(priceUsdNano(astra, response)).toBe(952n * 8000n + 1024n * 400n + 1024n * 10000n + 40n * 40000n);
});

it('prüft die Kontextgrenze einschliesslich Cache und verwendet den langen Tarif für die ganze Anfrage', () => {
  const request = {
    input_tokens: 272_000,
    input_tokens_details: { cached_tokens: 270_000, cache_write_tokens: 2000 },
    output_tokens: 1,
  };
  expect(priceUsdNano(astra, request)).toBe(128_040_000n);
  expect(priceUsdNano(astra, { ...request, input_tokens: 272_001 })).toBe(256_076_000n);
  expect(priceUsdNano('gpt-5.4-mini', { input_tokens: 272_001, output_tokens: 1 })).toBe(204_005_250n);
});

it('kennt belegte Snapshots und Modelle ohne Cache-Rabatt', () => {
  expect(standardPrices('gpt-5.4-mini-2026-03-17')).toEqual({
    input: 0.75,
    cached: 0.075,
    write: null,
    output: 4.5,
  });
  const input = { input_tokens: 10, output_tokens: 1, input_tokens_details: { cached_tokens: 10 } };
  expect(priceUsdNano('gpt-5.5-pro-2026-04-23', input)).toBe(480_000n);
  expect(priceUsdNano('gpt-6-sol', input)).toBe(12_000n);
  expect(priceUsdNano('gpt-6.2-sol', input)).toBe(11_000n);
});

it('liefert bei fehlendem Tarif oder inkonsistenter Messung keinen Geldbetrag', () => {
  const request = { input_tokens: 8, output_tokens: 3 };
  for (const model of ['gpt-5.4-mini-2099-01-01', 'gpt-9', 'constructor']) {
    expect(standardPrices(model)).toBeNull();
    expect(priceUsdNano(model, request)).toBeNull();
  }
  for (const n of [Infinity, NaN, -1, 0.5, Number.MAX_SAFE_INTEGER + 1]) {
    expect(priceUsdNano(astra, { ...request, output_tokens: n })).toBeNull();
  }
  expect(
    priceUsdNano(astra, {
      ...request,
      input_tokens_details: { cached_tokens: 6, cache_write_tokens: 3 },
    }),
  ).toBeNull();
  expect(priceUsdNano(astra, { input_tokens: 0, output_tokens: 0 })).toBe(0n);
});
