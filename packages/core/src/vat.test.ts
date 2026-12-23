import { describe, expect, it } from 'vitest';
import { includedVat, vatFor, vatPercent } from './vat';

const env = { VAT_NUMBER: 'CHE-123.456.789 MWST', VAT_RATE_BPS: 810 };

describe('MWST', () => {
  it('ist im Betrag enthalten', () => {
    expect(includedVat(1081, 810)).toBe(81);
    expect(includedVat(450, 810)).toBe(34);
    expect(includedVat(5, 810)).toBe(0);
    expect(vatPercent(810)).toBe('8.1\u00a0%');
  });

  it('gilt erst mit einer Nummer', () => {
    expect(vatFor({ VAT_RATE_BPS: 810 }, 'CH')).toBeNull();
    expect(vatFor(env, null)).toEqual({ country: 'CH', rateBps: 810, number: env.VAT_NUMBER });
    expect(vatFor(env, 'LI')).toEqual({ country: 'LI', rateBps: 810, number: env.VAT_NUMBER });
  });

  it('fällt bei Fans im Ausland weg', () => {
    expect(vatFor(env, 'DE')).toBeNull();
  });
});
