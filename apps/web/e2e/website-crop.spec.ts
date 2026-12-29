import type { Website } from '@aera/core/website';
import { expect, openArea, PHOTO, publishPage, send, test } from './helpers';
import { openWebsitePanel } from './website';

test('verschiebt und vergrössert das Titelbild in Vorschau und veröffentlichter Website', async ({
  page,
  isMobile,
}) => {
  test.setTimeout(80_000);
  if (!isMobile) await page.setViewportSize({ width: 1800, height: 980 });
  const handle = await openArea(page);
  await publishPage(page);
  const site: Website = {
    format: 1,
    type: 'split',
    brand: 'Fotostudio',
    style: { bg: '#ffffff', ink: '#172233', color: '#204060', font: 'sans', r: 10, gap: 24 },
    pages: [
      {
        id: 'home',
        name: 'Start',
        slug: '',
        blocks: [
          { id: 'foto', kind: 'hero', title: 'Am Meer', visible: true, arrange: 'split', focal: 25 },
          { id: 'text', kind: 'text', title: 'Reisebericht', visible: true, text: 'Am Strand.' },
        ],
      },
    ],
    nav: [],
    foot: [],
  };
  await send(page, 'PATCH', '/creators/me/website', { revision: 0, action: 'save', site });
  await page.goto('/studio/website');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const hero = page.locator('.hero');
  const photo = hero.locator('img');
  await hero.locator('h1').click();
  await openWebsitePanel(page, 'Bilder');
  await button('Bild auswählen').click();
  await page.getByLabel('Neues öffentliches Bild hochladen').setInputFiles(PHOTO);
  // Vorhandene Werte steuern weiter die Höhe. Die neue horizontale Achse startet in der Mitte.
  await expect(photo).toHaveCSS('object-position', '50% 25%');
  await openWebsitePanel(page, 'Bildausschnitt');
  const horizontal = page.getByRole('slider', { name: /Horizontal/ });
  const vertical = page.getByRole('slider', { name: /Vertikal/ });
  const zoom = page.getByRole('slider', { name: /Zoom in %/ });
  await horizontal.press('Home');
  await expect(photo).toHaveCSS('object-position', '0% 25%');
  await zoom.press('End');
  await vertical.press('End');
  await expect(photo).toHaveCSS('object-position', '0% 100%');
  await button('Bildausschnitt zurücksetzen').click();
  await expect(zoom).toHaveValue('100');
  await expect(photo).toHaveCSS('object-position', '50% 50%');
  await horizontal.press('End');
  await vertical.press('Home');
  await zoom.press('End');
  await openWebsitePanel(page, 'Titel & Text');
  const layout = page.getByRole('combobox', { name: 'Anordnung', exact: true });
  await layout.selectOption('circle');
  await expect(hero.locator('.hero-photo')).toHaveCSS('border-radius', '50%');
  await layout.selectOption('wall');
  await expect(button('+ Foto hinzufügen')).toBeHidden();
  await openWebsitePanel(page, 'Galeriebilder');
  await expect(button('+ Foto hinzufügen')).toBeVisible();
  await layout.selectOption('plain');
  await expect(zoom).toHaveCount(0);
  await layout.selectOption('split');
  if (await button('Zur Seite').isVisible()) await button('Zur Seite').click();

  const checkCrop = async () => {
    await expect(photo).toHaveCSS('object-position', '100% 0%');
    const frame = hero.locator('.hero-photo');
    await expect(frame).toHaveCSS('overflow', 'hidden');
    await expect.poll(() => photo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
    const box = (await frame.boundingBox())!;
    const image = (await photo.boundingBox())!;
    // Der Zoom muss oben rechts verankert sein und darf das Layout nicht vergrössern.
    expect(Math.abs(image.width - 3 * box.width)).toBeLessThan(2);
    expect(Math.abs(image.height - 3 * box.height)).toBeLessThan(2);
    expect(Math.abs(image.x + image.width - box.x - box.width)).toBeLessThan(2);
    expect(Math.abs(image.y - box.y)).toBeLessThan(2);
    expect(await hero.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
  };
  await checkCrop();
  await button('Veröffentlichen').click();
  await button('Jetzt veröffentlichen').click();
  await expect(page.locator('.we-status')).toHaveText('Veröffentlicht');
  await page.goto('http://' + handle + '.localhost:3100');
  await checkCrop();
});
