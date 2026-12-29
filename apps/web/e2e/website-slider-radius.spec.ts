import type { Website } from '@aera/core/website';
import { expect, send, test } from './helpers';
import { openShop } from './shop';
import { openWebsitePanel } from './website';

test('setzt Grösse und Eckenradius aller Slider-Buttons pro Abschnitt und Bereichsseite', async ({
  page,
  isMobile,
}) => {
  const { home } = await openShop(page);
  const site: Website = {
    format: 1,
    type: 'classic',
    brand: 'Atelier',
    style: { bg: '#ffffff', ink: '#172233', color: '#204060', font: 'sans', r: 10, gap: 24, buttons: 'pill' },
    pages: [
      {
        id: 'home',
        name: 'Start',
        slug: '',
        blocks: [
          {
            id: 'news',
            kind: 'posts',
            title: 'Journal',
            visible: true,
            view: 'slider',
            cols: 1,
            sliderNav: 'title',
            sliderRadius: 22,
            autoplaySeconds: 10,
          },
          {
            id: 'faq',
            kind: 'faq',
            title: 'Fragen',
            visible: true,
            view: 'slider',
            cols: 1,
            entries: [
              { heading: 'Wann?', body: 'Morgen' },
              { heading: 'Wo?', body: 'Hier' },
            ],
          },
        ],
      },
    ],
    article: { list: 'slider', cols: 1, sliderRadius: 7, sliderSize: 42 },
    hubs: { club: { view: 'slider', cols: 1, sliderRadius: 28, sliderSize: 56 } },
    nav: [],
    foot: [],
  };
  await send(page, 'PATCH', '/creators/me/website', { revision: 0, action: 'save', site });
  await page.goto('/studio/website');
  const news = page.locator('[data-block="news"]');
  const controls = news.locator('.ow-slider-controls button');
  await expect(controls.first()).toHaveCSS('border-radius', '22px');
  await expect(controls.first()).toHaveCSS('width', '34px');
  await news.locator('h2').click();
  await openWebsitePanel(page, 'Layout');
  const size = page.getByRole('slider', { name: /Grösse der Slider-Buttons/ });
  await expect(size).toHaveValue('34');
  await size.press('Home');
  await expect(size).toHaveValue('28');
  const radius = page.getByRole('slider', { name: /Eckenradius der Slider-Buttons/ });
  await radius.press('Home');
  await expect(radius).toHaveValue('0');
  const back = page.getByRole('button', { name: 'Zur Seite', exact: true });
  if (await back.isVisible()) await back.click();
  async function check() {
    await expect(controls).toHaveCount(3);
    for (const button of await controls.all()) {
      await expect(button).toHaveCSS('width', '28px');
      await expect(button).toHaveCSS('height', '28px');
      await expect(button).toHaveCSS('border-radius', '0px');
      if (isMobile) {
        const touch = await button.evaluate((el) => {
          const hit = getComputedStyle(el, '::after');
          return [parseFloat(hit.width), parseFloat(hit.height)];
        });
        expect(Math.min(...touch)).toBeGreaterThanOrEqual(44);
      }
    }
    const faq = page.locator('[data-block="faq"] .ow-slider-controls button').first();
    await expect(faq).toHaveCSS('border-radius', '50%');
    await expect(faq).toHaveCSS('width', '34px');
    await expect(faq).toHaveCSS('height', '34px');
  }
  await check();
  await page.getByRole('button', { name: 'Veröffentlichen', exact: true }).click();
  await page.getByRole('button', { name: 'Jetzt veröffentlichen' }).click();
  await expect(page.locator('.we-status')).toHaveText('Veröffentlicht');
  await page.goto(home);
  await check();
  for (const [path, expectedRadius, expectedSize] of [
    ['beitraege', '7px', '42px'],
    ['mitgliedschaft', '28px', '56px'],
  ] as const) {
    await page.goto(home + '/' + path);
    const arrow = page.getByRole('main').locator('.ow-slider-controls button').first();
    await expect(arrow).toHaveCSS('border-radius', expectedRadius);
    await expect(arrow).toHaveCSS('width', expectedSize);
    await expect(arrow).toHaveCSS('height', expectedSize);
    await expect(arrow.locator('svg')).toHaveCSS('width', path === 'beitraege' ? '19px' : '25px');
  }
});
