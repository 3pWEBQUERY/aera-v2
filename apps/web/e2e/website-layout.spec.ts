import type { Website } from '@aera/core/website';
import type { Page } from '@playwright/test';
import { expect, openArea, PHOTO, publishPage, send, test } from './helpers';
import { openWebsitePanel } from './website';

// Im Studio scrollt nur die Vorschau. Auf der veröffentlichten Seite scrollt das Fenster.
async function checkSplit(page: Page) {
  const image = page.locator('.hero.split .hero-photo');
  const gap = () =>
    image.evaluate((el) => {
      const viewport = el.closest('.we-viewport');
      const bottom = viewport?.getBoundingClientRect().bottom ?? window.innerHeight;
      const header = el.closest('.website')!.querySelector('.ow-head')!;
      const top =
        getComputedStyle(header).position === 'sticky'
          ? header.getBoundingClientRect().bottom
          : (viewport?.getBoundingClientRect().top ?? 0);
      const photo = el.getBoundingClientRect();
      return Math.max(Math.abs(photo.top - top), Math.abs(photo.bottom - bottom));
    });
  await expect.poll(gap).toBeLessThan(2);
  const first = page.locator('[data-block="teil-1"]');
  const before = (await first.boundingBox())!;
  const left = (await image.boundingBox())!;
  expect(Math.abs(before.x - left.x - left.width)).toBeLessThan(2);
  await image.evaluate((el) =>
    (el.closest('.we-viewport') ?? window).scrollTo({ top: 500, behavior: 'instant' }),
  );
  await expect.poll(async () => (await first.boundingBox())!.y).toBeLessThan(before.y - 400);
  await expect.poll(gap).toBeLessThan(2);
  await image.evaluate((el) =>
    (el.closest('.we-viewport') ?? window).scrollTo({ top: 100000, behavior: 'instant' }),
  );
  await expect(page.locator('.ow-foot')).toBeInViewport();
  const foot = (await page.locator('.ow-foot').boundingBox())!;
  expect(Math.abs(foot.x - before.x)).toBeLessThan(2);
  await expect.poll(gap).toBeLessThan(2);
}

