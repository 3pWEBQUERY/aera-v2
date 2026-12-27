import {
  clickUntil,
  expect,
  expectAccessible,
  expectFullScreen,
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
  const field = dialog.getByRole('combobox');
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
  if (page.viewportSize()!.width <= 640) await expectFullScreen(dialog);
  else await expect(dialog.locator('.dialog-title')).toBeHidden();
  await field.fill('back');
  await expect(dialog.getByRole('option', { name: /^Backstage/ })).toBeVisible();
  await expect(dialog.getByText('Mitglieder findest du hier, sobald', { exact: false })).toBeVisible();
  await publishPage(page);
  await payingFan(handle, 'Hanna Hallmann', { months: 1 });

  await page.goto('/studio');
  await start();
  await expect(field).toBeFocused();
  // Vor der ersten Eingabe stehen Vorschläge da.
  await expect(dialog.getByRole('group', { name: 'Neueste Beiträge' }).getByRole('option')).toHaveCount(1);
  await expect(dialog.getByRole('group', { name: 'Bereiche' }).getByRole('option')).toHaveCount(6);
  await expectAccessible(page);
  await shot(page, '209-suche-start');
  // Die Pfeiltasten gehen von einer Kachel zur nächsten und in die Zeile darunter.
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowRight');
  await expect(dialog.getByRole('option', { selected: true })).toHaveText('Stufe erstellen');
  await page.keyboard.press('ArrowDown');
  await expect(dialog.getByRole('option', { selected: true })).toContainText('Hallo');
  await field.fill('h');
  await expect(dialog.getByText('Gib mindestens zwei Zeichen ein.')).toBeVisible();
  await field.fill('hall');
  const post = dialog.getByRole('option', { name: /^Hallo/ });
  const person = dialog.getByRole('option', { name: /^Hanna Hallmann/ });
  await expect(person).toBeVisible();
  await expect(dialog.getByText('2 Treffer')).toBeAttached();
  await expect(post.locator('mark')).toHaveText('Hall');
  await expectAccessible(page);
  await shot(page, '210-suche');
  // Der erste Treffer ist gewählt; der Fokus bleibt beim Bewegen im Suchfeld.
  await expect(post).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('ArrowDown');
  await expect(person).toHaveAttribute('aria-selected', 'true');
  await expect(field).toBeFocused();
  // Eingrenzen auf eine Gruppe und zurück.
  await dialog.getByRole('button', { name: /^Mitglieder/ }).click();
  await expect(post).toBeHidden();
  await expect(person).toBeVisible();
  await dialog.getByRole('button', { name: 'Alle', exact: true }).click();
  await field.focus();
  await page.keyboard.press('ArrowUp');
  await expect(post).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Enter');
  await expect(dialog.getByLabel('Titel')).toHaveValue('Hallo');
  await dialog.getByRole('button', { name: 'Schliessen' }).first().click();
  await expect(dialog).toBeHidden();

  await start();
  await field.fill('gibt es nicht');
  await expect(dialog.getByText('Nichts gefunden für «gibt es nicht».')).toBeVisible();
  await expectAccessible(page);
  // Fällt die Suche beim Server aus, bleibt der Rest da, und ein neuer Versuch geht ohne neue Eingabe.
  await page.route('**/v1/posts?query=*', (route) => route.abort());
  await field.fill('hallo');
  await expect(dialog.getByRole('alert')).toContainText('lassen sich gerade nicht durchsuchen');
  await page.unroute('**/v1/posts?query=*');
  await dialog.getByRole('button', { name: 'Nochmals versuchen' }).click();
  await expect(post).toBeVisible();
  // Escape schliesst sofort, auch mit Text im Feld.
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();

  await start();
  await field.fill('passkey');
  await dialog.getByRole('option', { name: /^Zweiter Faktor/ }).click();
  await expect(page).toHaveURL('/konto/sicherheit');
  expect(problems).toEqual([]);
});
