import { z } from 'zod';

/** Grenzen für die Mitgliederdatei aus Patreon (W-1). */
export const IMPORT_MAX_BYTES = 10 * 1024 * 1024;
export const IMPORT_MEMBERS_MAX = 20_000;

export interface PatreonMember {
  email: string;
  name: string | null;
  /** Schlüssel der Stufe in `tiers`. */
  tier: string | null;
  /** Tag im Format JJJJ-MM-TT. */
  since: string | null;
}
export interface PatreonTier {
  key: string;
  name: string;
  amount_minor: number | null;
  currency: string | null;
}
export interface PatreonFile {
  members: PatreonMember[];
  tiers: PatreonTier[];
}
export type PatreonProblem = 'not_csv' | 'no_email' | 'no_members' | 'too_many';

/** Patreon liefert UTF-8. Wer die Datei in Excel speichert, erhält je nach System Windows-1252. */
function decode(bytes: Uint8Array) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

/** Zeilen einer CSV-Datei nach RFC 4180. Excel trennt je nach Sprache mit Strichpunkt oder Tabulator. */
function rowsOf(text: string) {
  const head = text.slice(0, /\r?\n|$/.exec(text)!.index);
  const count = (sign: string) => head.split(sign).length;
  const separator = [',', ';', '\t'].reduce((best, sign) => (count(sign) > count(best) ? sign : best));
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') cell += text[i++];
      else quoted = false;
    } else if (c === '"' && !cell) quoted = true;
    else if (c === separator || c === '\n') {
      row.push(cell.trim());
      cell = '';
      if (c === '\n') {
        rows.push(row);
        row = [];
      }
    } else cell += c;
  }
  if (cell || row.length) rows.push([...row, cell.trim()]);
  return rows.filter((r) => r.some(Boolean));
}

/** Namen der Spalten, klein und ohne Satzzeichen. Welche vorkommen, wählt der Creator beim Export. */
const COLUMNS = {
  email: ['email', 'email address', 'e mail'],
  name: ['name', 'full name', 'patron name', 'member name'],
  tier: ['tier', 'tier name', 'membership tier', 'current tier'],
  status: ['patron status', 'member status', 'membership status', 'status'],
  free: ['free member'],
  amount: ['pledge amount', 'pledge', 'current pledge', 'tier price'],
  currency: ['currency', 'pledge currency'],
  frequency: ['charge frequency', 'billing frequency', 'pledge cadence'],
  since: ['patronage since date', 'patron since', 'member since', 'join date', 'start date'],
};
const plain = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z]+/g, ' ')
    .trim();

/** Wer nicht mehr oder nie bezahlt hat, wird nicht übernommen. Eine offene Zahlung zählt noch als Mitglied. */
const GONE = /former|cancel|never|expired|deleted|follower|free/i;

const CURRENCIES: Record<string, string> = { $: 'USD', '€': 'EUR', CHF: 'CHF' };

/** «$5.00», «5,00» oder «1,200.50» in Rappen. */
function minor(text: string) {
  const digits = text.replace(/[^\d.,]/g, '');
  const match = /^(.*?)(?:[.,](\d{1,2}))?$/.exec(digits)!;
  const whole = match[1]!.replace(/[.,]/g, '');
  return whole ? Number(whole) * 100 + Number((match[2] ?? '').padEnd(2, '0')) : null;
}

/** Was in den Zeilen am häufigsten steht. */
function usual<T>(values: T[]): T | null {
  const counts = new Map<T, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

/** Liest die Mitgliederliste, die Patreon unter «Audience» ausgibt. */
export function readPatreonFile(bytes: Uint8Array): PatreonFile | { problem: PatreonProblem } {
  const text = decode(bytes);
  // Excel-Dateien und Bilder enthalten Nullzeichen, eine CSV-Datei nie.
  if (text.includes('\0')) return { problem: 'not_csv' };
  const [head = [], ...rows] = rowsOf(text);
  const names = head.map(plain);
  const at = Object.fromEntries(
    Object.entries(COLUMNS).map(([key, wanted]) => [
      key,
      wanted.map((name) => names.indexOf(name)).find((i) => i >= 0) ?? -1,
    ]),
  ) as Record<keyof typeof COLUMNS, number>;
  if (at.email < 0) return { problem: 'no_email' };

  const members = new Map<string, PatreonMember>();
  const tiers = new Map<string, { name: string; amounts: number[]; currencies: string[] }>();
  for (const row of rows) {
    const cell = (key: keyof typeof COLUMNS) => row[at[key]] ?? '';
    const email = z.email().max(254).safeParse(cell('email').toLowerCase());
    if (!email.success || GONE.test(cell('status')) || /^(yes|true)$/i.test(cell('free'))) continue;
    const name = cell('tier').slice(0, 80);
    const key = name.toLowerCase() || null;
    if (key) {
      const tier = tiers.get(key) ?? { name, amounts: [], currencies: [] };
      tiers.set(key, tier);
      const amount = minor(cell('amount'));
      // Bei jährlicher Zahlung steht hier der Betrag für ein ganzes Jahr.
      if (amount && !/annual|year/i.test(cell('frequency'))) {
        tier.amounts.push(amount);
        const sign = /[$€]|CHF/.exec(cell('amount'))?.[0];
        const currency = cell('currency').toUpperCase() || (sign && CURRENCIES[sign]);
        if (currency && /^[A-Z]{3}$/.test(currency)) tier.currencies.push(currency);
      }
    }
    members.set(email.data, {
      email: email.data,
      name: cell('name').slice(0, 120) || null,
      tier: key,
      since: /^\d{4}-\d{2}-\d{2}/.exec(cell('since'))?.[0] ?? null,
    });
  }
  if (!members.size) return { problem: 'no_members' };
  if (members.size > IMPORT_MEMBERS_MAX) return { problem: 'too_many' };
  return {
    members: [...members.values()],
    tiers: [...tiers].map(([key, { name, amounts, currencies }]) => ({
      key,
      name,
      amount_minor: usual(amounts),
      currency: usual(currencies),
    })),
  };
}
