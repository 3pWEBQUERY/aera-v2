import {
  expect,
  expectAccessible,
  expectFullScreen,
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
  isMobile,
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
  const fanEmail = newEmail();
  await signIn(fan, fanEmail);
  await expect(fan).toHaveURL('/uebersicht');
  await fan.goto('/nachricht/' + handle);
  await fan.getByLabel('Dein Name').fill('Mia Blum');
  await fan.getByLabel('Nachricht', { exact: true }).fill('Privat');
  await fan.getByRole('button', { name: 'Folgen und senden' }).click();
  await expect(fan).toHaveURL(/\/postfach\/[0-9a-f-]{36}$/);
  if (!isMobile) await page.goto('/studio' + new URL(fan.url()).pathname);
  await fan.goto('/postfach');
  await page.getByRole('button', { name: 'Neue Gruppe' }).click();
  const dialog = page.getByRole('dialog');
  await expectFullScreen(dialog);
  await expect(dialog).toHaveAccessibleName('Neue Gruppe');
  await expect(dialog.getByRole('button', { name: 'Gruppe erstellen' })).toBeInViewport();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('button', { name: 'Neue Gruppe' })).toBeFocused();
  await page.getByRole('button', { name: 'Neue Gruppe' }).click();
  await dialog.getByLabel('Gruppenname').fill('Atelier am Freitag');
  await dialog.getByLabel('Beschreibung').fill('Ideen, Fragen und Fotos aus dem Atelier');
  await dialog.getByRole('button', { name: '🎨' }).click();
  await dialog.getByRole('button', { name: 'Gruppe erstellen' }).click();
  await expect(dialog.getByRole('alert')).toContainText('Wähle mindestens einen Kontakt aus.');
  await dialog.getByLabel('Kontakte suchen').fill('Mia');
  await dialog.getByLabel('Mia Blum').check();
  await expect(dialog.getByRole('alert')).toHaveCount(0);
  await expect(dialog.getByRole('button', { name: 'Gruppe erstellen' })).toBeInViewport();
  expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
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
  for (const client of [page, fan]) {
    await client.locator('.seal-note').getByRole('button', { name: 'Verschlüsselung' }).click();
    await expect(client.locator('.seal-peers li')).toHaveCount(2);
    await client.getByRole('button', { name: 'Empfänger bestätigen' }).click();
  }
  const sent: string[] = [];
  for (const client of [page, fan])
    client.on('request', (req) => {
      if (req.url().includes('/v1/inbox/') && req.postData()) sent.push(req.postData()!);
    });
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
  expect(sent.some((s) => s.includes('seal'))).toBe(true);
  expect(sent.join(' ')).not.toMatch(/Wunderbar!|Wie war der Kurs|mira.jpg|❤️/);
  const group = page.url().split('/').pop();
  const response = await fan.request.get('/v1/inbox/groups/' + group);
  expect(response.ok()).toBe(true);
  expect(await response.text()).not.toMatch(/Wunderbar!|Wie war der Kurs|mira.jpg|❤️/);
  await page.reload();
  await expect(log).toContainText('Wunderbar!');
  await expect(log).toContainText('❤️');
  await expect(log.locator('img')).toHaveAttribute('src', /^blob:/);
  // Eine eigene Anmeldung erhält den bisherigen Verlauf erst nach der Gerätefreigabe.
  await expect(fan.getByText('Dieser Browser ist verbunden')).toBeVisible();
  await fan.getByRole('button', { name: 'Gerät verbinden', exact: true }).click();
  await expect(fan.getByText(/Keine offene Anfrage/)).toBeVisible();
  const linked = await browser.newPage({ baseURL, viewport: page.viewportSize() });
  await isolateRequests(linked.context(), baseURL);
  await signIn(linked, fanEmail, 2);
  await expect(linked).toHaveURL('/uebersicht');
  await linked.goto(fan.url());
  const code = linked.locator('.inbox-sync code');
  await expect(code).toHaveText(/^[0-9A-F]{4}( [0-9A-F]{4}){3}$/);
  await expect(linked.getByRole('log')).not.toContainText('Wunderbar!');
  await expect(fan.locator('.inbox-sync code')).toHaveText(await code.innerText(), { timeout: 15000 });
  const prompt = fan.getByRole('dialog', { name: 'Neues Gerät verbinden?' });
  await expect(prompt).toBeVisible();
  await prompt.getByRole('button', { name: 'Codes stimmen überein' }).click();
  await expect(linked.getByRole('log')).toContainText('Wunderbar!', { timeout: 15000 });
  await expect(linked.locator('.inbox-sync')).toHaveCount(0);
  await linked.reload();
  await expect(linked.getByRole('log')).toContainText('Wunderbar!');
  await linked.close();

  // Eine freiwillige Sicherung funktioniert auch nach Verlust des bisherigen Geräts.
  await fan.getByRole('button', { name: 'Verschlüsselung' }).click();
  const safe = fan.getByRole('dialog');
  await safe.getByRole('button', { name: 'Schlüssel sichern' }).click();
  const password = 'Atelier in den Bergen 824';
  await safe.getByLabel(/Passwort für/).fill(password);
  const download = fan.waitForEvent('download');
  await safe.getByRole('button', { name: 'Schlüssel sichern' }).click();
  const saved = await (await download).path();
  const second = await browser.newPage({
    baseURL,
    storageState: await fan.context().storageState(),
    viewport: page.viewportSize(),
  });
  await isolateRequests(second.context(), baseURL);
  await second.goto(fan.url());
  await expect(second.locator('.inbox-sync')).toContainText('Postfach verbinden');
  await expect(second.getByRole('log')).not.toContainText('Wunderbar!');
  await second.getByRole('button', { name: 'Verschlüsselung' }).click();
  const restore = second.getByRole('dialog');
  await restore.getByRole('button', { name: 'Aus Sicherung wiederherstellen' }).click();
  await restore.locator('input[type=file]').setInputFiles(saved);
  await restore.getByLabel(/Passwort für/).fill(password);
  await restore.locator('button[type=submit]').click();
  await expect(second.getByRole('log')).toContainText('Wunderbar!');
  await expect(second.getByRole('log')).not.toContainText('Wie war der Kurs?');
  await second.locator('.seal-note').getByRole('button').click();
  await restore.getByRole('button', { name: 'Empfänger bestätigen' }).click();
  await expect(second.getByRole('log')).toContainText('Wie war der Kurs?');
  await second.close();

  await fan.getByRole('button', { name: 'Optionen für Wunderbar!' }).click();
  await safe.getByRole('button', { name: 'Bearbeiten' }).click();
  await safe.locator('textarea').fill('Grossartig!');
  await safe.getByRole('button', { name: 'Speichern' }).click();
  await expect(log).toContainText('Grossartig!');
  await expect(log.locator('img')).toHaveAttribute('src', /^blob:/);
  expect(sent.join(' ')).not.toContain('Grossartig!');

  await fan.getByRole('button', { name: 'Verschlüsselung' }).click();
  await safe.getByRole('button', { name: 'Schlüssel ersetzen' }).click();
  await safe.getByRole('checkbox').check();
  await safe.locator('button[type=submit]').click();
  await expect(page.locator('.seal-note')).toContainText('Neue Empfänger');
  await expect(incoming).not.toContainText('Grossartig!');
  for (const client of [page, fan]) {
    await client.locator('.seal-note').getByRole('button').click();
    await client.getByRole('button', { name: 'Empfänger bestätigen' }).click();
  }
  await page.getByRole('textbox', { name: 'Nachricht', exact: true }).fill('Neuer Schlüssel');
  await page.getByRole('button', { name: 'Senden', exact: true }).click();
  await expect(incoming).toContainText('Neuer Schlüssel');
  await expect(incoming).not.toContainText('Grossartig!');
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
