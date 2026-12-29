import type { Website } from '@aera/core/website';
import { expect, send, test } from './helpers';
import { openShop } from './shop';
import { expectClosedPanels, openWebsitePanel } from './website';

test('ordnet Ansehen-Links, Titel und transparente Karten je Abschnitt unabhängig an', async ({
  page,
  isMobile,
}) => {
  test.setTimeout(80_000);
  if (!isMobile) await page.setViewportSize({ width: 1640, height: 940 });
  const { home } = await openShop(page);
  await send(page, 'POST', '/funding-goals', {
    title: 'Neues Mikrofon',
    text: 'Fürs Tonstudio',
    target_minor: 100_000,
  });
  const site: Website = {
    format: 1,
    type: 'classic',
    brand: 'Atelier',
    style: { bg: '#ffffff', ink: '#172233', color: '#204060', font: 'sans', r: 10, gap: 32 },
    pages: [
      {
        id: 'home',
        name: 'Start',
        slug: '',
        blocks: [
          {
            id: 'news',
            kind: 'posts',
            title: 'Neuigkeiten',
            visible: true,
            view: 'slider',
            cols: 1,
            sliderNav: 'title',
          },
          { id: 'club', kind: 'club', title: 'Mitgliedschaft', visible: true, view: 'grid' },
          {
            id: 'faq',
            kind: 'faq',
            title: 'Fragen',
            titleSize: 26,
            visible: true,
            view: 'grid',
            button: 'Weiterlesen',
            target: 'hub:posts',
            entries: [{ heading: 'Wann?', body: 'Morgen' }],
          },
        ],
      },
    ],
    nav: [],
    foot: [],
  };
  await send(page, 'PATCH', '/creators/me/website', { revision: 0, action: 'save', site });
  await page.goto('/studio/website');
  const news = page.locator('[data-block="news"]');
  const club = page.locator('[data-block="club"]');
  const faq = page.locator('[data-block="faq"]');
  const back = page.getByRole('button', { name: 'Zur Seite', exact: true });
  const close = async () => {
    if (await back.isVisible()) await back.click();
  };
  const size = page.getByRole('spinbutton', { name: 'Titelgrösse in px' });
  const slider = page.getByRole('slider', { name: /Titelgrösse in px/ });
  const bg = page.getByLabel('Kartenhintergrund anzeigen');
  const transparent = 'rgba(0, 0, 0, 0)';
  await news.locator('h2').click();
  await expectClosedPanels(page);
  const copy = await openWebsitePanel(page, 'Abschnittstext');
  await expect(copy.locator('input[type="number"]')).toHaveCount(0);
  await openWebsitePanel(page, 'Titel gestalten');
  const defaultSize = await slider.inputValue();
  await expect(size).toHaveValue('');
  await size.pressSequentially('39');
  await expect(slider).toHaveValue('39');
  await slider.press('ArrowRight');
  await expect(size).toHaveValue('40');
  const reset = page.getByRole('button', { name: 'Titelgrösse zurücksetzen' });
  await reset.click();
  await expect(size).toHaveValue('');
  await expect(reset).toBeDisabled();
  await expect(slider).toHaveValue(defaultSize);
  await size.fill('34');
  await expect(slider).toHaveValue('34');
  await openWebsitePanel(page, 'Karten gestalten');
  await bg.uncheck();
  await openWebsitePanel(page, 'Layout');
  await page.getByLabel('Position von „Beiträge ansehen“').selectOption('title');
  await close();
  await expect(news.locator('.ow-card').first()).toHaveCSS('background-color', transparent);
  await expect(club.locator('.offer').first()).not.toHaveCSS('background-color', transparent);
  await club.locator('h2').click();
  await expectClosedPanels(page);
  await openWebsitePanel(page, 'Titel gestalten');
  await size.fill('30');
  await openWebsitePanel(page, 'Layout');
  await bg.uncheck();
  await page.getByLabel('Position von „Mitgliedschaft ansehen“').selectOption('right');
  await close();
  await faq.locator('h2').click();
  await openWebsitePanel(page, 'Buttons & Links');
  await page.getByLabel('Position der Buttons').selectOption('title');
  await close();
  const tools = page.getByRole('button', { name: 'Werkzeuge', exact: true });
  if (await tools.isVisible()) await tools.click();
  await page.locator('.we-tabs').getByRole('button', { name: 'Stil' }).click();
  await page.getByText('Automatische Abschnitte', { exact: true }).click();
  const goal = page.getByRole('group', { name: 'Finanzierungsziel' });
  await goal.getByRole('spinbutton', { name: 'Titelgrösse in px' }).fill('29');
  await expect(goal.getByRole('slider', { name: 'Titelgrösse in px' })).toHaveValue('29');
  await goal.getByLabel('Kartenhintergrund anzeigen').uncheck();
  await close();

  async function check() {
    await expect(news.locator('h2')).toHaveCSS('font-size', '34px');
    await expect(club.locator('h2')).toHaveCSS('font-size', '30px');
    await expect(faq.locator('h2')).toHaveCSS('font-size', '26px');
    const faqLink = faq.getByRole('link', { name: 'Weiterlesen' });
    await expect(faqLink).toHaveCount(1);
    expect((await faqLink.boundingBox())!.y).toBeLessThan((await faq.locator('details').boundingBox())!.y);
    await expect(faq.locator('details')).not.toHaveCSS('background-color', transparent);
    await expect(page.locator('[data-area="goal"] h2')).toHaveCSS('font-size', '29px');
    await expect(page.locator('[data-area="goal"] .goal')).toHaveCSS('background-color', transparent);
    await expect(news.locator('.ow-card').first()).toHaveCSS('background-color', transparent);
    await expect(club.locator('.offer').first()).toHaveCSS('background-color', transparent);
    const link = news.locator('.ow-all');
    await expect(link).toHaveCount(1);
    await expect(news.locator('.ow-slider-controls')).toBeVisible();
    const title = (await news.locator('h2').boundingBox())!;
    const nav = (await news.locator('.ow-slider-controls').boundingBox())!;
    const headerLink = (await link.boundingBox())!;
    const cards = (await news.locator('.ow-grid').boundingBox())!;
    expect(headerLink.y + headerLink.height).toBeLessThanOrEqual(cards.y);
    expect(nav.y + nav.height).toBeLessThanOrEqual(cards.y);
    if (!isMobile) {
      expect(headerLink.x).toBeGreaterThan(title.x + title.width);
      expect(nav.x).toBeGreaterThan(headerLink.x + headerLink.width);
    }
    const clubLink = (await club.locator('.ow-all').boundingBox())!;
    const plans = (await club.locator('.ow-plans').boundingBox())!;
    expect(clubLink.y).toBeGreaterThan(plans.y + plans.height);
    expect(clubLink.x + clubLink.width).toBeCloseTo(plans.x + plans.width, 0);
    expect(await news.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
  }
  await check();
  await page.getByRole('button', { name: 'Veröffentlichen', exact: true }).click();
  await page.getByRole('button', { name: 'Jetzt veröffentlichen' }).click();
  await expect(page.locator('.we-status')).toHaveText('Veröffentlicht');
  await page.goto(home);
  await check();
  await club.locator('.ow-all').click();
  await expect(page).toHaveURL(home + '/mitgliedschaft');
});
