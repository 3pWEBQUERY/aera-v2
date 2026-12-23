import { expect, expectAccessible, openArea, PHOTO, shot, sound, test } from './helpers';

test.use({ actionTimeout: 15_000 });

test('zeigt den Testalarm in der Browser-Quelle', async ({ page, browser }) => {
  test.setTimeout(120_000);
  const problems: string[] = [];
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
  page.on('pageerror', (e) => problems.push(e.message));
  const dialog = page.getByRole('dialog');
  await openArea(page);

  await page.goto('/studio/stream-alerts');
  await page.getByRole('button', { name: 'Einschalten' }).click();
  await expect(page.getByText('Die Stream-Werkzeuge sind ausgeschaltet')).toBeHidden();
  await page.getByRole('button', { name: 'Quelle anlegen' }).click();
  await expect(dialog.getByRole('heading', { name: 'Dein Link für OBS' })).toBeVisible();
  const url = await dialog.getByLabel('Link', { exact: true }).inputValue();
  expect(url).toMatch(/\/stream-alerts#[\w-]{43}$/);
  await expectAccessible(page);
  await shot(page, '80-link');
  await dialog.getByRole('button', { name: 'Fertig' }).click();
  await expect(page.getByText('Nicht verbunden')).toBeVisible();
  await expectAccessible(page);
  await shot(page, '81-alerts');

  // Ohne OBS gibt es keinen Testalarm.
  const alarm = async (event: string) => {
    await page.getByRole('button', { name: 'Testalarm' }).click();
    await page.getByRole('button', { name: event, exact: true }).click();
  };
  await alarm('Trinkgeld');
  await expect(page.getByText('OBS ist nicht verbunden.')).toBeVisible();

  // Im gewöhnlichen Browser erklärt die Quelle, was zu tun ist; in OBS bleibt sie leer.
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, locale: 'de-CH' });
  const plain = await context.newPage();
  await plain.goto(url);
  await expect(plain.getByText('Verbunden. Füge die Adresse')).toBeVisible();
  await expectAccessible(plain);
  await plain.close();
  const source = await context.newPage();
  source.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
  await source.addInitScript('window.obsstudio = {}');
  await source.goto(url);
  await expect(page.getByText('Verbunden', { exact: true })).toBeVisible({ timeout: 15_000 });
  await expect(source.locator('main')).toHaveText('Stream-Alerts');
  expect(await source.evaluate(() => getComputedStyle(document.documentElement).backgroundColor)).toBe(
    'rgba(0, 0, 0, 0)',
  );
  await alarm('Trinkgeld');
  await expect(source.getByText('Noa gibt CHF 5 Trinkgeld')).toBeVisible();
  await expect(source.getByText('Toller Stream!')).toBeVisible();
  await source.waitForTimeout(600);
  await shot(source, '82-quelle');
  await expect(source.getByText('Toller Stream!')).toBeHidden({ timeout: 10_000 });
  await expect(page.getByText(/^Zuletzt gezeigt:/)).toBeVisible({ timeout: 10_000 });

  // Eigenes Design, Bild und Ton; die offene Quelle übernimmt beides ohne Neuladen.
  await page.getByRole('button', { name: 'Gestalten' }).click();
  const tip = dialog.getByRole('region', { name: 'Trinkgeld' });
  await dialog.getByRole('button', { name: 'Unten' }).click();
  await tip.getByLabel('Text').fill('');
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(tip.getByText('Schreib einen Text.')).toBeVisible();
  await expect(tip.getByLabel('Text')).toBeFocused();
  await tip.getByLabel('Text').fill('Merci {name} für {betrag}!');
  await tip.getByLabel('Dauer in Sekunden').fill('4');
  await tip.getByLabel('Ab diesem Betrag').fill('2.50');
  await dialog.getByTestId('tip-image').setInputFiles(PHOTO);
  await expect(tip.getByRole('button', { name: 'Bild entfernen' })).toBeVisible({ timeout: 30_000 });
  await dialog.getByTestId('tip-sound').setInputFiles(sound('ping.wav', 1));
  await expect(tip.getByText('Eigener Ton', { exact: true })).toBeVisible({ timeout: 30_000 });
  await dialog.getByRole('region', { name: 'Kauf' }).getByRole('switch').uncheck();
  await dialog.getByRole('button', { name: 'Trinkgeld', exact: true }).click();
  await expect(dialog.locator('.alert-preview')).toContainText('Merci Noa für CHF 5!');
  await expectAccessible(page);
  await shot(page, '83-gestalten');
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(dialog).toBeHidden();
  const audio = source.waitForResponse((r) => r.request().resourceType() === 'media');
  await alarm('Trinkgeld');
  await expect(source.getByText('Merci Noa für CHF 5!')).toBeVisible();
  expect((await audio).ok()).toBe(true);
  await source.waitForTimeout(600);
  await shot(source, '84-quelle-bild');
  await shot(page, '85-verbunden');

  // Ein neuer Link trennt den alten.
  await page.getByRole('button', { name: /^Optionen für/ }).click();
  await page.getByRole('button', { name: 'Neuer Link' }).click();
  await dialog.getByRole('button', { name: 'Neuer Link' }).click();
  await expect(dialog.getByLabel('Link', { exact: true })).not.toHaveValue(url);
  await dialog.getByRole('button', { name: 'Fertig' }).click();
  await expect(page.getByText('Nicht verbunden')).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: /^Optionen für/ }).click();
  await page.getByRole('button', { name: 'Quelle löschen' }).click();
  await dialog.getByRole('button', { name: 'Quelle löschen' }).click();
  await expect(page.getByRole('button', { name: 'Quelle anlegen' })).toBeVisible();
  // Den Testalarm ohne OBS lehnt die API mit 409 ab, das meldet auch der Browser.
  expect(problems.filter((text) => !text.includes('409'))).toEqual([]);
});
