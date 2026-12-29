import { expect, it } from 'vitest';
import { briefFile, campaignFile, openCampaignFile, openBriefFile } from './sponsor-desktop';
import { sponsorPrice } from './sponsoring';

it('round-trips all eight fields without relying on localised separators or exporting browser metadata', () => {
  const original = {
    brand: 'Atelier',
    goal: '🥇\n\nAudience\n\nDetail',
    audience: '読者',
    timing: 'April',
    budget: '1’500 CHF',
    rights: '🇨🇭',
    field: 'podcast',
    deliverables: 'Zwölf Gespräche',
  };
  const mixed = { ...original, cookie: 'do-not-export', id: 'not-a-field' };
  const file = briefFile(mixed);
  expect(file).not.toContain('do-not-export');
  expect(file).not.toContain('not-a-field');
  expect(openBriefFile(file, ['podcast'])).toEqual(original);
});

it('never truncates or imports malformed or unrecognised briefing files', () => {
  const text = briefFile({ goal: '🙂'.repeat(600), field: 'art' });
  expect(() => briefFile({ goal: '🙂'.repeat(601) })).toThrow();
  expect(() => briefFile({ goal: 'a\0b' })).toThrow();
  expect(() => briefFile({ goal: '\ud800' })).toThrow();
  expect(() => openBriefFile(text, ['podcast'])).toThrow();
  expect(() => openBriefFile(text + ' '.repeat(64_001), ['art'])).toThrow();
  expect(() => openBriefFile(text.replace('/1', '/2'), ['art'])).toThrow();
  expect(() => openBriefFile(text.replace('"data":{', '"data":{"id":"unexpected",'), ['art'])).toThrow();
});

it('keeps the latest edits and terms of an unpublished campaign, never its identity or revision', () => {
  const form = new FormData();
  for (const [key, value] of Object.entries({
    brand: 'Atelier',
    title: 'Zwei Folgen',
    field: 'art',
    brief: 'Kunst im Gespräch',
    budget: '1’500.25',
    currency: 'EUR',
    months: '3',
    exclusive: 'on',
    deadline: '2027-04-05',
    destination: 'https://example.org/',
    id: 'internal',
    revision: '42',
    consent: 'yes',
    ticket: 'secret',
  }))
    form.set(key, value);
  expect(JSON.parse(campaignFile(form, sponsorPrice))).toEqual({
    format: 'ovateo-campaign/1',
    data: {
      brand: 'Atelier',
      title: 'Zwei Folgen',
      field: 'art',
      brief: 'Kunst im Gespräch',
      deliverables: '',
      rights: '',
      budget: 150025,
      currency: 'EUR',
      months: 3,
      exclusive: true,
      deadline: '2027-04-05',
      destination: 'https://example.org/',
    },
  });
  form.set('destination', 'https://name:pass@example.org/');
  expect(() => campaignFile(form, sponsorPrice)).toThrow();
  form.delete('destination');
  form.set('budget', '5.000.0');
  expect(() => campaignFile(form, sponsorPrice)).toThrow();
  form.delete('budget');
  form.delete('exclusive');
  expect(JSON.parse(campaignFile(form, sponsorPrice)).data).toMatchObject({ budget: 0, exclusive: false });
});

it('restores a Mac campaign into a new form only, with proper cents and defaults for omitted terms', () => {
  const data = {
    brand: 'Studio',
    title: 'Draft',
    field: 'art',
    brief: '',
    deliverables: '',
    rights: '',
    budget: 101,
    currency: 'EUR',
    deadline: '2027-03-01',
  };
  const load = (extra = {}) =>
    openCampaignFile(
      JSON.stringify({ format: 'ovateo-campaign/1', data: { ...data, ...extra } }),
      ['art'],
      ['EUR'],
    );
  expect(load()).toMatchObject({
    values: { budget: '1.01', months: '1', destination: '' },
    exclusive: false,
  });
  expect(load({ exclusive: true, months: 6 })).toMatchObject({ values: { months: '6' }, exclusive: true });
  for (const bad of [
    { id: 'other' },
    { deadline: '2027-02-30' },
    { budget: -5 },
    { months: 13 },
    { destination: 'javascript:alert(1)' },
  ]) {
    expect(() => load(bad)).toThrow();
  }
});
