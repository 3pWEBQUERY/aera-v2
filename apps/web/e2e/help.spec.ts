import { expect, expectAccessible, shot, test } from './helpers';

test('Das Hilfecenter liegt auf einer eigenen Domain und führt zurück ins Studio', async ({
  page,
  baseURL,
}) => {
  const origin = baseURL!.replace('://', '://help.');
  await page.goto('/hilfe');
  await expect(page).toHaveURL(origin + '/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Wie können wir');
  await page.evaluate(() => document.fonts.ready);
  await shot(page, 'hilfe');
  await expectAccessible(page);
  const search = page.getByRole('searchbox');
  await search.fill('namecheap');
  await page
    .getByRole('link', { name: /Eigene Domain bei Namecheap/ })
    .first()
    .click();
  await expect(page).toHaveURL(origin + '/artikel/eigene-domain');
  await expect(page.getByRole('link', { name: 'DNS-Einträge anzeigen' })).toHaveAttribute(
    'href',
    baseURL + '/studio/domain',
  );
  await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href', page.url());
  await shot(page, 'hilfe-artikel');
  await expectAccessible(page);
  await page.goto(origin + '/');
  await page.getByText('Themen entdecken').click();
  await expect(page.locator('.hc-grid a')).toHaveCount(8);
  await expect(page.locator('.hc-header')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await shot(page, 'hilfe-themen');
  await page.getByRole('button', { name: 'Mein Konto' }).click();
  await page.getByRole('link', { name: 'Anmeldung & Sicherheit' }).click();
  await page.getByRole('link', { name: 'Zwei-Faktor-Anmeldung einrichten' }).click();
  await expect(page).toHaveURL(origin + '/artikel/zweiter-faktor');
  await page.getByRole('link', { name: 'Zur Suche' }).click();
  await search.fill('2FA');
  await search.press('Enter');
  await expect(
    page.getByRole('main').getByRole('link', { name: 'Zwei-Faktor-Anmeldung einrichten' }),
  ).toBeVisible();
  await search.fill('xxyyz');
  await search.press('Enter');
  await expect(page.getByRole('heading', { name: /Keine Treffer/ })).toBeVisible();
  await expectAccessible(page);
  const robots = await page.request.get(origin + '/robots.txt');
  expect(await robots.text()).toContain('Sitemap: ' + origin + '/sitemap.xml');
  const map = await page.request.get(origin + '/sitemap.xml');
  expect(await map.text()).toContain(origin + '/artikel/social-media');
  expect((await page.request.get(origin + '/artikel/gibts-nicht')).status()).toBe(404);
});
