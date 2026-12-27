import { describe, it, expect } from 'vitest';
import {
  atTime,
  blank,
  clock,
  destination,
  episodeContent,
  fields,
  goals,
  starter,
  type Offer,
} from './episodes';
import { FEATURES } from './onboarding';
import { PAGE_FONTS } from './theme';

describe('Vorlagen', () => {
  it('liefert für jede Kombination veröffentlichbare Gestaltung und verfügbare Funktionen', () => {
    for (const field of fields)
      for (const goal of goals) {
        const plan = starter({ field, goal });
        expect(plan.features).toContain('posts');
        expect(plan.features.every((feature) => FEATURES.includes(feature))).toBe(true);
        expect(PAGE_FONTS).toContain(plan.theme.font);
        expect(plan.theme.color).toMatch(/^#[0-9a-f]{6}$/);
        if (goal === 'stream')
          expect(plan.features).toEqual(expect.arrayContaining(['shop', 'memberships', 'stream_tools']));
        if (goal === 'courses') expect(plan.features).toContain('courses');
      }
  });
});
describe('Folgen', () => {
  const draft = { ...blank('travel'), title: 'Küstenroute' };
  it('akzeptiert nur HTTPS ohne Zugangsdaten und eindeutige Stimmen', () => {
    for (const replay of [
      'text',
      'http://example.org',
      'https://u:p@example.org',
      'javascript:alert(1)',
      '//example.org',
    ])
      expect(episodeContent.safeParse({ ...draft, replay }).success).toBe(false);
    expect(episodeContent.safeParse({ ...draft, question: 'Ziel?', choices: ['Rom', ' rom '] }).success).toBe(
      false,
    );
    expect(
      episodeContent.safeParse({ ...draft, question: 'Ziel?', choices: ['Rom', 'Triest'] }).success,
    ).toBe(true);
  });
  it('beschränkt die Koordinaten und verlinkt nur ausgewählte Produkte', () => {
    const step = { title: 'Start', note: '', seconds: 0, unit: '', amount: 0, image: null, link: '' };
    const product = '4f778a1f-3323-4064-92a8-006cd3de8869';
    const check = (location: number[], offers: string[]) =>
      episodeContent.safeParse({ ...draft, offers, steps: [{ ...step, location, product }] }).success;
    expect(check([47, 8], [])).toBe(false);
    expect(check([91, 8], [product])).toBe(false);
    expect(check([47, 8], [product])).toBe(true);
  });
  it('bewahrt Parameter und trennt das Live-Angebot vom Replay', () => {
    expect(atTime('https://youtu.be/abc?list=one', 75)).toBe('https://youtu.be/abc?list=one&t=75s');
    expect(atTime('https://example.org/abc', 75)).toBe('https://example.org/abc');
    expect(clock(73)).toBe('01:13');
    const offer: Offer = {
      kind: 'product',
      id: 'p',
      name: 'Tuch',
      image: null,
      path: '/produkt/tuch',
      price: 400,
      currency: 'CHF',
      left: 2,
      from: false,
      restricted: false,
      fixed: true,
    };
    for (const live of [true, false]) {
      const target = new URL(destination('https://creator.test', offer, 'e', live));
      expect(target.pathname).toBe(offer.path);
      expect(Object.fromEntries(target.searchParams)).toEqual({
        utm_medium: 'p',
        utm_campaign: 'e',
        utm_source: live ? 'ovateo-live' : 'ovateo-replay',
      });
    }
  });
});
