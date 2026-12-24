import {
  clickUntil,
  expect,
  expectAccessible,
  openArea,
  payingFan,
  publishPage,
  shot,
  test,
} from './helpers';

test('findet Beiträge, Mitglieder, Angebote und Einstellungen im Studio', async ({ page }) => {
  test.setTimeout(120_000);
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  const phone = page.viewportSize()!.width < 860;
  const dialog = page.getByRole('dialog');
  const field = dialog.getByRole('searchbox');
  const handle = await openArea(page);
  const start = async () => {
    if (phone) {
      await clickUntil(page.getByRole('button', { name: 'Mehr', exact: true }), () =>
        expect(dialog).toBeVisible({ timeout: 1000 }),
      );
      await dialog.getByRole('button', { name: 'Suchen' }).click();
      await expect(field).toBeVisible();
    } else
      await expect(async () => {
        await page.keyboard.press('Control+k');
        await expect(field).toBeVisible({ timeout: 1000 });
      }).toPass();
  };

  // Ohne zweiten Faktor sagt die Suche, warum Mitglieder fehlen.
  await page.goto('/studio');
  await start();
  await field.fill('back');
  await expect(dialog.getByRole('button', { name: 'Backstage' })).toBeVisible();
  await expect(dialog.getByText('Mitglieder findest du hier, sobald', { exact: false })).toBeVisible();
  await publishPage(page);
  await payingFan(handle, 'Hanna Hallmann', { months: 1 });

  await page.goto('/studio');
  await start();
  await expect(field).toBeFocused();
  await expect(dialog.getByText('Gib mindestens zwei Zeichen ein.')).toBeVisible();
  await field.fill('hall');
  const post = dialog.getByRole('button', { name: /^Hallo/ });
  await expect(post).toBeVisible();
  await expect(dialog.getByRole('link', { name: /^Hanna Hallmann/ })).toBeVisible();
  await expect(dialog.getByText('2 Treffer')).toBeVisible();
  await expectAccessible(page);
  await shot(page, '210-suche');
  // Mit den Pfeiltasten durch die Treffer, mit der Eingabetaste in den Editor.
  await page.keyboard.press('ArrowDown');
  await expect(post).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(dialog.getByLabel('Titel')).toHaveValue('Hallo');
  await dialog.getByRole('button', { name: 'Schliessen' }).first().click();
  await expect(dialog).toBeHidden();

  await start();
  await field.fill('gibt es nicht');
  await expect(dialog.getByText('Nichts gefunden für «gibt es nicht».')).toBeVisible();
  await field.fill('passkey');
  await dialog.getByRole('link', { name: 'Zweiter Faktor' }).click();
  await expect(page).toHaveURL('/konto/sicherheit');
  expect(problems).toEqual([]);
});
