import { expect, it } from 'vitest';
import { namecheapLink } from './namecheap';

const search = 'https://www.namecheap.com/domains/domain-name-search/';

it.each([
  undefined,
  '',
  ' ',
  search,
  'invalid',
  'javascript:void(0)',
  'http://example.org',
  'https://user:pass@example.org',
])('verlinkt bei %s direkt zur Domainsuche ohne Provisionshinweis', (configured) => {
  expect(namecheapLink(configured)).toEqual({ href: search, sponsored: false });
});

it('behält den vollständigen Partnerlink bei und aktiviert den Provisionshinweis', () => {
  const href = 'https://partner.example/namecheap?ref=ovateo&url=https%3A%2F%2Fwww.namecheap.com%2F';
  expect(namecheapLink(href)).toEqual({ href, sponsored: true });
});
