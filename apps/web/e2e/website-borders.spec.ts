import { join } from 'node:path';
import type { Website } from '@aera/core/website';
import { expect, send, shot, test, uploadFile } from './helpers';
import { openShop } from './shop';

test('vererbt Rahmen und Trennlinien und lässt sie im Shop separat einschalten', async ({
  page,
  isMobile,
}) => {
  test.setTimeout(120_000);
  if (!isMobile) await page.setViewportSize({ width: 1840, height: 980 });
  await page.emulateMedia({ colorScheme: 'dark' });
  const { home } = await openShop(page);
  const media_id = await uploadFile(page, 'public/beispiele/atelier-kobalt.jpg');
  const post = await send(page, 'POST', '/posts', {
    type: 'image',
    title: 'Die Farbe der blauen Stunde',
    blocks: [
      { kind: 'paragraph', content: { text: 'Drei Pigmente, mit denen ich das Abendlicht einfange.' } },
    ],
    media: [{ media_id, is_locked: false }],
    access: [{ kind: 'public' }],
  });
  await send(page, 'POST', '/posts/' + post.id + '/publish', {});
  const product = await send(page, 'POST', '/products', {
    kind: 'license_key',
    name: 'Digitale Farbpalette für Procreate',
    prices: [{ currency: 'CHF', model: 'fixed', amount_minor: 1200, billing_interval: 'once' }],
  });
  await send(page, 'POST', '/products/' + product.id + '/license-keys', { keys: ['KOBALT-1'] });
  await send(page, 'PATCH', '/products/' + product.id, { status: 'published' });
  const site: Website = {
    format: 1,
    type: 'split',
    brand: 'Atelier Kobalt',
    sticky: true,
    style: { bg: '#121416', ink: '#faf9f8', color: '#b6c9fb', font: 'sans', r: 10, gap: 24, inset: 4 },
    pages: [
      {
        id: 'home',
        name: 'Start',
        slug: '',
        blocks: [
          {
            id: 'intro',
            kind: 'hero',
            arrange: 'split',
            title: 'Atelier Kobalt',
            text: 'Malerei und Druckgrafik aus Zürich.',
            button: 'Beiträge entdecken',
            target: 'hub:posts',
            visible: true,
          },
          {
            id: 'news',
            kind: 'posts',
            title: 'Aus dem Atelier',
            visible: true,
            view: 'grid',
            cols: 1,
            limit: 1,
            postStyle: 'magazine',
            cardBackground: true,
          },
          {
            id: 'shop',
            kind: 'shop',
            title: 'Shop',
            visible: true,
            view: 'grid',
            cols: 1,
            cardBackground: false,
          },
          { id: 'club', kind: 'club', title: 'Mitgliedschaft', visible: true, view: 'grid' },
          {
            id: 'faq',
            kind: 'faq',
            title: 'Häufige Fragen',
            visible: true,
            view: 'grid',
            entries: [{ heading: 'Wann öffnet das Atelier?', body: 'Jeden Samstag ab zehn Uhr.' }],
          },
        ],
      },
    ],
    nav: [],
    foot: [],
  };
  await send(page, 'PATCH', '/creators/me/website', { revision: 0, action: 'save', site });
  await page.goto('/studio/website');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const closeTools = async () => {
    if (await button('Zur Seite').isVisible()) await button('Zur Seite').click();
  };
  const panel = async (title: string) => {
    const summary = page.locator('.we-tools .we-group > summary').filter({ hasText: title });
    const group = summary.locator('..');
    if ((await group.getAttribute('open')) === null) await summary.click();
    return group;
  };
  const intro = page.locator('[data-block="intro"]');
  const news = page.locator('[data-block="news"]');
  const magazine = news.locator('[data-layout][data-background] > div');
  const shop = page.locator('[data-block="shop"]');
  const item = shop.locator('.ow-card');
  const club = page.locator('[data-block="club"]');
  const faq = page.locator('[data-block="faq"]');

  // Ohne gespeicherte Einstellungen bleiben Karten umrahmt, die Abschnitte sind offen.
  await expect(shop).toHaveCSS('border-bottom-width', '0px');
  await expect(item).toHaveCSS('border-top-width', '1px');
  await expect(magazine.locator('img')).toHaveCSS('outline-width', '1px');
  await intro.locator('h1').click();
  await button('Bild auswählen').click();
  await page
    .getByLabel('Neues öffentliches Bild hochladen')
    .setInputFiles(join(import.meta.dirname, '../public/beispiele/atelier-kobalt-hoch.jpg'));
  await intro.locator('img.hero-photo').evaluate((el: HTMLImageElement) => el.decode());
  await page.locator('.we-tabs').getByRole('button', { name: 'Stil' }).click();
  const style = await panel('Rahmen & Trennlinien');
  const lines = style.getByLabel('Trennlinien anzeigen');
  await expect(lines).not.toBeChecked();
  await lines.check();
  await expect(news).toHaveCSS('border-bottom-width', '1px');
  await lines.uncheck();
  await style.getByLabel('Kartenrahmen anzeigen').uncheck();
  await closeTools();
  await expect(item).toHaveCSS('border-top-width', '0px');

  // Mit der Tastatur vom ersten Link zum zuvor ausgeblendeten Bearbeiten-Button.
  await page.mouse.move(0, 0);
  await intro.locator('.hero-actions a').focus();
  await page.keyboard.press('Shift+Tab');
  const edit = intro.getByRole('button', { name: 'Bearbeiten', exact: true });
  await expect(edit).toBeFocused();
  await expect(edit).toHaveCSS('opacity', '1');
  const belowMenu = async (chip: typeof edit) => {
    const header = (await page.locator('.we-viewport .ow-head').boundingBox())!;
    await expect
      .poll(async () => (await chip.boundingBox())!.y)
      .toBeGreaterThanOrEqual(header.y + header.height);
  };
  await belowMenu(edit);
  await page.evaluate(() => document.fonts.ready);
  if (!isMobile) {
    await intro.hover();
    await edit.blur();
    await expect(edit).toHaveCSS('opacity', '1');
  }
  await shot(page, 'website-rahmen-editor');
  if (!isMobile) {
    await news.locator('h2').hover();
    const editNews = news.getByRole('button', { name: 'Bearbeiten', exact: true });
    await expect(editNews).toHaveCSS('opacity', '1');
    await belowMenu(editNews);
    await page.locator('.we-viewport').evaluate((el) => el.scrollBy(0, 120));
    await expect(editNews).toHaveCSS('opacity', '1');
    await belowMenu(editNews);
  }
  if (isMobile) {
    await shop.locator('h2').click();
  } else {
    await item.hover();
    await expect(item).toHaveCSS('border-top-width', '0px');
    const editShop = shop.getByRole('button', { name: 'Bearbeiten', exact: true });
    await expect(editShop).toHaveCSS('opacity', '1');
    await editShop.click();
  }
  const design = await panel('Gestaltung');
  const shopBorder = design.getByLabel('Kartenrahmen anzeigen');
  const shopDivider = design.getByLabel('Trennlinie anzeigen');
  await shopBorder.check();
  await shopDivider.check();
  await design.getByRole('button', { name: 'Stilvorgabe übernehmen' }).click();
  await expect(shopBorder).not.toBeChecked();
  await expect(shopDivider).not.toBeChecked();
  await shopBorder.check();
  await shopDivider.check();
  await closeTools();

  async function check() {
    await expect(page.locator('.ov-page .ow-head')).toHaveCSS('border-bottom-width', '0px');
    await expect(shop).toHaveCSS('border-bottom-width', '1px');
    await expect(item).toHaveCSS('border-top-width', '1px');
    await expect(item).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    for (const section of [news, club, faq]) await expect(section).toHaveCSS('border-bottom-width', '0px');
    await expect(magazine).toHaveCSS('border-top-width', '0px');
    await expect(magazine).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect(magazine.locator('img')).toHaveCSS('outline-width', '0px');
    await expect(club.locator('.offer').first()).toHaveCSS('border-top-width', '0px');
    await expect(faq.locator('details')).toHaveCSS('border-top-width', '0px');
  }
  await check();
  await button('Veröffentlichen').click();
  await button('Jetzt veröffentlichen').click();
  await expect(page.locator('.we-status')).toHaveText('Veröffentlicht');
  await page.goto(home);
  await check();
  await expect(page.locator('.edit-chip')).toHaveCount(0);
  await shot(page, 'website-rahmen');
});
