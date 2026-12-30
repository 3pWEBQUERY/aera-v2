import { expect, it } from 'vitest';
import { socialTabs } from '@aera/core/website';
import { PROMO_PARAM } from '@aera/core/promo';
import { afterBank, checkoutLogin } from '../components/checkout/return';
import { creatorReturn } from './paths';

it.each(socialTabs)('behält beim Checkout auf einer Unterseite den Reiter %s', (tab) => {
  const address = new URL(
    `https://mira.example.com/news?ansicht=${tab}&kasse=secret&redirect_status=succeeded`,
  );
  expect(creatorReturn('mira', address)).toBe(`/c/mira/news?ansicht=${tab}`);
  expect(afterBank('mira', address).href).toBe(`https://mira.example.com/news?ansicht=${tab}`);
});

it('behält beim Wechsel der Domain und beim erneuten Anmelden die Diskussion und den Rabattcode', () => {
  const address = new URL('https://mira.example.com/beitrag/musik?ansicht=feed&kasse=secret#kommentare');
  expect(checkoutLogin('mira', address, 'MIRA')).toBe(
    `/c/mira/beitrag/musik?ansicht=feed&${PROMO_PARAM}=MIRA#kommentare`,
  );
  address.pathname = '/c/mira/beitrag/musik';
  expect(creatorReturn('mira', address)).toBe('/c/mira/beitrag/musik?ansicht=feed#kommentare');
  expect(afterBank('mira', address).hash).toBe('#kommentare');
});

it('lässt nur bekannte Reiter und Sprungmarken zu und erhält die bestehende Rückkehr ins Vereinsheft', () => {
  const hidden = afterBank(
    'mira',
    new URL('https://mira.example.com/?ansicht=studio&sammlung=0&kasse=key#token'),
  );
  expect(hidden.href).toBe('https://mira.example.com/?sammlung=0');
  const book = afterBank(
    'mira',
    new URL(
      'https://example.com/c/mira/vereinsheft/club?kasse=key&episode=12&stand=abc&section=paper&detail=a',
    ),
  );
  expect(book.search).toBe('?episode=12&stand=abc&section=paper&detail=a');
});
