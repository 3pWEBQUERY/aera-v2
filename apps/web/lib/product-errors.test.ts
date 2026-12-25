import { expect, it } from 'vitest';
import { productFieldErrors } from './product-errors';

import { shopDe as de } from '../messages/shop-de';
import { shopEn as en } from '../messages/shop-en';

it('ordnet Pflichtfelder aus mehreren Speicherschritten dem Editor zu', () => {
  const errors = productFieldErrors(
    {
      license_keys: 'missing',
      file_media_ids: 'missing',
      'prices.0.amount_minor': 'too_small',
      cover_media_id: 'not_found',
    },
    undefined,
    'EUR',
    de,
  );
  expect(errors).toEqual({
    keys: expect.stringContaining('mindestens einen Schlüssel'),
    files: expect.stringContaining('mindestens eine Datei'),
    price: expect.stringContaining('EUR'),
    cover: expect.stringContaining('Bild'),
  });
});

it('nennt das fehlende Galeriebild und die konkrete Personalisierung', () => {
  const errors = productFieldErrors(
    {
      'goods.gallery.2': 'not_found',
      'goods.options.1.choices.3': 'too_small',
      'goods.variants.1.price': 'too_small',
      posts: 'not_found',
    },
    undefined,
    'USD',
    en,
  );
  expect(errors).toEqual({
    'goods.gallery': expect.stringContaining('Image 3'),
    'goods.options.1.choices': expect.stringContaining('comma-separated'),
    'goods.variants.1.price': expect.stringContaining('USD'),
    'goods.posts': expect.stringContaining('no longer available'),
  });
});
