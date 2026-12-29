import type { Website } from '@aera/core/website';
import { expect, send, test } from './helpers';
import { openShop } from './shop';

test('setzt den Eckenradius aller Slider-Buttons pro Abschnitt und Bereichsseite', async ({ page }) => {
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
    article: { list: 'slider', cols: 1, sliderRadius: 7 },
    hubs: { club: { view: 'slider', cols: 1, sliderRadius: 13 } },
    nav: [],
    foot: [],
  };
  await send(page, 'PATCH', '/creators/me/website', { revision: 0, action: 'save', site });
  await page.goto('/studio/website');
  const news = page.locator('[data-block="news"]');
  const controls = news.locator('.ow-slider-controls button');
  await expect(controls.first()).toHaveCSS('border-radius', '22px');
  await news.locator('h2').click();
  const radius = page.getByRole('slider', { name: /Eckenradius der Slider-Buttons/ });
  await radius.press('Home');
  await expect(radius).toHaveValue('0');
  const back = page.getByRole('button', { name: 'Zur Seite', exact: true });
  if (await back.isVisible()) await back.click();
  async function check() {
    await expect(controls).toHaveCount(3);
    for (const button of await controls.all()) await expect(button).toHaveCSS('border-radius', '0px');
    await expect(page.locator('[data-block="faq"] .ow-slider-controls button').first()).toHaveCSS(
      'border-radius',
      '50%',
    );
  }
  await check();
  await page.getByRole('button', { name: 'Veröffentlichen', exact: true }).click();
  await page.getByRole('button', { name: 'Jetzt veröffentlichen' }).click();
  await expect(page.locator('.we-status')).toHaveText('Veröffentlicht');
  await page.goto(home);
  await check();
  for (const [path, expected] of [
    ['beitraege', '7px'],
    ['mitgliedschaft', '13px'],
  ] as const) {
    await page.goto(home + '/' + path);
    await expect(page.locator('.ow-areas .ow-slider-controls button').first()).toHaveCSS(
      'border-radius',
      expected,
    );
  }
});
