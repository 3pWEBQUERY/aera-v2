import {
  expect,
  expectAccessible,
  newEmail,
  openArea,
  isolateRequests,
  PHOTO,
  publishPage,
  shot,
  signIn,
  test,
} from './helpers';

test('lädt im Studio in eine private Gruppe ein und aktualisiert beide Postfächer', async ({
  page,
  browser,
}) => {
  test.setTimeout(180_000);
  const handle = await openArea(page);
  await publishPage(page);
  await page.goto('/studio/postfach');
  await page.getByRole('button', { name: 'Einschalten' }).click();
  await expect(page.getByRole('button', { name: 'Neue Gruppe' })).toBeVisible();
  const baseURL = new URL(page.url()).origin;
  const fan = await browser.newPage({ baseURL, viewport: page.viewportSize() });
  await isolateRequests(fan.context(), baseURL);
  await signIn(fan, newEmail());
  await expect(fan).toHaveURL('/uebersicht');
  await fan.goto('/nachricht/' + handle);
  await fan.getByLabel('Dein Name').fill('Mia Blum');
  await fan.getByLabel('Nachricht', { exact: true }).fill('Privat');
  await fan.getByRole('button', { name: 'Folgen und senden' }).click();
  await expect(fan).toHaveURL(/\/postfach\/[0-9a-f-]{36}$/);
  await fan.goto('/postfach');
  await page.getByRole('button', { name: 'Neue Gruppe' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Gruppenname').fill('Atelier am Freitag');
  await dialog.getByLabel('Beschreibung').fill('Ideen, Fragen und Fotos aus dem Atelier');
  await dialog.getByRole('button', { name: '🎨' }).click();
  await dialog.getByLabel('Kontakte suchen').fill('Mia');
  await dialog.getByLabel('Mia Blum').check();
  await expectAccessible(page);
  await shot(page, 'gruppe-neu');
  await dialog.getByRole('button', { name: 'Gruppe erstellen' }).click();
  await expect(page).toHaveURL(/\/studio\/postfach\/gruppe\/[0-9a-f-]{36}$/);
  await fan.getByRole('link', { name: /Atelier am Freitag/ }).click();
  await expect(fan.getByRole('log')).toHaveCount(0);
  await fan.getByRole('button', { name: 'Beitreten' }).click();
  const log = page.getByRole('log');
  const incoming = fan.getByRole('log');
  await expect(incoming).toHaveCount(1);
  await page.getByRole('textbox', { name: 'Nachricht', exact: true }).fill('Wie war der Kurs?');
  await page.getByRole('button', { name: 'Senden', exact: true }).click();
  await expect(incoming).toContainText('Wie war der Kurs?');
  await fan.getByRole('button', { name: 'Optionen für Wie war der Kurs?' }).click();
  await fan.getByRole('dialog').getByRole('button', { name: 'Antworten' }).click();
  await fan.getByRole('textbox', { name: 'Nachricht', exact: true }).fill('Wunderbar!');
  await fan.getByTestId('message-file').setInputFiles(PHOTO);
  await expect(fan.locator('.chosen-files li')).toHaveCount(1, { timeout: 30_000 });
  await fan.getByRole('button', { name: 'Senden', exact: true }).click();
  await expect(log).toContainText('Wunderbar!');
  await expect(log).toContainText('Mia Blum');
  await expect(log.locator('img')).toHaveJSProperty('complete', true);
  await expect
    .poll(() => log.locator('img').evaluate((el: HTMLImageElement) => el.naturalWidth))
    .toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Optionen für Wunderbar!' }).click();
  await dialog.getByRole('button', { name: '❤️' }).click();
  await expect(incoming).toContainText('❤️');
  await expectAccessible(page);
  await shot(page, 'gruppe-chat');
  await page.getByRole('button', { name: 'Gruppeninfo', exact: true }).click();
  await dialog.getByRole('button', { name: 'Gruppe bearbeiten' }).click();
  await dialog.getByLabel('Gruppenname').fill('Freitagsrunde');
  await dialog.getByLabel('Nur das Creator-Team darf schreiben').check();
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(fan.getByRole('heading', { name: 'Freitagsrunde' })).toBeVisible();
  await expect(fan.getByText('Nur das Creator-Team kann hier schreiben.')).toBeVisible();
  await page.getByRole('button', { name: 'Gruppeninfo', exact: true }).click();
  await dialog.getByRole('button', { name: 'Mia Blum entfernen' }).click();
  await dialog.getByRole('button', { name: 'Entfernen', exact: true }).click();
  await expect(fan.getByText('Diese Gruppe ist für dich nicht mehr verfügbar.')).toBeVisible();
  await page.getByRole('button', { name: 'Gruppeninfo', exact: true }).click();
  await dialog.getByRole('button', { name: 'Gruppe auflösen' }).click();
  await dialog.getByRole('button', { name: 'Gruppe auflösen' }).click();
  await expect(page).toHaveURL('/studio/postfach');
  await expect(page.getByRole('link', { name: /Freitagsrunde/ })).toHaveCount(0);
});
