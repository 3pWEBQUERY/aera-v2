import { expect, expectAccessible, expectFullScreen, PHOTO, send, shot, test } from './helpers';
import { openShop, visitor } from './shop';

test('gestaltet Kartenbild und Probezeithinweis beim Anlegen und Bearbeiten einer Stufe', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const shop = await openShop(page);
  await page.goto('/studio/angebote');
  const create = page.getByRole('dialog', { name: 'Neue Stufe' });
  await expect(async () => {
    if (!(await create.isVisible()))
      await page.getByRole('button', { name: 'Stufe anlegen' }).click({ timeout: 2000 });
    await expect(create).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 15_000 });
  await create.getByLabel('Name der Stufe').fill('Atelier');
  await create.getByLabel('Preis im Monat').fill('12');
  await create.getByLabel('Vorteil 1', { exact: true }).fill('Die Proben live mitverfolgen');
  await create.getByLabel('Probezeit', { exact: true }).selectOption('7');
  const custom = 'Eine Woche im Atelier auf meine Kosten';
  await create.getByLabel('Eigener Text zur Probezeit').fill(custom);
  await create.getByTestId('tier-image-file').setInputFiles(PHOTO);
  const crop = page.getByRole('dialog', { name: 'Kartenbild anpassen' });
  const apply = crop.getByRole('button', { name: 'Übernehmen' });
  const zoom = crop.getByRole('slider', { name: 'Zoom' });
  const checkFrame = async (top: boolean) => {
    await expect(apply).toBeEnabled({ timeout: 30_000 });
    await expectFullScreen(crop);
    const box = (await crop.locator('.crop-preview').boundingBox())!;
    const frame = (await page.locator('.tier-preview .tier-art').boundingBox())!;
    expect(box.width / box.height).toBeCloseTo(frame.width / frame.height, 2);
    if (top) expect(frame.width / frame.height).toBeCloseTo(16 / 9, 2);
    else expect(frame.width / frame.height).not.toBeCloseTo(16 / 9, 1);
  };
  await checkFrame(true);
  await zoom.press('PageUp');
  await crop.locator('.crop-preview').press('ArrowUp');
  const position = await crop.locator('img').evaluate((img) => img.style.objectPosition);
  expect(position).not.toBe('50% 50%');
  await apply.click();
  await expect(create).toBeVisible();
  await expect(create.locator('.tier-preview')).toContainText(custom);
  await expectAccessible(page);
  await expect(create.locator('.tier-preview')).toBeInViewport();
  await shot(page, 'kartenbild-editor');
  await create.getByRole('button', { name: 'Fertigstellen' }).click();
  await expect(create).toBeHidden();
  const { page: fan } = await visitor(page);
  await fan.goto(shop.home);
  const card = fan.locator('.offer').filter({ hasText: 'Atelier' });
  await expect(card.locator('.ok-line')).toHaveText(custom);
  const art = card.locator('.tier-art');
  const header = (await art.boundingBox())!;
  expect(header.width / header.height).toBeCloseTo(16 / 9, 2);
  await expect(art.locator('img')).toHaveCSS('object-position', position);
  await expect(art.locator('img')).toHaveCSS('transform', 'matrix(1.3, 0, 0, 1.3, 0, 0)');
  await card.evaluate((node) => node.scrollIntoView({ block: 'center' }));
  await shot(fan, 'kartenbild-oben');
  await expectAccessible(fan);

  await page.goto('/seite');
  const edit = page.getByRole('dialog', { name: 'Stufe bearbeiten' });
  await expect(async () => {
    if (!(await edit.isVisible()))
      await page.getByRole('button', { name: 'Atelier: Stufe bearbeiten' }).click({ timeout: 2000 });
    await expect(edit).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 15_000 });
  await expect(edit.getByLabel('Eigener Text zur Probezeit')).toHaveValue(custom);
  await edit.getByLabel('Eigener Text zur Probezeit').fill('  ');
  await edit.getByLabel('Als Hintergrund').check();
  await edit.getByRole('button', { name: 'Kartenbild anpassen' }).click();
  await checkFrame(false);
  await expect(zoom).toHaveValue('130');
  await zoom.press('PageUp');
  await apply.click();
  await edit.getByRole('button', { name: 'Kartenbild anpassen' }).click();
  await zoom.press('End');
  await crop.getByRole('button', { name: 'Abbrechen' }).click();
  await expect(edit.locator('.tier-art img')).toHaveCSS('transform', 'matrix(1.6, 0, 0, 1.6, 0, 0)');
  await edit.getByRole('button', { name: 'Speichern' }).click();
  await expect(edit).toBeHidden();
  await expect(
    page.locator('.offers .ok-line').filter({ hasText: 'Neu hier? 7 Tage kostenlos' }),
  ).toBeVisible();
  await fan.reload();
  await expect(card.locator('.ok-line')).toHaveText('Neu hier? 7 Tage kostenlos');
  await expect(card).toHaveAttribute('data-tier-image', 'background');
  await expect(art.locator('img')).toHaveCSS('transform', 'matrix(1.6, 0, 0, 1.6, 0, 0)');
  expect((await art.boundingBox())!.height).toBeCloseTo((await card.boundingBox())!.height - 2, 0);
  await card.evaluate((node) => node.scrollIntoView({ block: 'center' }));
  await shot(fan, 'stufen-hintergrund');
  await expectAccessible(fan);

  // Karten mit und ohne Bild bleiben im Slider gleich hoch.
  const image_media_id = (await art.locator('img').getAttribute('src'))!.split('/')[3];
  for (const [name, amount_minor] of [
    ['Premiere', 1500],
    ['Zugabe', 2000],
  ] as const) {
    await send(page, 'POST', '/tiers', {
      name,
      image_media_id,
      benefits: ['Alle Aufnahmen'],
      status: 'published',
      prices: [{ currency: 'CHF', model: 'fixed', amount_minor, billing_interval: 'month' }],
    });
  }
  await fan.reload();
  const slider = fan.locator('.tier-track.sliding');
  await expect(slider.locator('.offer')).toHaveCount(4);
  const top = (await slider.locator('[data-tier-image="top"] .tier-art').first().boundingBox())!;
  expect(top.width / top.height).toBeCloseTo(16 / 9, 2);
  expect((await art.boundingBox())!.height).toBeCloseTo(
    (await slider.locator('.offer').first().boundingBox())!.height - 2,
    0,
  );
  await slider.evaluate((node) => node.scrollIntoView({ block: 'center' }));
  await shot(fan, 'kartenbild-slider');

  await page.reload();
  await expect(page.locator('.tier-track > .offer')).toHaveCount(4);
  await page.getByRole('button', { name: 'Atelier: Stufe bearbeiten' }).click();
  await edit.getByRole('button', { name: 'Kartenbild anpassen' }).click();
  await expect(apply).toBeEnabled();
  const publicFrame = (await art.boundingBox())!;
  const editorFrame = (await crop.locator('.crop-preview').boundingBox())!;
  expect(editorFrame.width / editorFrame.height).toBeCloseTo(publicFrame.width / publicFrame.height, 2);
  await crop.getByRole('button', { name: 'Abbrechen' }).click();
  await edit.getByRole('button', { name: 'Kartenbild entfernen' }).click();
  await edit.getByLabel('Probezeit', { exact: true }).selectOption('0');
  await edit.getByRole('button', { name: 'Speichern' }).click();
  await expect(edit).toBeHidden();
  await fan.reload();
  await expect(card).toBeVisible();
  await expect(card.locator('.tier-art, .ok-line')).toHaveCount(0);
});
