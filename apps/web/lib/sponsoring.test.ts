import { expect, it } from 'vitest';
import { CREATOR_TYPES } from '@aera/core/onboarding';
import { PAGE_LOCALES } from '@aera/core/translation';
import { listing, periodStart, sponsorPlan } from '@aera/core/market';
import { loadMessages } from '../messages';
import {
  sponsorPrice,
  restoreBudget,
  catalogueLink,
  rankMatches,
  rankCatalogue,
  campaignInputs,
  readDraft,
} from './sponsoring';
import { formatPrice } from './money';

it('akzeptiert Schweizer Gruppierungen und rundet fehlerhafte Beträge nicht um', () => {
  for (const amount of [
    '1500.50',
    '1500,5',
    "1'500.50",
    '1’500,50',
    '1 500.50',
    '1\u202f500.50',
    '1\u00a0500.50',
  ])
    expect(sponsorPrice(amount)).toBe(150050);
  expect(sponsorPrice('1’500')).toBe(150000);
  for (const amount of ['1.500', '1,500.50', '15 00', '1’50.50', '1 500 000', '-10', '1.0001', '1e3', ''])
    expect(sponsorPrice(amount)).toBeNull();
  expect(campaignInputs({ budget: formatPrice(150050, 'EUR') })).toMatchObject({
    budget: 150050,
    currency: 'EUR',
  });
});
it('übernimmt Währung und Platzierungen, behält die Auswahl und liest das alte Speicherformat', () => {
  expect(restoreBudget('{"EUR":"1 500","parts":"3","currency":"EUR"}')).toEqual({
    limits: { EUR: '1 500' },
    currency: 'EUR',
    parts: '3',
  });
  expect(restoreBudget('{"USD":"10"}')).toEqual({ limits: { USD: '10' }, currency: 'USD', parts: '1' });
  expect(restoreBudget('{"EUR":"abc","parts":"0"}')).toEqual(restoreBudget(null));
  expect(restoreBudget('kaputt')).toEqual(restoreBudget(null));
  const u = new URL(catalogueLink('https://sponsoring.example/pakete?plan=abc', 'EUR', 50000));
  expect(Object.fromEntries(u.searchParams)).toEqual({ plan: 'abc', waehrung: 'EUR', preis: '500' });
});
it('übernimmt nur Briefingfelder und priorisiert unterschiedliche passende Creator', () => {
  const draft = readDraft({
    brand: 'Neue Marke',
    field: 'gaming',
    goal: 'Alpen',
    audience: 'Wanderer',
    budget: 'EUR 100',
    permissions: true,
    rights: 3,
  });
  expect(draft).not.toHaveProperty('permissions');
  expect(campaignInputs(draft)).toMatchObject({
    field: 'gaming',
    budget: 10000,
    currency: 'EUR',
    brief: 'Alpen\n\nWanderer',
    rights: '',
  });
  const item = {
    id: '1',
    name: 'Lago',
    handle: 'lago',
    delivery_days: 3,
    fields: [],
    currency: 'EUR' as const,
    title: 'Podcast',
    description: 'Alpen',
    amount_minor: 1000,
  };
  const matches = rankMatches(
    [
      item,
      { ...item, id: '2', title: 'Wanderer' },
      { ...item, id: '3', handle: 'altro', description: 'Musik', amount_minor: 500 },
    ],
    draft,
  );
  expect(matches.map((x) => x.item.id)).toEqual(['2', '3']);
});
it('hat für jede auswählbare Branche eine Bezeichnung in allen Sprachen', async () => {
  for (const lang of PAGE_LOCALES) {
    const { onboarding } = await loadMessages(lang);
    for (const key of CREATOR_TYPES) expect(onboarding.types[key]?.trim(), lang + '/' + key).toBeTruthy();
  }
});
it('hält Monatsenden stabil und lässt nur gültige Bedingungen zu', () => {
  const start = new Date('2028-01-31T10:30:00Z');
  expect(periodStart(start, 1).toISOString()).toBe('2028-02-29T10:30:00.000Z');
  expect(periodStart(start, 2).toISOString()).toBe('2028-03-31T10:30:00.000Z');
  for (const url of ['http://example.com', 'https://a:b@example.com', 'javascript:alert(0)', 'https://'])
    expect(listing.shape.destination.safeParse(url).success).toBe(false);
  expect(listing.shape.months.safeParse(13).success).toBe(false);
  expect(listing.shape.months.parse(undefined)).toBe(1);
});

it('bewertet alle Katalogseiten lokal und zählt pro Creator nur das beste Paket', async () => {
  const packages = Array.from({ length: 40 }, (_, index) => ({
    id: String(index),
    name: 'Studio',
    handle: index === 39 ? 'creator1' : 'creator' + index,
    delivery_days: 3,
    fields: [],
    currency: 'CHF' as const,
    title: index === 39 ? 'Podcast Tessin' : index === 25 ? 'Tessin' : 'Studio',
    description: 'Video',
    amount_minor: 1000 + index,
  }));
  const draft = { goal: 'Podcast im Tessin', audience: 'Video' };
  const progress: number[] = [];
  const matches = await rankCatalogue(
    draft,
    async (page) => ({
      items: packages.slice((page - 1) * 18, page * 18),
      more: page * 18 < packages.length,
    }),
    (count) => progress.push(count),
  );
  expect(progress).toEqual([18, 36, 40]);
  expect(matches).toEqual(rankMatches(packages, draft));
  expect(matches.map((x) => x.item.id)).toEqual(['39', '25', '0']);
});

it('übernimmt weder Briefingtexte noch fremde Daten in einen privaten Budgetplan', () => {
  const plan = { limits: { CHF: 24000 }, parts: 2, currency: 'CHF', packages: [] };
  expect(sponsorPlan.parse(plan)).toEqual(plan);
  for (const change of [
    { brand: 'Vertraulich' },
    { user_id: 'fremd' },
    { parts: 0 },
    { parts: 100 },
    { limits: {} },
    { limits: { GBP: 120 } },
  ]) {
    expect(sponsorPlan.safeParse({ ...plan, ...change }).success).toBe(false);
  }
});
