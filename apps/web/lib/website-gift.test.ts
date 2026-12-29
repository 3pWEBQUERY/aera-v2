import { createElement, type ComponentProps } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import type { Website } from '@aera/core/website';
import { GiftSpotlight } from '../components/website/gift-spotlight';
import type { BuyButton } from '../components/checkout/context';
import type { PublicPage, Tier } from './types';

vi.mock('@/lib/images', () => ({ mediaPath: (id: string) => '/v1/images/' + id + '/display' }));
vi.mock('../components/i18n', async () => {
  const { de } = await import('../messages/de');
  return { useMessages: () => de };
});
vi.mock('../components/checkout/context', () => ({
  BuyButton: ({ children, item, preview }: ComponentProps<typeof BuyButton>) =>
    createElement('button', { disabled: preview, 'data-checkout': JSON.stringify(item) }, children),
}));

const tier = {
  id: 'ca4340c4-5f94-4293-9b80-c82d67105376',
  name: 'Backstage',
  status: 'published',
  giftable: true,
  member_limit: null,
  prices: [
    { billing_interval: 'year', currency: 'USD' },
    { billing_interval: 'month', currency: 'EUR' },
    { billing_interval: 'month', currency: 'CHF' },
  ],
} as Tier;

function render(gift?: NonNullable<Website['article']>['gift'], tiers = [tier], handle = 'gamex') {
  const page = { tiers, creator: { handle, default_currency: 'CHF' } } as PublicPage;
  const site = { article: { gift } } as Website;
  return renderToStaticMarkup(createElement(GiftSpotlight, { page, site, preview: true }));
}

it('übergibt nur die verfügbaren Monatswährungen und die gewählte Stufe an die Geschenkkasse', () => {
  const id = '20ab9538-240a-43cc-b4cc-bf4d2dbdb59c';
  const html = render({ tier: id, months: 6, text: 'Zugang schenken' }, [tier, { ...tier, id }]);
  expect(html).toContain('disabled');
  expect(html).toContain('Zugang schenken');
  expect(html).not.toContain('Geschenk-Mitgliedschaft');
  expect(html).toContain('6 Monate');
  expect(html.replaceAll('&quot;', '"')).toContain(
    JSON.stringify({ kind: 'gift', id, currency: 'CHF', currencies: ['EUR', 'CHF'], months: 6 }),
  );
});

it('beschränkt das Motiv auf GameX und erlaubt ein eigenes Bild oder eine Karte ohne Bild', () => {
  expect(render()).toContain('/images/gamex-gift.webp');
  expect(render(undefined, [tier], 'atelier')).not.toContain('/images/gamex-gift.webp');
  expect(render({ showImage: false })).not.toContain('<img');
  expect(render({ image: tier.id })).toContain('/v1/images/' + tier.id + '/display');
});

it('blendet die Karte bei fehlender Freigabe oder ungültiger Auswahl aus', () => {
  expect(render({ visible: false })).toBe('');
  expect(render({ tier: 'entfernt' })).toBe('');
  for (const patch of [
    { status: 'draft' as const },
    { giftable: false },
    { member_limit: 5 },
    { prices: [tier.prices[0]!] },
  ])
    expect(render(undefined, [{ ...tier, ...patch }])).toBe('');
});
