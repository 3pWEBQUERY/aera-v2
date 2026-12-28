import { PAGE_LOCALES } from '@aera/core/translation';
import { expect, test } from './helpers';

test('liefert lokalisierte Hauptadressen und Vorschauen bereits im HTML aus', async ({ page, baseURL }) => {
  const origin = baseURL + '/';
  const sitemap = await (await page.request.get('/sitemap.xml')).text();
  expect(sitemap).not.toContain('/studio');
  await page.goto('/?utm_source=example');
  const canonical = page.locator('link[rel=canonical]');
  await expect(canonical).toHaveAttribute('href', origin);
  await expect(page.locator('link[hreflang=x-default]')).toHaveAttribute('href', origin);
  for (const key of PAGE_LOCALES) {
    const href = origin + '?sprache=' + key;
    await expect(page.locator(`link[hreflang=${key}]`)).toHaveAttribute('href', href);
    expect(sitemap).toContain(`<loc>${href}</loc>`);
  }
  const graph = JSON.parse((await page.locator('script[type="application/ld+json"]').textContent())!);
  expect(graph['@graph']).toContainEqual(
    expect.objectContaining({ '@type': 'WebSite', name: 'Ovateo', url: origin }),
  );
  const response = await page.request.get('/?sprache=fr&utm_source=x', {
    headers: { 'user-agent': 'Bingbot' },
  });
  const head = (await response.text()).split('</head>')[0]!;
  expect(head).toContain(`rel="canonical" href="${origin}?sprache=fr"`);
  expect(head).toContain('Ovateo – Abonnements et boutique');
  const image = await page.request.get('/vorschaubild?sprache=fr');
  expect(image.headers()['content-type']).toBe('image/png');
  await page.goto('/entdecken?sprache=en');
  await expect(canonical).toHaveAttribute('href', origin + 'entdecken?sprache=en');
  await expect(page.locator('meta[name=robots]')).not.toHaveAttribute('content', /noindex/);
  await page.goto('/entdecken?suche=privat');
  await expect(page.locator('meta[name=robots]')).toHaveAttribute('content', /noindex/);
});
