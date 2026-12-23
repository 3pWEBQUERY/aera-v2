import {
  expect,
  expectAccessible,
  film,
  newEmail,
  openArea,
  openCheckout,
  openFan,
  PHOTO,
  publishPage,
  send,
  setUpPayouts,
  shot,
  signIn,
  sound,
  test,
  withStripe,
} from './helpers';

test.use({ actionTimeout: 15_000 });

test('Ein Fan schaltet einen gesperrten Anhang frei', async ({ page, browser }) => {
  test.setTimeout(240_000);
  const handle = await openArea(page);
  await publishPage(page);
  await send(page, 'PATCH', '/creators/me/features/inbox', { enabled: true });
  await send(page, 'PUT', '/inbox/settings', {
    who_can_write: 'everyone',
    paid_messages_enabled: false,
    reply_deadline_days: 7,
    prices: [],
  });

  const fan = await openFan(browser, page, '10.77.2.3');
  await withStripe(fan.context());
  await signIn(fan, newEmail());
  await expect(fan).toHaveURL('/uebersicht');
  await fan.goto(`/nachricht/${handle}`);
  await fan.getByLabel('Dein Name').fill('Noah Frei');
  await fan.getByLabel('Nachricht', { exact: true }).fill('Hast du die Aufnahme?');
  await fan.getByRole('button', { name: 'Senden' }).click();
  await expect(fan).toHaveURL(/\/postfach\/[0-9a-f-]{36}$/);

  // Ohne Auszahlung gehen Anhänge nur kostenlos.
  await page.goto('/studio/postfach');
  await page.getByRole('link', { name: /Noah Frei/ }).click();
  const own = page.getByRole('log');
  const files = page.getByTestId('message-file');
  await files.setInputFiles({
    name: 'Notizen.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.4'),
  });
  await expect(page.getByText('Verkaufen kannst du Anhänge, sobald')).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Senden' }).click();
  await expect(fan.getByRole('log').getByText('Notizen.pdf').first()).toBeVisible();
  const download = fan.waitForEvent('download');
  await fan.getByRole('button', { name: /Herunterladen Notizen.pdf/ }).click();
  expect((await download).suggestedFilename()).toBe('Notizen.pdf');

  await setUpPayouts(page);
  await page.goto('/studio/postfach');
  await page.getByRole('link', { name: /Noah Frei/ }).click();
  await files.setInputFiles([PHOTO]);
  await expect(page.getByRole('button', { name: 'mira.jpg entfernen' })).toBeVisible({ timeout: 30_000 });
  await files.setInputFiles(sound('demo.wav', 2));
  await expect(page.getByRole('button', { name: 'demo.wav entfernen' })).toBeVisible({ timeout: 30_000 });
  await files.setInputFiles(film('probe.mp4', 8));
  await expect(page.getByRole('button', { name: 'probe.mp4 entfernen' })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('textbox', { name: 'Nachricht' }).fill('Die ungekürzte Fassung');
  await page.getByLabel('Gegen Bezahlung').check();
  await page.getByRole('button', { name: 'Senden' }).click();
  await expect(page.getByLabel('Preis für alle Anhänge')).toBeFocused();
  await page.getByLabel('Preis für alle Anhänge').fill('5');
  await expectAccessible(page);
  await shot(page, '90-anhang-waehlen');
  await page.getByRole('button', { name: 'Senden' }).click();
  await expect(own).toContainText(/CHF.5 · Noch nicht freigeschaltet/);
  await expect(page.getByLabel('Gegen Bezahlung')).toBeHidden();
  // Das Video wird noch umgewandelt. Die Nachricht geht auch dann raus, wenn der Creator die Seite schliesst.
  await expect(own.getByText(/^Dein Video wird vorbereitet/)).toBeVisible();
  await expectAccessible(page);
  await shot(page, '89-video-wird-vorbereitet');
  const inbox = page.url();
  await page.goto('/studio');
  await expect(fan.getByRole('log')).toContainText('Die ungekürzte Fassung', { timeout: 90_000 });
  await page.goto(inbox);
  await expect(own.getByText(/^Dein Video wird vorbereitet/)).toHaveCount(0);
  await shot(page, '91-anhang-gesendet');

  // Der Fan sieht Text, Preis und ein unkenntliches Bild. Ein angefangener Text überlebt den Kauf.
  const log = fan.getByRole('log');
  await expect(log).toContainText('Die ungekürzte Fassung');
  await expect(log.locator('.sealed')).toHaveCount(3);
  await expect(log).not.toContainText(/demo|probe/);
  // Unkenntlich sind das Bild und das Standbild des Videos.
  await expect(log.locator('.sealed img')).toHaveCount(2);
  for (const image of await log.locator('.sealed img').all()) {
    await expect(image).toHaveAttribute('src', /\/blur$/);
    await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  }
  const draft = fan.getByRole('textbox', { name: 'Nachricht' });
  await draft.fill('Danke dir');
  await expectAccessible(fan);
  await shot(fan, '92-anhang-gesperrt');
  const checkout = await openCheckout(fan, /Für CHF.5 freischalten/);
  await expect(checkout.getByRole('heading', { name: 'Anhang von Mira Vale' })).toBeVisible();
  for (const box of await checkout.getByRole('checkbox').all()) await box.check();
  await shot(fan, '93-kasse-anhang');
  await checkout.getByRole('button', { name: 'Weiter zur Zahlung' }).click();
  await checkout.getByRole('button', { name: 'CHF 5 bezahlen' }).click();
  await expect(checkout.getByRole('heading', { name: 'Freigeschaltet' })).toBeVisible();
  await checkout.getByRole('button', { name: 'Schliessen' }).click();
  await expect(log.locator('.sealed')).toHaveCount(0);
  await expect(log.getByRole('img', { name: 'Bild mira.jpg' })).toBeVisible();
  await expect(log).toContainText(/CHF.5 · Freigeschaltet/);
  await expect(draft).toHaveValue('Danke dir');
  await expect(own).toContainText(/CHF.5 · Freigeschaltet/);
  await expectAccessible(fan);
  await shot(fan, '94-anhang-offen');
  const player = log.getByRole('region', { name: 'Video: probe' });
  await player.getByRole('button', { name: /^Abspielen/ }).click();
  await expect
    .poll(() => player.locator('video').evaluate((v: HTMLVideoElement) => v.currentTime))
    .toBeGreaterThan(0.5);
  await shot(fan, '94-video-laeuft');
});
