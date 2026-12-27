import { describe, it, expect } from 'vitest';
import { planSchema, planText, planTotals, type SponsoringPackage } from './ecosystem';

const items: SponsoringPackage[] = [
  {
    id: '69ee3613-9edc-4c4c-b7af-73d057aeef75',
    name: 'Mia',
    title: 'Podcast',
    currency: 'CHF',
    amount_minor: 25009,
  },
  {
    id: '09d53988-a169-4bc3-a6c7-b52ed7a1ef20',
    name: 'Sam',
    title: 'Video',
    currency: 'EUR',
    amount_minor: 12007,
  },
  {
    id: 'aef19793-09a1-4754-be36-6d43282f54f9',
    name: 'Ela',
    title: 'Story',
    currency: 'CHF',
    amount_minor: 8991,
  },
].map((p) => ({
  ...p,
  currency: p.currency as SponsoringPackage['currency'],
  description: null,
  delivery_days: 7,
  fields: [],
  handle: p.name.toLowerCase(),
}));

describe('Kampagnenplan', () => {
  it('addiert nur gleiche Währungen und behält Rappen und Cent ganzzahlig', () => {
    expect(planTotals(items)).toEqual([
      { currency: 'CHF', amount_minor: 34000 },
      { currency: 'EUR', amount_minor: 12007 },
    ]);
    expect(planTotals([])).toEqual([]);
  });
  it('teilt nur die Auswahl ohne Texte oder Preise, in derselben Reihenfolge', () => {
    const encoded = planText(items);
    expect(planSchema.parse(encoded)).toEqual(items.map(({ id, currency }) => ({ id, currency })));
    expect(encoded).not.toContain('Mia');
    expect(encoded).not.toContain('25009');
  });
  it('verwirft doppelte Pakete, zusätzliche Felder und mehr als acht Positionen', () => {
    const first = items[0]!;
    expect(planSchema.safeParse(planText([first, { ...first, currency: 'USD' }])).success).toBe(false);
    expect(planSchema.safeParse(planText([first]) + ':10').success).toBe(false);
    const many = Array.from({ length: 9 }, (_, i) => ({ ...first, id: first.id.slice(0, -1) + String(i) }));
    expect(planSchema.safeParse(planText(many.slice(0, 8))).success).toBe(true);
    expect(planSchema.safeParse(planText(many)).success).toBe(false);
  });
});
