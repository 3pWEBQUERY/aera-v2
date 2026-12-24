import type { Page } from '@playwright/test';
import { expect, expectAccessible, openArea, PHOTO, shot, test } from './helpers';

const pdf = (name: string) => ({
  name,
  mimeType: 'application/pdf',
  buffer: Buffer.from('%PDF-1.4 Beispiel'),
});

/** Der Worker holt die Kurse aus dem Netz; hier zählt nur, was der Editor daraus macht. */
const fixedRate = (page: Page) =>
  page.route('**/price-suggestions', async (route) => {
    const { amount } = route.request().postDataJSON();
    await route.fulfill({
      json: {
        suggestions: ['EUR', 'USD'].map((currency, i) => ({
          currency,
          amount_minor: amount.amount_minor + (i + 1) * 50,
        })),
        rate_date: '2026-12-21',
      },
    });
  });

test('verkauft Dateien und Lizenzschlüssel', async ({ page }) => {
  test.setTimeout(120_000);
  const problems: string[] = [];
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
  page.on('pageerror', (e) => problems.push(e.message));
  await openArea(page);
  const dialog = page.getByRole('dialog');
  const toast = page.locator('.toast');
  const card = (name: string) => page.locator('.offer-row').filter({ hasText: name });
  await page.goto('/studio/angebote');

  // Ohne Datei und Preis erscheint nichts, und der Fokus zeigt, was fehlt.
  await expect(async () => {
    await page.getByRole('button', { name: 'Erstellen', exact: true }).click({ timeout: 1000 });
    await page.getByRole('button', { name: /^Produkt / }).click({ timeout: 1000 });
  }).toPass({ timeout: 15_000 });
  await dialog.getByLabel('Name des Produkts').fill('Zeichenheft');
  await dialog.getByRole('button', { name: 'Veröffentlichen' }).click();
  await expect(dialog.getByText('Füge mindestens eine Datei hinzu.')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Dateien wählen' })).toBeFocused();

  await dialog.getByLabel('Beschreibung').fill('24 Seiten mit Skizzen aus Zürich.\n\nZum Ausdrucken in A4.');
  await dialog.getByTestId('product-cover').setInputFiles(PHOTO);
  await expect(dialog.getByRole('button', { name: 'Bild ändern' })).toBeVisible({ timeout: 30_000 });
  await dialog
    .getByTestId('product-files')
    .setInputFiles([{ name: 'virus.exe', mimeType: 'application/x-msdownload', buffer: Buffer.from('x') }]);
  await expect(dialog.getByText('Diese Art von Datei geht nicht.')).toBeVisible();
  await dialog.getByTestId('product-files').setInputFiles([pdf('heft.pdf'), pdf('extra.pdf')]);
  await expect(dialog.getByText('extra.pdf', { exact: true })).toBeVisible();
  await dialog.getByText('Freie Preiswahl').click();
  await dialog.getByLabel('Mindestpreis', { exact: true }).fill('5');
  await dialog.getByLabel('Vorschlag, freiwillig').fill('12');
  await fixedRate(page);
  await dialog.getByRole('button', { name: 'CHF 5 umrechnen' }).click();
  await expect(dialog.getByLabel('Mindestpreis in EUR')).toHaveValue('5.50');
  await expect(dialog.getByLabel('Vorschlag in USD')).toHaveValue('13');
  await expect(dialog.getByText('Kurs der EZB vom Montag, 21. Dezember 2026')).toBeVisible();
  // Ein Vorschlag unter dem Mindestpreis hält das Speichern auf.
  await dialog.getByLabel('Vorschlag in USD').fill('3');
  await dialog.getByRole('button', { name: 'Veröffentlichen' }).click();
  await expect(dialog.getByLabel('Vorschlag in USD')).toBeFocused();
  await dialog.getByLabel('Vorschlag in USD').fill('');
  await expectAccessible(page);
  await shot(page, '90-produkt');
  await dialog.getByRole('button', { name: 'Veröffentlichen' }).click();
  await expect(toast).toContainText('Dein Produkt ist bereit.');
  await expect(card('Zeichenheft')).toContainText('2 Dateien');
  await expect(card('Zeichenheft')).not.toContainText('Entwurf');

  // Lizenzschlüssel
  await page.getByRole('button', { name: 'Produkt anlegen' }).click();
  await dialog.getByLabel('Name des Produkts').fill('Plugin');
  await dialog.getByText('Lizenzschlüssel', { exact: true }).click();
  await dialog.getByLabel('Betrag').fill('29');
  await dialog.getByRole('button', { name: 'Veröffentlichen' }).click();
  await expect(dialog.getByText('Trag mindestens einen Schlüssel ein.')).toBeVisible();
  await dialog.getByLabel('Neue Schlüssel, je Zeile einer').fill('AAA-111\nAAA-222\n\nAAA-111\n');
  await expectAccessible(page);
  await shot(page, '91-schluessel');
  await dialog.getByRole('button', { name: 'Veröffentlichen' }).click();
  await expect(toast).toContainText('Ein Schlüssel war schon da.');
  await expect(card('Plugin')).toContainText('2 Schlüssel frei');
  await expectAccessible(page);
  await shot(page, '92-angebote', true);

  // Aus dem Shop nehmen und zurück.
  await page.getByRole('button', { name: 'Plugin: Produkt bearbeiten' }).click();
  await dialog.getByRole('button', { name: 'Aus dem Shop nehmen' }).click();
  await expect(card('Plugin')).toContainText('Entwurf');
  await toast.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(card('Plugin')).not.toContainText('Entwurf');

  // So sehen Fans den Shop und das Produkt.
  await page.goto('/seite/ansicht');
  await expect(page.getByRole('heading', { level: 2, name: 'Shop' })).toBeVisible();
  await expectAccessible(page);
  await shot(page, '93-shop', true);
  await page.getByRole('link', { name: /Zeichenheft/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Zeichenheft' })).toBeVisible();
  await expect(page.getByText('2 Dateien (PDF)')).toBeVisible();
  await expect(page.getByText('Vorschlag: CHF 12')).toBeVisible();
  await expect(page.getByText('heft.pdf')).toHaveCount(0);
  await expectAccessible(page);
  await shot(page, '94-produktseite', true);
  expect(problems).toEqual([]);
});

test('liefert die Dateien nur an Berechtigte', async ({ page, browser }) => {
  await openArea(page);
  const { id, media } = await page.evaluate(async () => {
    const csrf = /csrf=([^;]+)/.exec(document.cookie)![1]!;
    const send = async (path: string, body?: object) =>
      (
        await fetch(`/v1${path}`, {
          method: 'POST',
          headers: { 'x-csrf-token': csrf, ...(body && { 'content-type': 'application/json' }) },
          body: body && JSON.stringify(body),
        })
      ).json();
    const type = 'application/pdf';
    const upload = await send('/media', {
      kind: 'file',
      purpose: 'product',
      file_name: 'heft.pdf',
      mime_type: type,
      size_bytes: 3,
    });
    await fetch(upload.upload_url, { method: 'PUT', headers: upload.headers, body: 'abc' });
    let media = await send(`/media/${upload.media_id}/complete`);
    // Erst nach der Prüfung lässt sich die Datei verkaufen.
    while (media.status === 'processing') {
      await new Promise((resolve) => setTimeout(resolve, 200));
      media = await (await fetch(`/v1/media/${upload.media_id}`)).json();
    }
    const product = await send('/products', {
      kind: 'file',
      name: 'Zeichenheft',
      file_media_ids: [upload.media_id],
    });
    return { id: product.id as string, media: upload.media_id as string };
  });

  // Der Creator selbst sieht, was Käufer bekommen.
  await page.goto(`/bibliothek/produkt/${id}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Zeichenheft' })).toBeVisible();
  await expectAccessible(page);
  await shot(page, '95-auslieferung');
  const download = page.waitForEvent('download');
  await expect(async () => {
    await page.getByRole('button', { name: /Herunterladen/ }).click();
    await Promise.race([download, page.waitForTimeout(1500).then(() => Promise.reject(new Error('wartet')))]);
  }).toPass();
  expect((await download).suggestedFilename()).toBe('heft.pdf');

  const stranger = await browser.newContext();
  const other = await stranger.newPage();
  await other.goto(`/bibliothek/produkt/${id}`);
  await expect(other).toHaveURL(/\/anmelden\?weiter=/);
  expect((await other.request.get(`/v1/products/${id}/delivery`)).status()).toBe(401);
  expect((await other.request.post(`/v1/media/${media}/link`)).status()).toBe(404);
  await stranger.close();
});

test('verkauft eine Stufe in drei Währungen', async ({ page }) => {
  await openArea(page);
  await fixedRate(page);
  await page.goto('/studio/angebote');
  const dialog = page.getByRole('dialog');
  await expect(async () => {
    await page.getByRole('button', { name: 'Stufe anlegen' }).click({ timeout: 1000 });
    await expect(dialog).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 15_000 });
  await dialog.getByLabel('Name der Stufe').fill('Atelier');
  await dialog.getByLabel('Preis im Monat').fill('9');
  await dialog.getByRole('button', { name: 'CHF 9 umrechnen' }).click();
  await expect(dialog.getByLabel('Preis in EUR')).toHaveValue('9.50');
  // Leer heisst: In dieser Währung nicht zu kaufen.
  await dialog.getByLabel('Preis in USD').fill('');
  await expectAccessible(page);
  await shot(page, '94-waehrungen');
  await dialog.getByRole('button', { name: 'Entwurf speichern' }).click();
  await expect(dialog).toBeHidden();
  const { items } = await (await page.request.get('/v1/tiers')).json();
  const prices = items.find((tier: { name: string }) => tier.name === 'Atelier').prices;
  expect(prices.map((p: { currency: string; amount_minor: number }) => [p.currency, p.amount_minor])).toEqual(
    [
      ['CHF', 900],
      ['EUR', 950],
    ],
  );
});
