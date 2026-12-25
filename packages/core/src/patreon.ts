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
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

/** Zeilen einer CSV-Datei nach RFC 4180. Excel trennt je nach Sprache mit Strichpunkt oder Tabulator. */
function rowsOf(text: string) {
  const hint = /^sep=([,;\t])\n/i.exec(text);
  if (hint) text = text.slice(hint[0].length);
  const head = text.slice(0, /\n|$/.exec(text)!.index);
  const count = (sign: string) => head.split(sign).length;
  const separator =
    hint?.[1] ?? [',', ';', '\t'].reduce((best, sign) => (count(sign) > count(best) ? sign : best));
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
  if (quoted) return null;
  if (cell || row.length) rows.push([...row, cell.trim()]);
  return rows.filter((r) => r.some(Boolean));
}

/** Namen der Spalten, klein und ohne Satzzeichen. Welche vorkommen, wählt der Creator beim Export. */
const COLUMNS = {
  email: ['email', 'email address', 'e mail', 'e mail adresse', 'email adresse'],
  name: ['name', 'full name', 'patron name', 'member name', 'vollstandiger name', 'mitgliedsname'],
  tier: [
    'tier',
    'tier name',
    'membership tier',
    'current tier',
    'stufe',
    'mitgliedschaftsstufe',
    'level',
    'mitgliedschaftslevel',
  ],
  status: [
    'patron status',
    'member status',
    'membership status',
    'status',
    'mitgliedsstatus',
    'mitgliedschaftsstatus',
    'patronenstatus',
  ],
  free: ['free member', 'free membership', 'kostenloses mitglied', 'kostenlose mitgliedschaft'],
  amount: [
    'pledge amount',
    'pledge',
    'current pledge',
    'tier price',
    'beitrag',
    'beitragsbetrag',
    'beitragshohe',
    'mitgliedsbeitrag',
    'unterstutzungsbetrag',
  ],
  currency: ['currency', 'pledge currency', 'wahrung', 'beitragswahrung'],
  frequency: [
    'charge frequency',
    'billing frequency',
    'pledge cadence',
    'abrechnungshaufigkeit',
    'abrechnungsintervall',
    'zahlungsintervall',
  ],
  since: [
    'patronage since date',
    'patron since',
    'member since',
    'join date',
    'start date',
    'mitglied seit',
    'patron seit',
    'beitrittsdatum',
  ],
};
const plain = (text: string) =>
  text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/[^a-z]+/g, ' ')
    .trim();

/** Eine offene Zahlung zählt noch als Mitglied. */
const GONE =
  /former|cancel|never|expired|deleted|follower|free|inactive|ehemalig|gekundigt|beendet|abgelaufen|geloscht|kostenlos|gratis|inaktiv|nie bezahlt/;
const emailAddress = z.email().max(254);
const calendarDay = z.iso.date();

/** Ein ungültiger optionaler Tag darf nicht den gesamten Import in Postgres abbrechen. */
function since(value: string) {
  const local = /^(\d{1,2})\.(\d{1,2})\.(\d{4})\b/.exec(value);
  const iso = local
    ? [local[3], local[2]!.padStart(2, '0'), local[1]!.padStart(2, '0')].join('-')
    : /^\d{4}-\d{2}-\d{2}(?=$|[ T])/.exec(value)?.[0];
  return iso && !iso.startsWith('0000') && calendarDay.safeParse(iso).success ? iso : null;
}

const CURRENCIES: Record<string, string> = { $: 'USD', '€': 'EUR', CHF: 'CHF' };

/** «$5.00», «5,00» oder «1,200.50» in Rappen. */
function minor(text: string) {
  const digits = text.replace(/[^\d.,]/g, '');
  const match = /^(.*?)(?:[.,](\d{1,2}))?$/.exec(digits)!;
  const whole = match[1]!.replace(/[.,]/g, '');
  if (!whole) return null;
  const amount = Number(whole) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
  return Number.isSafeInteger(amount) ? amount : null;
}

type Price = Pick<PatreonTier, 'amount_minor' | 'currency'>;

/** Betrag und Währung immer zusammen übernehmen, auch bei internationalem Publikum. */
function usualPrice(prices: Price[]): Price {
  const counts = new Map<string, number>();
  let most = 0;
  let result: Price = { amount_minor: null, currency: null };
  for (const price of prices) {
    const key = [price.currency, price.amount_minor].join('/');
    const count = (counts.get(key) ?? 0) + 1;
    counts.set(key, count);
    if (count > most) {
      result = price;
      most = count;
    }
  }
  return result;
}

/** Liest die Mitgliederliste, die Patreon unter «Audience» ausgibt. */
export function readPatreonFile(bytes: Uint8Array): PatreonFile | { problem: PatreonProblem } {
  const text = decode(bytes);
  // Excel-Dateien und Bilder enthalten Nullzeichen, eine CSV-Datei nie.
  if (text.includes('\0')) return { problem: 'not_csv' };
  const table = rowsOf(text.replace(/\r\n?/g, '\n').trimStart());
  if (!table) return { problem: 'not_csv' };
  const [head = [], ...rows] = table;
  const names = head.map(plain);
  const at = Object.fromEntries(
    Object.entries(COLUMNS).map(([key, wanted]) => [
      key,
      wanted.map((name) => names.indexOf(name)).find((i) => i >= 0) ?? -1,
    ]),
  ) as Record<keyof typeof COLUMNS, number>;
  if (at.email < 0) return { problem: 'no_email' };

  const members: PatreonMember[] = [];
  const byEmail = new Map<string, string[]>();
  const tiers = new Map<string, { name: string; prices: Price[] }>();
  for (const row of rows) {
    const email = emailAddress.safeParse(row[at.email]?.toLowerCase());
    if (
      !email.success ||
      GONE.test(plain(row[at.status] ?? '')) ||
      /^(yes|true|ja|wahr|1)$/i.test(row[at.free] ?? '') ||
      minor(row[at.amount] ?? '') === 0
    )
      continue;
    byEmail.set(email.data, row);
    if (byEmail.size > IMPORT_MEMBERS_MAX) return { problem: 'too_many' };
  }
  for (const [address, row] of byEmail) {
    const cell = (key: keyof typeof COLUMNS) => row[at[key]] ?? '';
    const name = cell('tier').slice(0, 80);
    const key = name.toLowerCase() || null;
    if (key) {
      const tier = tiers.get(key) ?? { name, prices: [] };
      tiers.set(key, tier);
      const amount = minor(cell('amount'));
      // Bei jährlicher Zahlung steht hier der Betrag für ein ganzes Jahr.
      if (amount && !/annual|year|jahr/.test(plain(cell('frequency')))) {
        const sign = /[$€]|CHF/.exec(cell('amount'))?.[0];
        const currency = cell('currency').toUpperCase() || (sign && CURRENCIES[sign]);
        tier.prices.push({
          amount_minor: amount,
          currency: currency && /^[A-Z]{3}$/.test(currency) ? currency : null,
        });
      }
    }
    members.push({
      email: address,
      name: cell('name').slice(0, 120) || null,
      tier: key,
      since: since(cell('since')),
    });
  }
  if (!members.length) return { problem: 'no_members' };
  return {
    members,
    tiers: [...tiers].map(([key, { name, prices }]) => ({
      key,
      name,
      ...usualPrice(prices),
    })),
  };
}
