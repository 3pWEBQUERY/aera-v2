import { addDays } from '@aera/core/time';
import type { DbLike } from '@aera/db';

type ExchangeRate = { day: string; rate: number };
const MAX_AGE_DAYS = 10;

/** CHF je USD. Beide Euro-Referenzkurse müssen aus derselben EZB-Veröffentlichung stammen. */
export async function aiExchangeRates(db: DbLike, from: string, to: string): Promise<ExchangeRate[]> {
  const rows = await db.$queryRaw<ExchangeRate[]>`
    select to_char(usd.as_of, 'YYYY-MM-DD') as day, round(chf.rate / usd.rate, 12)::float8 as rate
    from fx_rates usd
    join fx_rates chf on chf.as_of = usd.as_of and chf.base = usd.base and chf.source = usd.source
    where usd.base = 'EUR' and usd.source = 'ecb' and usd.quote = 'USD' and chf.quote = 'CHF'
      and usd.as_of between ${addDays(from, -MAX_AGE_DAYS)}::date and least(${to}::date, current_date)
    order by usd.as_of`;
  return rows.filter(({ rate }) => Number.isFinite(rate) && rate > 0);
}

/** An Wochenenden und Feiertagen gilt der letzte bereits veröffentlichte Kurs. */
export function exchangeOn(rates: readonly ExchangeRate[], day: string): ExchangeRate | null {
  const latest = rates.findLast((entry) => entry.day <= day);
  return latest && latest.day >= addDays(day, -MAX_AGE_DAYS) ? latest : null;
}
