import { presets } from '../components/website/presets';
import { expect, openArea, publishPage, send, shot, test } from './helpers';
import { openWebsitePanel } from './website';

test('startet klassisch und übernimmt die Kanäle im Titelbereich in allen Vorlagen', async ({
  page,
  isMobile,
}) => {
  test.setTimeout(100_000);
  if (!isMobile) await page.setViewportSize({ width: 1800, height: 980 });
  const handle = await openArea(page);
  await publishPage(page);
  const instagram = 'https://www.instagram.com/mira.vale';
  await send(page, 'PATCH', '/creators/me/theme', {
    social_links: [
      { network: 'instagram', url: instagram },
      { network: 'tiktok', url: 'https://www.tiktok.com/@miravale' },
    ],
  });
  await page.goto('/studio/website');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const tools = async () => {
    if (isMobile) await button('Werkzeuge').click();
  };
  const preview = async () => {
    if (isMobile) await button('Zur Seite').click();
  };
  const templates = page.locator('.we-templates');
  const hero = page.locator('.hero-content');
  const channels = hero.locator(':scope > .cp-channels');
  const link = channels.locator('a');

  await expect(page.locator('.hero.banner h1')).toBeVisible();
  await expect(link).toHaveCount(2);
  await tools();
  await page.locator('.we-tabs').getByRole('button', { name: 'Vorlagen' }).click();
  await expect(templates.getByRole('button', { name: /Klassisch/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(templates.locator('button')).toHaveCount(16);
  await preview();

  await hero.locator('h1').click();
  await openWebsitePanel(page, 'Gestaltung');
  await page.getByRole('combobox', { name: 'Ausrichtung', exact: true }).selectOption('left');
  await openWebsitePanel(page, 'Kanäle');
  const position = page.getByLabel('Position im Titelbereich');
  await position.selectOption('hidden');
  await expect(page.locator('.cp-channels')).toHaveCount(0);
  await position.selectOption('title');
  const display = page.getByLabel('Anzeige der Kanäle');
  await display.selectOption('names');
  await expect(link).toHaveText(['Instagram', 'TikTok']);
  await expect(link.locator('svg')).toHaveCount(0);
  await display.selectOption('both');
  await expect(link).toHaveText(['Instagram', 'TikTok']);
  await expect(link.locator('svg')).toHaveCount(2);
  await position.evaluate((el) =>
    el.closest('details')?.scrollIntoView({ block: 'center', behavior: 'instant' }),
  );
  await shot(page, 'website-kanaele-auswahl');
  await display.selectOption('icons');
  await expect(link.locator('span')).toHaveCount(0);
  await page.getByRole('checkbox', { name: 'TikTok' }).uncheck();
  await page.getByRole('slider', { name: /Symbolgrösse in px/ }).press('End');
  const alignment = page.getByLabel('Ausrichtung der Kanäle');

  // Gemessen wird am Textbereich ohne Innenabstand, auch bei schmalen Bildspalten.
  async function checkChannels(align: 'left' | 'center' | 'right') {
    await expect(page.locator('.cp-channels')).toHaveCount(1);
    await expect(page.locator('.ow-areas .cp-channels')).toHaveCount(0);
    await expect(hero.locator('h1 + .cp-channels')).toHaveAttribute('data-align', align);
    await expect(link).toHaveCount(1);
    await expect(link).toHaveAttribute('href', instagram);
    await expect(link.locator('svg')).toHaveAttribute('width', '40');
    await expect(hero.locator('h1')).toHaveCSS('text-align', 'left');
    const gap = await link.evaluate((a, side) => {
      const container = a.closest('.hero-content')!;
      const rect = container.getBoundingClientRect();
      const style = getComputedStyle(container);
      const icon = a.getBoundingClientRect();
      const left = icon.left - rect.left - parseFloat(style.paddingLeft);
      const right = rect.right - icon.right - parseFloat(style.paddingRight);
      return Math.abs(side === 'center' ? left - right : side === 'left' ? left : right);
    }, align);
    expect(gap).toBeLessThan(2);
  }

  for (const side of ['left', 'center', 'right'] as const) {
    await alignment.selectOption(side);
    if (side === 'right') await shot(page, 'website-kanaele');
    await preview();
    await checkChannels(side);
    await tools();
  }

  if (!isMobile) {
    await openWebsitePanel(page, 'Titel & Text');
    await page.getByRole('combobox', { name: 'Anordnung', exact: true }).selectOption('split');
    await expect(page.locator('.website')).toHaveAttribute('data-template', 'classic');
    await expect(page.locator('.site-block:has(> .hero.split)')).toHaveCSS('position', 'sticky');
    await checkChannels('right');
  }
  await page.locator('.we-tabs').getByRole('button', { name: 'Vorlagen' }).click();
  for (const [key, preset] of Object.entries(presets)) {
    await test.step(preset.name, async () => {
      await templates.getByText(preset.name, { exact: true }).click();
      await expect(page.locator('.website')).toHaveAttribute('data-template', key);
      await expect(page.locator('.hero.' + preset.arrange)).toBeVisible();
      await checkChannels('right');
      await tools();
    });
  }

  await templates.getByText('Magazin', { exact: true }).click();
  await button('Entwurf sichern').click();
  await expect(page.locator('.we-status')).toHaveText('Entwurf gesichert');
  await page.reload();
  await expect(page.locator('.website')).toHaveAttribute('data-template', 'magazine');
  await checkChannels('right');
  await button('Veröffentlichen').click();
  await button('Jetzt veröffentlichen').click();
  await expect(page.locator('.we-status')).toHaveText('Veröffentlicht');
  await page.goto('http://' + handle + '.localhost:3100');
  await expect(page.locator('.website')).toHaveAttribute('data-template', 'magazine');
  await checkChannels('right');
});
