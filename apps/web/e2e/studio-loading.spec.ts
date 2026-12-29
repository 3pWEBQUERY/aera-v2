import { expect, openArea, test } from './helpers';

test('öffnet den Beitragseditor aus den Auswertungen erst mit allen Auswahldaten und erlaubt einen erneuten Versuch', async ({
  page,
}) => {
  await openArea(page);
  await page.goto('/studio/auswertungen');
  const dialog = page.getByRole('dialog');
  await page.route('**/v1/tags?*', (route) => route.abort(), { times: 1 });
  await page.getByRole('button', { name: 'Erstellen', exact: true }).click();
  await page.getByRole('button', { name: /^Beitrag Text, Bilder/ }).click();
  await expect(dialog.getByRole('button', { name: 'Nochmals versuchen' })).toBeVisible();
  await expect(dialog.getByLabel('Titel', { exact: true })).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Nochmals versuchen' }).click();
  await expect(dialog.getByLabel('Titel', { exact: true })).toBeVisible();
});