test('hält den geteilten Titelbereich mit Kanälen fest und übernimmt Menü, Titel und Fusszeile', async ({
  page,
  isMobile,
}) => {
  test.setTimeout(80000);
  if (!isMobile) await page.setViewportSize({ width: 1800, height: 980 });
  const handle = await openArea(page);
  await publishPage(page);
  const profile = 'https://www.instagram.com/mira.vale';
  await send(page, 'PATCH', '/creators/me/theme', {
    social_links: [{ network: 'instagram', url: profile }],
  });
  const sections = Array.from({ length: 8 }, (_, i) => ({
    id: 'teil-' + (i + 1),
    title: 'Kapitel ' + (i + 1),
    kind: 'text' as const,
    visible: true,
    text: 'Unterwegs am See. '.repeat(30),
    titleSize: 28,
    titleColor: '#204060',
  }));
  const site: Website = {
    format: 1,
    type: 'split',
    brand: 'Atelier',
    style: { bg: '#ffffff', ink: '#172233', color: '#204060', font: 'sans', r: 10, gap: 50, inset: 4 },
    sticky: true,
    menuStyle: 'compact',
    nav: sections.map(({ id, title }) => ({ id, label: title, target: 'anchor:home:' + id })),
    pages: [
      {
        id: 'home',
        slug: '',
        name: 'Start',
        blocks: [
          {
            id: 'titel',
            kind: 'hero',
            arrange: 'split',
            visible: true,
            title: 'Am See',
            titleSize: 35,
            button: 'Lesen',
            target: 'anchor:home:teil-1',
          },
          ...sections,
          { id: 'bio', kind: 'bio', align: 'right', visible: true, title: 'Über mich', text: 'Mein Atelier' },
          {
            id: 'tipps',
            kind: 'faq',
            align: 'center',
            visible: true,
            title: 'Tipps',
            view: 'slider',
            cols: 1,
            sliderNav: 'title',
            entries: [
              { heading: 'Wann?', body: 'Morgen' },
              { heading: 'Wo?', body: 'Am See' },
            ],
          },
        ],
      },
    ],
    foot: [{ id: 'start', label: 'Zur Startseite', target: 'page:home' }],
    footerTitleSize: 26,
    footerTitleColor: '#d6edff',
    footerText: 'Jeden Freitag geöffnet',
    footerTextSize: 18,
    footerBackground: '#172233',
    footerColor: '#ffffff',
  };
  await send(page, 'PATCH', '/creators/me/website', { revision: 0, action: 'save', site });
  await page.goto('/studio/website');
  const menu = page.locator('.ow-menu summary');
  const entries = page.locator('.ow-menu nav a');
  const rows = () => entries.evaluateAll((links) => links.map((a) => a.getBoundingClientRect().top));
  await expect(page.locator('.hero.split .cp-channels')).toBeVisible();
  await menu.click();
  await expect(entries).toHaveCount(sections.length);
  expect(new Set(await rows()).size).toBe(sections.length);
  await menu.click();
  if (!isMobile) await checkSplit(page);

  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await page.locator('.hero.split h1').click();
  await openWebsitePanel(page, 'Titel gestalten');
  const titleSize = page.getByRole('spinbutton', { name: 'Titelgrösse in px' });
  await expect(titleSize).toHaveValue('35');
  await page.getByRole('slider', { name: /Titelgrösse in px/ }).press('ArrowRight');
  await expect(titleSize).toHaveValue('36');
  await page.getByLabel('Titelfarbe').fill('#ffd890');
  await openWebsitePanel(page, 'Bilder');
  await button('Bild auswählen').click();
  await page.getByLabel('Neues öffentliches Bild hochladen').setInputFiles(PHOTO);
  await expect(page.locator('.hero.split img.hero-photo')).toHaveCount(1);
  await openWebsitePanel(page, 'Kanäle');
  await page.getByLabel('Position im Titelbereich').selectOption('title');
  const instagram = page.getByRole('checkbox', { name: 'Instagram' });
  await instagram.uncheck();
  await expect(page.locator('.cp-channels')).toHaveCount(0);
  await instagram.check();
  await openWebsitePanel(page, 'Gestaltung');
  const alignment = page.getByRole('combobox', { name: 'Ausrichtung', exact: true });
  for (const [value, position] of [
    ['right', 'end'],
    ['left', 'start'],
    ['center', 'center'],
  ] as const) {
    await alignment.selectOption(value);
    await expect(page.locator('.hero.split .hero-content')).toHaveCSS('justify-items', position);
    await expect(page.locator('.hero.split h1')).toHaveCSS('text-align', value);
  }
  if (await button('Werkzeuge').isVisible()) await button('Werkzeuge').click();
  await page.locator('.we-tabs').getByRole('button', { name: 'Stil' }).click();
  await page
    .locator('.we-group summary')
    .filter({ hasText: /^Header & Navigation$/ })
    .click();
  const height = page.getByRole('spinbutton', { name: 'Headerhöhe in px' });
  const slider = page.getByRole('slider', { name: 'Headerhöhe in px' });
  await height.fill('112');
  await expect(slider).toHaveValue('112');
  await slider.press('ArrowRight');
  await expect(height).toHaveValue('113');
  const header = page.locator('.ow-head');
  await expect(header).toHaveCSS('min-height', '113px');
  await page.getByRole('button', { name: 'Headerhöhe zurücksetzen' }).click();
  await expect(height).toHaveValue('');
  await height.fill('96');
  await page.getByLabel('Header-Hintergrund').fill('#203448');
  await page.getByLabel('Header-Textfarbe').fill('#f3faff');
  await page.getByLabel('Trennlinie unter dem Header').check();
  await page.getByRole('spinbutton', { name: 'Menüschrift in px' }).fill('19');
  await expect(header).toHaveCSS('background-color', 'rgb(32, 52, 72)');
  await expect(header).toHaveCSS('color', 'rgb(243, 250, 255)');
  await expect(menu).toHaveCSS('font-size', '19px');
  await expect(header).toHaveCSS('border-bottom-width', '1px');
  const direction = page.getByLabel('Ausrichtung im Kompaktmenü');
  await expect(direction).toHaveValue('vertical');
  await direction.selectOption('horizontal');
  if (!isMobile) {
    const pin = page.getByLabel('Menü oben fixieren');
    await pin.uncheck();
    await page.locator('.we-viewport').evaluate((el) => {
      el.scrollTop = 0;
    });
    await checkSplit(page);
    await pin.check();
  }
  await page
    .locator('.we-group summary')
    .filter({ hasText: /^Fusszeile$/ })
    .click();
  await page.getByLabel('Titel der Fusszeile').fill('Im Atelier');
  if (await button('Zur Seite').isVisible()) await button('Zur Seite').click();
  await button('Veröffentlichen').click();
  await button('Jetzt veröffentlichen').click();
  await expect(page.locator('.we-status')).toHaveText('Veröffentlicht');

  await page.goto('http://' + handle + '.localhost:3100');
  await menu.click();
  await expect(entries).toHaveCount(sections.length);
  const positions = await rows();
  expect(positions[0]).toBe(positions[1]);
  if (isMobile) expect(positions.at(-1)).toBeGreaterThan(positions[0]!);
  expect(await page.locator('.ow-menu nav').evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
  await menu.click();
  const hero = page.locator('.hero.split');
  await expect
    .poll(() => hero.locator('img.hero-photo').evaluate((el: HTMLImageElement) => el.naturalWidth))
    .toBeGreaterThan(0);
  await expect(hero.locator('h1')).toHaveCSS('font-size', '36px');
  await expect(hero.locator('h1')).toHaveCSS('color', 'rgb(255, 216, 144)');
  const title = page.getByRole('heading', { name: 'Kapitel 1' });
  await expect(title).toHaveCSS('font-size', '28px');
  await expect(title).toHaveCSS('color', 'rgb(32, 64, 96)');
  await expect(hero.locator('h1 + .cp-channels a')).toHaveAttribute('href', profile);
  await expect(page.locator('.cp-channels')).toHaveCount(1);
  const center = async (selector: string) =>
    page.locator(selector).evaluate((el) => {
      const box = el.getBoundingClientRect();
      const parent = el.closest('.hero, .ow-copy')!.getBoundingClientRect();
      return Math.abs(box.x + box.width / 2 - parent.x - parent.width / 2);
    });
  for (const selector of [
    '.hero.split h1',
    '.hero.split .cp-channels a',
    '.hero.split .hero-actions .action',
    '.feature.faq h2',
  ]) {
    await expect.poll(() => center(selector)).toBeLessThan(2);
  }
  await expect(page.locator('[data-block="bio"] h2')).toHaveCSS('text-align', 'right');
  if (isMobile) {
    const photo = (await hero.boundingBox())!;
    expect((await title.boundingBox())!.y).toBeGreaterThanOrEqual(photo.y + photo.height);
  } else {
    await checkSplit(page);
    const legal = page.locator('.cp-public > footer .cp-foot');
    await expect(legal).toBeInViewport();
    const links = (await legal.boundingBox())!;
    const copy = (await page.locator('[data-block="teil-1"] .ow-copy').boundingBox())!;
    expect(Math.abs(links.x - copy.x)).toBeLessThan(2);
    expect(Math.abs(links.width - copy.width)).toBeLessThan(2);
    await page.setViewportSize({ width: 1350, height: 610 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await checkSplit(page);
  }
  const foot = page.locator('.ow-foot');
  await expect(foot).toHaveCSS('background-color', 'rgb(23, 34, 51)');
  await expect(foot.getByText('Im Atelier')).toHaveCSS('font-size', '26px');
  await expect(foot.getByText('Im Atelier')).toHaveCSS('color', 'rgb(214, 237, 255)');
  await expect(foot.getByText('Jeden Freitag geöffnet')).toHaveCSS('font-size', '18px');
  await expect(foot.getByRole('link', { name: 'Zur Startseite' })).toBeVisible();
  await expect(header).toHaveCSS('min-height', '96px');
  await expect(header).toHaveCSS('background-color', 'rgb(32, 52, 72)');
  await expect(header.locator('.word')).toHaveCSS('color', 'rgb(243, 250, 255)');
  await menu.click();
  await expect(header.locator('.ow-menu nav')).toHaveCSS('background-color', 'rgb(32, 52, 72)');
  await expect(entries.first()).toHaveCSS('font-size', '19px');
  await entries.first().click();
  await expect(entries.first()).toBeHidden();
  await expect(title).toBeInViewport();
});
