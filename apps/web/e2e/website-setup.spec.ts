import type { Website } from '@aera/core/website';
import { expect, openArea, publishPage, send, shot, test } from './helpers';
import { openShop } from './shop';

test('führt aus leeren Abschnitten in die Einrichtung und behält ungesicherte Inhalte', async ({
  page,
  isMobile,
}) => {
  test.setTimeout(90_000);
  await openArea(page);
  await publishPage(page);
  await page.goto('/studio/website');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const add = async (name: string) => {
    if (await button('Werkzeuge').isVisible()) await button('Werkzeuge').click();
    await page.locator('.we-tabs').getByRole('button', { name: 'Aufbau' }).click();
    await page.locator('.we-add').getByRole('button', { name, exact: true }).click();
    if (isMobile) await button('Zur Seite').click();
    return page.locator('.we-viewport .site-block').last();
  };
  const quote = await add('Zitat');
  await quote.getByRole('button', { name: 'Text eingeben' }).click();
  await expect(page.getByLabel('Zitat', { exact: true })).toBeVisible();
  await page.getByLabel('Zitat', { exact: true }).fill('Ein guter Anfang');
  await expect(quote.locator('[data-setup]')).toHaveCount(0);
  const gallery = await add('Galerie');
  await gallery.getByRole('button', { name: 'Fotos auswählen' }).click();
  await expect(button('+ Foto hinzufügen')).toBeVisible();
  const chat = await add('Chat');
  await expect(chat.getByRole('link', { name: /Chat einrichten/ })).toHaveAttribute('href', '/studio/chat');
  await expect(chat.getByRole('link', { name: /Chat einrichten/ })).toBeInViewport();
  await shot(page, 'editor-chat');
  const tab = page.waitForEvent('popup');
  await chat.getByRole('link', { name: /Chat einrichten/ }).click();
  const setup = await tab;
  await setup.waitForURL('**/studio/chat');
  await send(setup, 'POST', '/forums', { kind: 'chat', name: 'Erster Kanal', titles_public: true });
  await setup.close();
  await page.bringToFront();
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(chat).toContainText('Erster Kanal', { timeout: 15000 });
  await expect(page.locator('.we-viewport blockquote').last()).toContainText('Ein guter Anfang');
  await expect(page.locator('.we-status')).toHaveText('Ungesichert');
  await shot(page, 'editor-kanal');
  await button('Entwurf sichern').click();
  await expect(page.locator('.we-status')).toHaveText('Entwurf gesichert');
  await page.reload();
  await expect(chat).toContainText('Erster Kanal');
  await expect(page.locator('.we-viewport blockquote').last()).toContainText('Ein guter Anfang');
});

test('liefert ohne Shop-Abschnitt keinen Ersatzbalken und behält den Produkt-Rückweg', async ({ page }) => {
  test.setTimeout(90_000);
  const { home } = await openShop(page);
  const product = await send(page, 'POST', '/products', {
    kind: 'license_key',
    name: 'Katalog',
    prices: [{ currency: 'CHF', model: 'fixed', amount_minor: 1200, billing_interval: 'once' }],
  });
  await send(page, 'POST', '/products/' + product.id + '/license-keys', { keys: ['KATALOG-1'] });
  await send(page, 'PATCH', '/products/' + product.id, { status: 'published' });
  const path = '/creators/me/website';
  const { revision, basis, targets } = await (await page.request.get('/v1' + path)).json();
  const site: Website = {
    format: 1,
    type: 'split',
    brand: 'Atelier',
    style: { bg: '#ffffff', ink: '#172233', color: '#204060', font: 'sans', r: 10, gap: 24 },
    pages: [
      {
        id: 'home',
        name: 'Start',
        slug: '',
        blocks: [
          { id: 'hero', kind: 'hero', arrange: 'split', title: 'Atelier', visible: true },
          { id: 'text', kind: 'text', title: 'Aktuelles', visible: true },
        ],
      },
    ],
    nav: [],
    foot: [],
  };
  await send(page, 'POST', path + '/publish', { site, revision, basis });
  await page.goto(home + '/#abschnitt-shop');
  await expect(page.getByRole('heading', { name: 'Aktuelles' })).toBeVisible();
  await expect(page.locator('#abschnitt-shop, .ow-jump, .ow-blocks a[href$="/shop"]')).toHaveCount(0);
  const target = targets.find((d: { key: string }) => d.key === 'product:' + product.id);
  await page.goto(home + target.path);
  await expect(page.locator('.product-bar > a').first()).toHaveAttribute('href', home + '/shop');
  await page.locator('.product-bar > a').first().click();
  await expect(page.locator('.shelf')).toContainText('Katalog');
});
