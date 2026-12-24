import {
  addPaidMessage,
  expect,
  expectAccessible,
  openArea,
  openVisitor,
  shot,
  sound,
  test,
} from './helpers';

test.use({ actionTimeout: 15_000 });

test('zeigt Overlays und gibt Nachrichten für den Stream frei', async ({ page, browser, baseURL }) => {
  test.setTimeout(120_000);
  const problems: string[] = [];
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
  page.on('pageerror', (e) => problems.push(e.message));
  const dialog = page.getByRole('dialog');
  const link = dialog.getByLabel('Link', { exact: true });
  const handle = await openArea(page);
  await page.goto('/studio/stream-alerts');
  await page.getByRole('button', { name: 'Einschalten' }).click();
  await expect(page.getByText('Die Stream-Werkzeuge sind ausgeschaltet')).toBeHidden();
  await page.getByRole('button', { name: 'Quelle anlegen' }).click();
  const alertUrl = await link.inputValue();
  await dialog.getByRole('button', { name: 'Fertig' }).click();

  // Bestenliste anlegen und gestalten.
  await page.getByRole('button', { name: 'Overlay anlegen' }).click();
  await page.getByRole('button', { name: 'Bestenliste', exact: true }).click();
  await expect(dialog.getByText('mit Breite 400 und Höhe 600')).toBeVisible();
  const overlayUrl = await link.inputValue();
  expect(overlayUrl).toMatch(/\/stream-overlay#[\w-]{43}$/);
  await dialog.getByRole('button', { name: 'Fertig' }).click();
  await page.getByRole('button', { name: 'Bestenliste gestalten' }).click();
  await dialog.getByLabel('Zeitraum').selectOption('Letzte 7 Tage');
  await dialog.getByLabel('Anzahl Plätze').selectOption('3');
  await expect(dialog.locator('.overlay-card')).toContainText('Top der Woche');
  await expect(dialog.locator('.overlay-card li')).toHaveCount(3);
  await expectAccessible(page);
  await shot(page, '90-overlay-gestalten');
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('Bestenliste · Letzte 7 Tage')).toBeVisible();

  // Freigabe, Vorlesen, Mindestbetrag und Link für die Moderation.
  const panel = page.getByRole('region', { name: 'Nachrichten im Stream' });
  await panel.getByRole('switch', { name: 'Erst nach Freigabe zeigen' }).click();
  await expect(panel.getByRole('switch', { name: 'Erst nach Freigabe zeigen' })).toBeChecked();
  await panel.getByRole('switch', { name: 'Nachricht vorlesen' }).click();
  await expect(panel.getByRole('switch', { name: 'Nachricht vorlesen' })).toBeChecked();
  await panel.getByLabel('Nachricht ab diesem Betrag').fill('viel');
  await panel.getByRole('button', { name: 'Speichern' }).click();
  await expect(panel.getByText('Gib einen Betrag an')).toBeVisible();
  await panel.getByLabel('Nachricht ab diesem Betrag').fill('2.50');
  await panel.getByRole('button', { name: 'Speichern' }).click();
  await expect(panel.getByText('Gib einen Betrag an')).toBeHidden();
  await panel.getByRole('button', { name: 'Link erstellen' }).click();
  const moderationUrl = await link.inputValue();
  await dialog.getByRole('button', { name: 'Fertig' }).click();
  await addPaidMessage(handle, 'Lea', 'Danke für den tollen Abend!');
  await addPaidMessage(handle, 'Noa', 'Kauf bei mir ein!');
  await expect(panel.getByText('Danke für den tollen Abend!')).toBeVisible({ timeout: 10_000 });
  await expectAccessible(page);
  await shot(page, '91-nachrichten', true);

  // Die Quelle in OBS liest vor. Hier fehlt das Programm dafür, darum legt der Test den Ton bei.
  const source = await (await openVisitor(browser, baseURL)).context().newPage();
  source.on('pageerror', (e) => problems.push(e.message));
  source.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
  await source.addInitScript(() => {
    Object.assign(window, { obsstudio: {}, played: [] });
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      (window as unknown as { played: string[] }).played.push(this.src);
      return play.call(this);
    };
  });
  const audio = sound('stimme.wav', 1).buffer.toString('base64');
  await source.routeWebSocket(/alert-stream/, (ws) => {
    const server = ws.connectToServer();
    server.onMessage((data) => {
      const alert = JSON.parse(String(data));
      ws.send(JSON.stringify({ ...alert, speech: alert.speech && { ...alert.speech, audio } }));
    });
  });
  await source.goto(alertUrl);
  await expect(page.getByText('Verbunden', { exact: true })).toBeVisible({ timeout: 15_000 });

  // Die Moderation entscheidet ohne Konto.
  const moderation = await openVisitor(browser, baseURL);
  moderation.on('pageerror', (e) => problems.push(e.message));
  await moderation.goto(moderationUrl);
  await expect(moderation.getByRole('heading', { name: /^Nachrichten im Stream von/ })).toBeVisible();
  await expectAccessible(moderation);
  await shot(moderation, '92-freigabe');
  await moderation.getByRole('button', { name: 'Nachricht von Lea freigeben' }).click();
  await expect(source.getByText('Danke für den tollen Abend!')).toBeVisible();
  await expect
    .poll(() => source.evaluate(() => (window as unknown as { played: string[] }).played))
    .toEqual([expect.stringMatching(/^blob:/)]);
  await moderation.getByRole('button', { name: 'Nachricht von Noa ablehnen' }).click();
  await expect(moderation.getByText('Gerade wartet keine Nachricht.')).toBeVisible();
  await expect(source.getByText('Noa gibt CHF 10 Trinkgeld')).toBeVisible({ timeout: 15_000 });
  await expect(source.getByText('Kauf bei mir ein!')).toBeHidden();
  await expect(panel.getByText('Gerade wartet keine Nachricht.')).toBeVisible({ timeout: 10_000 });

  // Das Overlay ist durchsichtig und zeigt beide.
  const overlay = await openVisitor(browser, baseURL);
  overlay.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
  await overlay.setViewportSize({ width: 400, height: 600 });
  await overlay.goto(overlayUrl);
  await expect(overlay.getByText('Top der Woche')).toBeVisible();
  await expect(overlay.locator('.overlay-card li')).toHaveCount(2);
  await expect(overlay.getByText('Verbunden. Füge die Adresse')).toBeVisible();
  await expectAccessible(overlay);
  await shot(overlay, '93-overlay');

  // Gesperrt gilt der Link sofort nicht mehr, auch auf der offenen Seite.
  await panel.getByRole('button', { name: 'Sperren' }).click();
  await expect(moderation.getByRole('heading', { name: 'Dieser Link gilt nicht mehr' })).toBeVisible({
    timeout: 10_000,
  });
  await expectAccessible(moderation);
  expect(problems).toEqual([]);
});
