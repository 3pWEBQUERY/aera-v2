import { describe, expect, it } from 'vitest';
import { NO_RULES, offerState, rulePrice, rulesOf } from './sales-rules';

const now = new Date('2027-01-10T12:00:00Z');
const at = { sold: 0, mine: [], least: 100, now };
const price = { amount_minor: 1000, own_currency: true };

describe('rulePrice', () => {
  it('nimmt den günstigsten Preis, nie mehrere zusammen', () => {
    const rules = {
      ...NO_RULES,
      intro_price: { amount_minor: 800, ends_at: '2027-01-11T00:00:00Z' },
      first_buyers: { count: 3, amount_minor: 700 },
      member_prices: [
        { tier_id: 'a', percent_off: 50 },
        { tier_id: 'b', percent_off: 20 },
      ],
    };
    expect(rulePrice(rules, price, at)).toEqual({ rule: 'first', amount_minor: 700, ends_at: null, left: 3 });
    expect(rulePrice(rules, price, { ...at, sold: 3 })?.rule).toBe('intro');
    expect(rulePrice(rules, price, { ...at, mine: ['a', 'b'] })).toMatchObject({
      rule: 'member',
      amount_minor: 500,
    });
    expect(
      rulePrice(rules, price, { ...at, sold: 3, now: new Date('2027-01-11T00:00:00Z') }),
    ).toBeNull();
  });

  it('lässt in fremder Währung nur Prozente gelten und nie unter dem Mindestbetrag', () => {
    const rules = {
      ...NO_RULES,
      first_buyers: { count: 3, amount_minor: 100 },
      member_prices: [{ tier_id: 'a', percent_off: 90 }],
    };
    const other = { amount_minor: 500, own_currency: false };
    expect(rulePrice(rules, other, at)).toBeNull();
    expect(rulePrice(rules, other, { ...at, mine: ['a'] })?.amount_minor).toBe(100);
  });

  it('macht nie teurer', () => {
    const rules = { ...NO_RULES, first_buyers: { count: 3, amount_minor: 1000 } };
    expect(rulePrice(rules, price, at)).toBeNull();
  });
});

it('weiss, ob es den Beitrag noch gibt', () => {
  const rules = rulesOf({ sales_rules: { quantity: 2, offer_ends_at: '2027-01-11T00:00:00Z' } });
  expect(offerState(rules, 1, now)).toBe('open');
  expect(offerState(rules, 2, now)).toBe('sold_out');
  expect(offerState(rules, 0, new Date('2027-01-11T00:00:00Z'))).toBe('ended');
  expect(offerState(rulesOf({ sales_rules: {} }), 99, now)).toBe('open');
});
