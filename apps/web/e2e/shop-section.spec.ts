import { expect, expectAccessible, send, test } from './helpers';
import { openShop, visitor } from './shop';

test('ordnet den Shop unabhängig von den Mitgliedschaften an und behält seine Artikel', async ({
  page,
  isMobile,
}) => {
  test.setTimeout(120_000);
  const { home } = await openShop(page);
  await send(page, 'PATCH', '/creators/me/theme', { layout: 'banner' });
  const { id } = await send(page, 'POST', '/products', {
    kind: 'license_key',
    name: 'Notenheft',
    prices: [{ currency: 'CHF', model: 'fixed', amount_minor: 1000, billing_interval: 'once' }],
  });
  await send(page, 'POST', `/products/${id}/license-keys`, { keys: ['NOTE-01'] });
  await send(page, 'PATCH', `/products/${id}`, { status: 'published' });

  await page.goto('/seite');
  const saved = () => expect(page.locator('.save-note')).toHaveText('Gespeichert');
  const shop = page.locator('#abschnitt-shop');
  const offers = page.locator('#abschnitt-offers');
  const visible = shop.getByLabel('Shop auf der Seite anzeigen');
  await expect(shop.getByRole('button', { name: 'Notenheft: Produkt bearbeiten' })).toBeVisible();
  await expect(offers).not.toContainText('Notenheft');
  await expect(offers).toContainText('Backstage');
  await expect(shop).not.toContainText('Backstage');
  await shop.getByRole('textbox', { name: 'Titel des Abschnitts: Shop' }).fill('Meine Noten');
  await page.keyboard.press('Enter');
  if (isMobile) {
    const up = shop.getByRole('button', { name: 'Meine Noten nach oben' });
    await up.click();
    await up.click();
  } else {
    // Beide Griffe im Bild halten, damit der Browser vor dem Dragstart nicht zum Ziel scrollt.
    await page.setViewportSize({ width: 1280, height: 1440 });
    await page.locator('#abschnitt-posts').evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await shop.locator('.grip').dragTo(offers.getByRole('textbox'));
    await expect(offers.getByRole('textbox')).toHaveValue('Angebote');
  }
  await expect(page.locator('#abschnitt-shop + #abschnitt-offers')).toBeVisible();
  await saved();
  await page.reload();
  await expect(shop.getByRole('textbox')).toHaveValue('Meine Noten');
  await expect(page.locator('#abschnitt-shop + #abschnitt-offers')).toBeVisible();
  await expectAccessible(page);

  const fan = await visitor(page);
  const site = fan.page;
  await site.goto(home);
  await expect(site.locator('#abschnitt-shop + #abschnitt-offers')).toBeVisible();
  await expect(site.locator('.cp-tabs a[href="#abschnitt-shop"]')).toHaveText('Meine Noten');
  await expect(site.locator('#abschnitt-shop h2')).toHaveText('Meine Noten');
  await site
    .locator('#abschnitt-shop')
    .getByRole('link', { name: /Notenheft/ })
    .click();
  await expect(site.getByRole('link', { name: 'Weiter einkaufen' })).toHaveAttribute(
    'href',
    home + '#abschnitt-shop',
  );

  await visible.uncheck();
  await saved();
  await site.goto(home);
  await expect(site.locator('#abschnitt-shop, a[href="#abschnitt-shop"]')).toHaveCount(0);
  await expect(site.locator('#abschnitt-offers')).toContainText('Backstage');
  await page.reload();
  await expect(visible).not.toBeChecked();
  await visible.check();
  await offers.getByRole('button', { name: 'Angebote entfernen' }).click();
  await saved();
  await site.reload();
  await expect(site.locator('#abschnitt-shop')).toContainText('Notenheft');
  await expect(site.locator('#abschnitt-offers')).toHaveCount(0);

  await shop.getByRole('button', { name: 'Meine Noten entfernen' }).click();
  await saved();
  await site.reload();
  await expect(site.locator('#abschnitt-shop')).toHaveCount(0);
  await page.getByRole('button', { name: 'Abschnitt hinzufügen' }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /^Shop / })
    .click();
  await saved();
  await site.reload();
  await expect(site.locator('#abschnitt-shop')).toContainText('Notenheft');
  await expect(site.locator('#abschnitt-offers')).toHaveCount(0);
  await fan.context.close();
});
