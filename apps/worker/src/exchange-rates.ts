import type { Db } from '@aera/db';

/** Referenzkurse der EZB, neu an jedem Werktag gegen 16 Uhr. */
const SOURCE = 'https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml';
const QUOTES = ['CHF', 'USD'] as const;

/** Legt die Tageskurse für den Umrechnungsvorschlag ab (E-7). Mit ihnen wird nie abgerechnet. */
export async function saveExchangeRates(db: Db, load: typeof fetch = fetch) {
  const response = await load(SOURCE, { signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error(`Kurse der EZB: Status ${response.status}`);
  const xml = await response.text();
  const day = /\btime=['"](\d{4}-\d{2}-\d{2})['"]/.exec(xml)?.[1];
  const rates = QUOTES.map((quote) => ({
    quote,
    rate: new RegExp(`currency=['"]${quote}['"]\\s+rate=['"](\\d+(?:\\.\\d+)?)['"]`).exec(xml)?.[1],
  }));
  if (!day || rates.some(({ rate }) => !Number(rate))) throw new Error('Kurse der EZB: unerwarteter Inhalt');
  await db.fx_rates.createMany({
    data: rates.map(({ quote, rate }) => ({
      base: 'EUR',
      quote,
      rate: rate!,
      source: 'ecb',
      as_of: new Date(day),
    })),
    skipDuplicates: true,
  });
}
