import { expect, expectAccessible, openArea, openVisitor, publishPage, shot, test } from './helpers';

test('nimmt Anfragen über das Kontaktformular an', async ({ page, browser, baseURL }) => {
  test.setTimeout(90_000);
  const handle = await openArea(page);
  await publishPage(page);
  await page.goto('/studio/links');
  await expect(page.getByRole('button', { name: 'Anfragen' })).toHaveCount(0);
  const dialog = page.getByRole('dialog');
  await expect(async () => {
    await page.getByRole('button', { name: 'Baustein hinzufügen' }).click({ timeout: 1000 });
    await expect(dialog).toBeVisible({ timeout: 1000 });
  }).toPass();
  await dialog.getByRole('button', { name: /^Kontaktformular/ }).click();
  await page.getByLabel('Titel', { exact: true }).fill('Booking');
  await page.getByRole('switch', { name: /^Telefon/ }).check();
  await page.getByRole('button', { name: 'Eigene Frage hinzufügen' }).click();
  const saved = page.waitForResponse(
    (r) =>
      r.url().includes('/pages/links') && r.ok() && Boolean(r.request().postData()?.includes('Wann und wo?')),
  );
  await page.getByLabel('Frage', { exact: true }).fill('Wann und wo?');
  await saved;
  // Die Prüfung misst sonst einen Schalter, den der Rand des Bildschirms halb verdeckt.
  await page.evaluate(() => scrollTo(0, 0));
  await expectAccessible(page);
  await shot(page, '98-formular-baustein', true);

  const visitor = await openVisitor(browser, baseURL);
  await visitor.goto(`http://kurz.test:${new URL(baseURL!).port}/${handle}`);
  const form = visitor.getByRole('dialog');
  await expect(async () => {
    await visitor.getByRole('button', { name: 'Booking' }).click({ timeout: 1000 });
    await expect(form).toBeVisible({ timeout: 1000 });
  }).toPass();
  await form.getByRole('button', { name: 'Senden' }).click();
  await expect(form.getByText('Gib deinen Namen ein.')).toBeVisible();
  await expect(form.getByLabel('Dein Name')).toBeFocused();
  await expectAccessible(visitor);
  await shot(visitor, '98-formular');
  await form.getByLabel('Dein Name').fill('Lea Meier');
  await form.getByLabel('E-Mail').fill('lea@example.com');
  await form.getByLabel('Wann und wo? (freiwillig)').fill('Im Mai in Bern');
  await form.getByLabel('Deine Nachricht').fill('Spielst du bei uns?\nWir freuen uns.');
  await form.getByRole('button', { name: 'Senden' }).click();
  await expect(form.getByRole('heading', { name: 'Gesendet' })).toBeVisible();
  await form.getByRole('button', { name: 'Schliessen' }).click();
  await expect(form).toBeHidden();

  await page.reload();
  const tab = page.getByRole('button', { name: 'Anfragen' });
  await expect(tab).toContainText('1');
  await expect(async () => {
    await tab.click();
    await expect(page.getByText('Im Mai in Bern')).toBeVisible({ timeout: 1000 });
  }).toPass();
  await expect(tab).not.toContainText('1');
  await expect(page.getByRole('link', { name: 'Antworten' })).toHaveAttribute(
    'href',
    'mailto:lea%40example.com?subject=Re%3A%20Booking',
  );
  await expectAccessible(page);
  await shot(page, '98-anfragen');
  await page.getByRole('button', { name: 'Anfrage von Lea Meier löschen' }).click();
  await dialog.getByRole('button', { name: 'Löschen' }).click();
  await expect(page.getByText('Noch keine Anfragen.')).toBeVisible();
});
