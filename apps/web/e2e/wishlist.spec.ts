import { join } from 'node:path';
import { expect, expectFullScreen, openArea, openDialog, portrait, publishPage, test } from './helpers';

test('füllt beim Anlegen und Bearbeiten eines Wunschs das ganze Fenster', async ({ page }) => {
  await openArea(page);
  const editor = await openDialog(page, 'Neuer Wunsch');
  await expectFullScreen(editor);
  const save = editor.getByRole('button', { name: 'Speichern', exact: true });
  await expect(save).toBeDisabled();
  await editor.getByLabel('Produktname').fill('Studiokopfhörer');
  await editor.getByLabel('Wunschbetrag').fill('125');
  await editor.getByLabel('Teilbeträge erlauben').check();
  await expect(save).toBeInViewport({ ratio: 1 });
  await save.click();
  await expect(editor).toBeHidden();

  await page.goto('/studio/wunschliste');
  const again = await openDialog(page, 'Neuer Wunsch');
  await expectFullScreen(again);
  await again.getByRole('button', { name: 'Abbrechen' }).click();
  await expect(again).toBeHidden();
  const edit = await openDialog(page, 'Studiokopfhörer bearbeiten');
  await expectFullScreen(edit);
  await expect(edit.getByLabel('Teilbeträge erlauben')).toBeChecked();
  await expect(edit.getByLabel('Wunschbetrag')).toHaveValue('125');
});

test('füllt die Bildfläche der öffentlichen Wunschkarten im Quer- und Hochformat', async ({ page }) => {
  test.setTimeout(90_000);
  const handle = await openArea(page);
  const visible = page.getByRole('checkbox', { name: 'Auf meiner Seite anzeigen' });
  await visible.check();
  await expect(visible).toBeEnabled();
  const photos = [join(import.meta.dirname, '../public/highlights.jpg'), await portrait(page)];
  for (const [index, file] of photos.entries()) {
    const editor = await openDialog(page, 'Neuer Wunsch');
    await editor.getByLabel('Produktname').fill(`Wunsch ${index + 1}`);
    await editor.getByLabel('Wunschbetrag').fill('50');
    await editor.getByLabel('Produktbild').setInputFiles(file);
    await editor.getByRole('button', { name: 'Speichern', exact: true }).click();
    await expect(editor).toBeHidden({ timeout: 30_000 });
  }
  await publishPage(page);
  await page.goto(`http://${handle}.localhost:3100/#abschnitt-wishlist`);
  const images = page.locator('article[id^="wunsch-"] img');
  await expect(images).toHaveCount(2);
  for (const image of await images.all()) {
    await image.scrollIntoViewIfNeeded();
    await image.evaluate((img: HTMLImageElement) => img.decode());
    await expect(image).toHaveCSS('object-fit', 'cover');
    const size = await image.evaluate((img) => {
      const frame = img.parentElement!;
      return [img.clientWidth - frame.clientWidth, img.clientHeight - frame.clientHeight];
    });
    expect(size).toEqual([0, 0]);
  }
});
