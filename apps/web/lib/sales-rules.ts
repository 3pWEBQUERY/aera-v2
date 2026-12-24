import {
  MEMBER_PERCENT,
  NO_PRICE_RULES,
  NO_RULES,
  NO_SINGLE_RULES,
  RULE_COUNT_MAX,
  RULE_DAYS_MAX,
  type RentalHours,
  type SalesRules,
} from '@aera/core/sales-rules';
import { addDays, fromLocal, toLocal } from '@aera/core/time';
import type { Messages } from '@/messages';
import { parsePrice, priceText } from './money';

/** Die Regeln so, wie die Felder sie brauchen. Ein leeres Feld heisst: Diese Regel gilt nicht. */
export interface RulesForm {
  members: Record<string, string>;
  introPrice: string;
  introDay: string;
  firstCount: string;
  firstPrice: string;
  laterDays: string;
  laterPrice: string;
  endsDay: string;
  quantity: string;
  freeDays: string;
  rental: RentalHours | null;
  giftable: boolean;
  discounts: boolean;
  buyersOnly: boolean;
  inPass: boolean;
}
export type RuleErrors = Partial<
  Record<'members' | 'intro' | 'first' | 'later' | 'ends' | 'quantity' | 'free', string>
>;

const text = (n?: number | null) => (n ? String(n) : '');
/** Gespeichert ist Mitternacht nach dem letzten Tag. */
const lastDay = (at: string | null | undefined, zone: string) =>
  at ? toLocal(new Date(Date.parse(at) - 1), zone).day : '';
const afterDay = (day: string, zone: string) => fromLocal(addDays(day, 1), '00:00', zone).toISOString();

export function rulesForm(rules: SalesRules = NO_RULES, zone: string): RulesForm {
  const { intro_price: intro, first_buyers: first, later_price: later } = rules;
  return {
    members: Object.fromEntries(rules.member_prices.map((m) => [m.tier_id, String(m.percent_off)])),
    introPrice: intro ? priceText(intro.amount_minor) : '',
    introDay: lastDay(intro?.ends_at, zone),
    firstCount: text(first?.count),
    firstPrice: first ? priceText(first.amount_minor) : '',
    laterDays: text(later?.after_days),
    laterPrice: later ? priceText(later.amount_minor) : '',
    endsDay: lastDay(rules.offer_ends_at, zone),
    quantity: text(rules.quantity),
    freeDays: text(rules.free_after_days),
    rental: rules.access_hours,
    giftable: rules.giftable,
    discounts: rules.discounts_allowed,
    buyersOnly: rules.comments_buyers_only,
    inPass: rules.in_pass,
  };
}

/** Regeln einer Vorlage: ohne festes Datum, das bald vorbei wäre. */
export const withoutDates = (rules: SalesRules): SalesRules => ({
  ...rules,
  intro_price: null,
  offer_ends_at: null,
});

const whole = (typed: string, max: number) => {
  const n = /^\d+$/.test(typed.trim()) ? Number(typed) : 0;
  return n >= 1 && n <= max ? n : null;
};

/** Liest die Felder. `full`: normaler Preis; null bei freier Preiswahl oder solange er fehlt. */
export function readRules(
  form: RulesForm,
  t: Messages['rules'],
  {
    sold,
    fixed,
    full,
    zone,
    tiers,
    published,
    before,
    inRange,
  }: {
    sold: boolean;
    fixed: boolean;
    full: number | null;
    zone: string;
    /** Stufen, die einen Mitgliederpreis haben können. */
    tiers: string[];
    published: string | null;
    /** Regeln beim Öffnen: Ein altes Datum darf stehen bleiben. */
    before?: SalesRules;
    inRange: (minor: number | null) => minor is number;
  },
): { rules: SalesRules; errors: RuleErrors } {
  const errors: RuleErrors = {};
  const over = (days: number) =>
    Boolean(published && Date.parse(published) + days * 86_400_000 <= Date.now());
  const future = (at: string, old?: string | null) => at === old || Date.parse(at) > Date.now();
  const priced = sold && fixed;

  const member_prices = tiers.flatMap((tier_id) => {
    const typed = form.members[tier_id]?.trim();
    if (!priced || !typed) return [];
    const percent_off = whole(typed, MEMBER_PERCENT.max);
    if (percent_off && percent_off >= MEMBER_PERCENT.min) return [{ tier_id, percent_off }];
    errors.members = t.membersWrong;
    return [];
  });
  const lower = (typed: string, key: 'intro' | 'first') => {
    const amount = parsePrice(typed);
    if (!inRange(amount)) return null;
    if (full !== null && amount >= full) errors[key] = t.notLower;
    return amount;
  };
  let intro_price: SalesRules['intro_price'] = null;
  if (priced && (form.introPrice.trim() || form.introDay)) {
    const amount_minor = lower(form.introPrice, 'intro');
    const ends_at = form.introDay && afterDay(form.introDay, zone);
    if (!amount_minor || !ends_at || !future(ends_at, before?.intro_price?.ends_at))
      errors.intro = t.introMissing;
    else intro_price = { amount_minor, ends_at };
  }
  let first_buyers: SalesRules['first_buyers'] = null;
  if (priced && (form.firstCount.trim() || form.firstPrice.trim())) {
    const count = whole(form.firstCount, RULE_COUNT_MAX);
    const amount_minor = lower(form.firstPrice, 'first');
    if (!count || !amount_minor) errors.first = t.firstWrong;
    else first_buyers = { count, amount_minor };
  }
  let later_price: SalesRules['later_price'] = null;
  if (priced && (form.laterDays.trim() || form.laterPrice.trim())) {
    const after_days = whole(form.laterDays, RULE_DAYS_MAX);
    const amount_minor = parsePrice(form.laterPrice);
    if (!after_days || !inRange(amount_minor) || amount_minor === full) errors.later = t.laterWrong;
    else if (over(after_days)) errors.later = t.daysOver;
    else later_price = { after_days, amount_minor };
  }
  const offer_ends_at = sold && form.endsDay ? afterDay(form.endsDay, zone) : null;
  if (offer_ends_at && !future(offer_ends_at, before?.offer_ends_at)) errors.ends = t.endsWrong;
  const quantity = sold && form.quantity.trim() ? whole(form.quantity, RULE_COUNT_MAX) : null;
  if (sold && form.quantity.trim() && !quantity) errors.quantity = t.quantityWrong;
  const free_after_days = form.freeDays.trim() ? whole(form.freeDays, RULE_DAYS_MAX) : null;
  if (form.freeDays.trim() && !free_after_days) errors.free = t.freeWrong;
  else if (free_after_days && free_after_days !== before?.free_after_days && over(free_after_days))
    errors.free = t.daysOver;

  return {
    errors,
    rules: {
      member_prices,
      intro_price,
      first_buyers,
      later_price,
      offer_ends_at,
      quantity,
      free_after_days,
      access_hours: form.rental,
      giftable: form.giftable,
      discounts_allowed: form.discounts,
      comments_buyers_only: form.buyersOnly,
      in_pass: form.inPass,
      ...(!fixed && NO_PRICE_RULES),
      ...(!sold && NO_SINGLE_RULES),
    },
  };
}

/** Wie viele Regeln vom Üblichen abweichen, für die zugeklappte Zeile. */
export const activeRules = (rules: SalesRules) =>
  (Object.keys(NO_RULES) as (keyof SalesRules)[]).filter((key) =>
    key === 'member_prices' ? rules.member_prices.length > 0 : rules[key] !== NO_RULES[key],
  ).length;
