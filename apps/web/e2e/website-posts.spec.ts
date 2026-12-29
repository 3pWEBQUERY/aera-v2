import { join } from 'node:path';
import type { Website } from '@aera/core/website';
import { expect, expectAccessible, openArea, publishPage, send, shot, test, uploadFile } from './helpers';
import { expectClosedPanels, openWebsitePanel } from './website';

test('kombiniert Einzelbeitrag und Karten mit eigenen Inhalten, Reihenfolgen und Bildformaten', async ({
  page,
  isMobile,
}) => {
  test.setTimeout(120_000);
  page.setDefaultTimeout(10000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await page.emulateMedia({ colorScheme: 'dark' });
  const screenshots = process.env.SHOTS;
  const capture = async (element: ReturnType<typeof page.locator>, name: string) => {
    if (screenshots)
      await element.screenshot({
        path: join(screenshots, (isMobile ? 'handy-' : 'desktop-') + name + '.png'),
        scale: 'css',
      });
  };
  if (!isMobile) await page.setViewportSize({ width: 1680, height: 940 });
  const handle = await openArea(page);
  await publishPage(page);
  const stories = [
    [
      'atelier-kobalt.jpg',
      'Die Farbe der blauen Stunde',
      'Wir haben einen Nachmittag lang im Atelier Farben gemischt. Hier zeige ich dir die schönsten Varianten und wie du sie selbst ansetzen kannst.',
    ],
    [
      'fan-tram.jpg',
      'Wie aus der letzten Tram ein Song wurde',
      'Die Türen schliessen, ein Signal ertönt. Was passiert, wenn man jedes Geräusch einzeln aufnimmt und die Stadt selbst den Takt vorgibt?',
    ],
    [
      'weg-beitrag.jpg',
      'Hinter den Kulissen unserer neuen Serie am See',
      'Für die ersten Aufnahmen sind wir im Morgengrauen aufgebrochen. Hier findest du die Route und alle Bilder von unserem Wochenende.',
    ],
  ] as const;
  const ids: string[] = [];
  for (const [file, title, text] of stories) {
    const media_id = await uploadFile(page, 'public/beispiele/' + file);
    const { id } = await send(page, 'POST', '/posts', {
      type: 'image',
      title,
      blocks: [{ kind: 'paragraph', content: { text } }],
      media: [{ media_id, is_locked: false }],
      access: [{ kind: 'public' }],
    });
    await send(page, 'POST', '/posts/' + id + '/publish', {});
    ids.push(id);
  }
  await send(page, 'PUT', '/posts/' + ids[0] + '/reaction', { emoji: '❤️' });
  await send(page, 'POST', '/posts/' + ids[1] + '/comments', { body: 'Wann gibt es die ganze Aufnahme?' });
  const site: Website = {
    format: 1,
    type: 'classic',
    brand: 'Stadt & Klang',
    style: { bg: '#050505', ink: '#ffffff', color: '#b8adff', font: 'sans', r: 10, gap: 24, inset: 3 },
    pages: [
      {
        id: 'home',
        name: 'Start',
        slug: '',
        blocks: [{ id: 'intro', kind: 'hero', arrange: 'plain', title: 'Stadt & Klang', visible: true }],
      },
    ],
    nav: [],
    foot: [],
  };
  await send(page, 'PATCH', '/creators/me/website', { revision: 0, action: 'save', site });
  await page.goto('/studio/website');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const tools = page.locator('.we-tools');
  const structure = async () => {
    if (await button('Werkzeuge').isVisible()) await button('Werkzeuge').click();
    await page.locator('.we-tabs').getByRole('button', { name: 'Aufbau' }).click();
  };
  const checkWidth = async () => {
    expect(
      await tools.locator('.we-scroll').evaluate((el) => el.scrollWidth - el.clientWidth),
    ).toBeLessThanOrEqual(1);
  };
  await structure();
  await tools.locator('.we-section .we-fill').first().click();
  await expectClosedPanels(page);
  await openWebsitePanel(page, 'Titel & Text');
  await expect(tools.getByLabel('Überschrift', { exact: true })).toBeVisible();
  await checkWidth();
  if (isMobile) {
    await expect(button('Zur Seite')).toBeInViewport({ ratio: 1 });
    await expect(button('Veröffentlichen')).toBeInViewport({ ratio: 1 });
  }
  await page.evaluate(() => document.fonts.ready);
  await capture(tools, 'werkzeuge');
  if (screenshots && isMobile)
    await page.screenshot({ path: join(screenshots, 'handy-editor.png'), scale: 'css' });
  await shot(page, 'website-titelbereich');
  await button('Alle Abschnitte').click();
  await shot(page, 'website-aufbau');
  await tools.getByLabel('Abschnitt suchen').fill('Beitr');
  await expect(tools.locator('.we-add button')).toHaveCount(2);
  await tools.locator('.we-add').getByRole('button', { name: 'Beitrag', exact: true }).click();
  await expectClosedPanels(page);
  await openWebsitePanel(page, 'Inhalte auswählen');
  const source = tools.getByRole('combobox', { name: 'Beitrag anzeigen', exact: true });
  const current = tools.locator('.we-current-post');
  await expect(current).toContainText(stories[2][1]);
  await source.selectOption('manual');
  await tools.getByLabel('Fester Beitrag').selectOption('post:' + ids[1]);
  await expect(current).toContainText(stories[1][1]);
  await source.selectOption('popular');
  await expect(current).toContainText(stories[0][1]);
  await source.selectOption('discussed');
  await expect(current).toContainText(stories[1][1]);
  await checkWidth();
  await shot(page, 'website-einzelbeitrag');
  await structure();
  await tools.locator('.we-add').getByRole('button', { name: 'Beiträge', exact: true }).click();
  await expectClosedPanels(page);
  await openWebsitePanel(page, 'Inhalte auswählen');
  await tools.getByLabel('Reihenfolge').selectOption('popular');
  await tools.getByRole('slider', { name: /Anzahl/ }).press('ArrowLeft');
  await checkWidth();
  await openWebsitePanel(page, 'Karten gestalten');
  await tools.getByLabel('Textauszug anzeigen').uncheck();
  const grid = page.locator('.feature.posts');
  await expect(grid).not.toContainText(stories[0][2]);
  await tools.getByLabel('Textauszug anzeigen').check();
  await tools.getByLabel('Kartenstil').selectOption('classic');
  await expect(grid).not.toContainText(stories[0][2]);
  await tools.getByLabel('Kartenstil').selectOption('magazine');
  await expect(grid).toContainText(stories[0][2]);
  await shot(page, 'website-karten');
  if (await button('Zur Seite').isVisible()) await button('Zur Seite').click();
  await button('Veröffentlichen').click();
  await button('Jetzt veröffentlichen').click();
  await expect(page.locator('.we-status')).toHaveText('Veröffentlicht');
  if (!isMobile) await page.setViewportSize({ width: 1200, height: 950 });
  await page.goto('http://' + handle + '.localhost:3100');
  const featured = page.locator('.feature.featured-post');
  await expect(featured.locator('.ow-card')).toHaveCount(1);
  await expect(featured.locator('strong')).toHaveText(stories[1][1]);
  await expect(grid.locator('.ow-card')).toHaveCount(3);
  await expect(grid.locator('strong').first()).toHaveText(stories[0][1]);
  await expect(grid.locator('img')).toHaveCount(3);
  await expect(grid.locator('.ow-card').first()).toContainText(stories[0][2]);
  await expect(grid.locator('.ow-card').first()).toContainText(/\d{1,2}\. [\p{L}]+/u);
  for (const img of await page.locator('.feature img').all()) {
    await img.scrollIntoViewIfNeeded();
    await img.evaluate((el) => (el as HTMLImageElement).decode());
  }
  const cover = (await featured.locator('img').boundingBox())!;
  const title = (await featured.locator('strong').boundingBox())!;
  if (isMobile) expect(title.y).toBeGreaterThan(cover.y + cover.height - 1);
  else expect(title.x).toBeGreaterThan(cover.x + cover.width);
  const images = await grid
    .locator('img')
    .evaluateAll((list) => list.map((x) => x.getBoundingClientRect().top));
  expect(new Set(images).size).toEqual(isMobile ? 3 : 1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.mouse.move(0, 0);
  await expectAccessible(page);
  await shot(page, 'website-magazin', true);
  await capture(featured, 'beitrag');
  await capture(grid, 'beitraege');
  await featured.locator('a[href$="#kommentare"]').click();
  await expect(page.locator('#kommentare')).toBeInViewport();
  await expect(page.locator('.comment')).toContainText('Wann gibt es die ganze Aufnahme?');
  expect(errors).toEqual([]);
});
