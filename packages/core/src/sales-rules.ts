import type { PageLocale } from './translation';
/** Verkaufsregeln eines Beitrags (V-9 bis V-14), wie sie in `posts.sales_rules` stehen. */

export const RENTAL_HOURS = [48, 168, 720] as const;
export type RentalHours = (typeof RENTAL_HOURS)[number];
export const MEMBER_PERCENT = { min: 5, max: 90 };
export const RULE_DAYS_MAX = 365;
export const RULE_COUNT_MAX = 100_000;

export interface SalesRules {
  /** Rabatt in Prozent für Mitglieder dieser Stufen (V-9). Enthalten ist ein Beitrag über seine Zugangsregeln. */
  member_prices: { tier_id: string; percent_off: number }[];
  /** So viele Tage nach dem Erscheinen öffnet sich der Beitrag für alle (V-10). */
  free_after_days: number | null;
  /** Einführungspreis bis zu diesem Zeitpunkt (V-10). */
  intro_price: { amount_minor: number; ends_at: string } | null;
  /** Danach gibt es den Beitrag nicht mehr einzeln zu kaufen (V-10). */
  offer_ends_at: string | null;
  /** So oft lässt er sich höchstens verkaufen (V-11). */
  quantity: number | null;
  /** Die ersten Käufer zahlen weniger (V-11). */
  first_buyers: { count: number; amount_minor: number } | null;
  /** Miete statt dauerhaftem Zugang (V-12). */
  access_hours: RentalHours | null;
  /** So viele Tage nach dem Erscheinen gilt dieser Preis (V-13). Ist er eingetreten, verschwindet die Regel. */
  later_price: { after_days: number; amount_minor: number } | null;
  giftable: boolean;
  /** Rabattcodes und Aktionen gelten auch hier (V-14). */
  discounts_allowed: boolean;
  /** Mitreden kann nur, wer den Beitrag gekauft hat oder über seine Stufe liest (V-14). */
  comments_buyers_only: boolean;
  /** Ein laufender Zeitpass öffnet auch diesen Beitrag; ausgewertet in can_access (V-14). */
  in_pass: boolean;
}

export const NO_RULES: SalesRules = {
  member_prices: [],
  free_after_days: null,
  intro_price: null,
  offer_ends_at: null,
  quantity: null,
  first_buyers: null,
  access_hours: null,
  later_price: null,
  giftable: true,
  discounts_allowed: true,
  comments_buyers_only: false,
  in_pass: true,
};

/** Beträge in den Regeln gelten in der Währung des Creators. In den anderen gibt es nur Rabatte in Prozent. */
export const rulesOf = (post: { sales_rules: unknown }): SalesRules => ({
  ...NO_RULES,
  ...(post.sales_rules as Partial<SalesRules>),
});

/** Regeln, die nur bei einem Festpreis Sinn ergeben. */
export const NO_PRICE_RULES = {
  member_prices: [],
  intro_price: null,
  first_buyers: null,
  later_price: null,
} satisfies Partial<SalesRules>;
/** Alles, was nur mit einem Einzelkauf Sinn ergibt. */
export const NO_SINGLE_RULES = {
  ...NO_PRICE_RULES,
  offer_ends_at: null,
  quantity: null,
  access_hours: null,
  giftable: true,
  discounts_allowed: true,
} satisfies Partial<SalesRules>;

/** Ist der Beitrag noch zu haben? `sold` zählt bezahlte und gerade laufende Käufe. */
export function offerState(rules: SalesRules, sold: number, now = new Date()) {
  if (rules.offer_ends_at && new Date(rules.offer_ends_at) <= now) return 'ended';
  return rules.quantity !== null && sold >= rules.quantity ? 'sold_out' : 'open';
}

export interface RulePrice {
  rule: 'intro' | 'first' | 'member';
  amount_minor: number;
  ends_at: string | null;
  /** So viele Käufe gelten noch zu diesem Preis. */
  left: number | null;
}
/**
 * Der günstigste Preis aus den Regeln; null, wenn der normale gilt. `mine`: Stufen, in denen die Person Mitglied ist.
 * `least` ist der kleinste erlaubte Betrag.
 */
export function rulePrice(
  rules: SalesRules,
  price: { amount_minor: number; own_currency: boolean },
  { sold, mine, least, now = new Date() }: { sold: number; mine: string[]; least: number; now?: Date },
): RulePrice | null {
  const { intro_price: intro, first_buyers: first } = rules;
  const percent = Math.max(
    0,
    ...rules.member_prices.filter((m) => mine.includes(m.tier_id)).map((m) => m.percent_off),
  );
  const found: RulePrice[] = [];
  if (price.own_currency && intro && new Date(intro.ends_at) > now)
    found.push({ rule: 'intro', amount_minor: intro.amount_minor, ends_at: intro.ends_at, left: null });
  if (price.own_currency && first && sold < first.count)
    found.push({ rule: 'first', amount_minor: first.amount_minor, ends_at: null, left: first.count - sold });
  if (percent) {
    const amount_minor = Math.max(least, Math.round((price.amount_minor * (100 - percent)) / 100));
    found.push({ rule: 'member', amount_minor, ends_at: null, left: null });
  }
  return (
    found
      .filter((p) => p.amount_minor < price.amount_minor)
      .sort((a, b) => a.amount_minor - b.amount_minor)[0] ?? null
  );
}

const ruleNames = {
  de: ['Einführungspreis', 'Preis für Mitglieder', 'Preis für den ersten Kauf', 'Preis für die ersten'],
  en: ['Introductory price', 'Member price', 'Price for the first buyer', 'Price for the first'],
  fr: ['Prix de lancement', 'Prix membre', 'Prix du premier achat', 'Prix pour les premiers acheteurs'],
  es: [
    'Precio de lanzamiento',
    'Precio para miembros',
    'Precio para la primera compra',
    'Precio para los primeros',
  ],
  it: ['Prezzo di lancio', 'Prezzo per gli iscritti', 'Prezzo per il primo acquisto', 'Prezzo per i primi'],
  nl: ['Introductieprijs', 'Ledenprijs', 'Prijs voor de eerste koper', 'Prijs voor de eerste'],
  pt: [
    'Preço de lançamento',
    'Preço para membros',
    'Preço para a primeira compra',
    'Preço para os primeiros',
  ],
} as const;

/** Name des besonderen Preises auf der Seite und in der Kasse. */
export function ruleName(locale: PageLocale, rules: SalesRules, { rule }: RulePrice) {
  const [intro, member, first, many] = ruleNames[locale];
  if (rule === 'intro') return intro;
  if (rule === 'member') return member;
  const { count } = rules.first_buyers!;
  if (count === 1) return first;
  return locale === 'fr' ? `Prix pour les ${count} premiers acheteurs` : `${many} ${count}`;
}
