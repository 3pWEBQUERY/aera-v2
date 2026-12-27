import type { Page } from '@playwright/test';
import { expect, expectAccessible, expectFullScreen, openArea, PHOTO, send, shot, test } from './helpers';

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

const shipping = (page: Page, enabled = true) =>
  send(page, 'PUT', '/shop/settings', {
    rates: enabled
      ? [
          {
            id: crypto.randomUUID(),
            name: 'Post',
            countries: ['CH'],
            price: 0,
            per_kg: 0,
            free_from: null,
            days: '2 Tage',
            pickup: false,
            express: false,
          },
        ]
      : [],
    origin: null,
    returns: '',
    pickup_info: '',
    member_free: false,
  });

async function openNewProduct(page: Page) {
  await page.goto('/studio/angebote');

  await expect(async () => {
    await page.getByRole('button', { name: 'Erstellen', exact: true }).click({ timeout: 1000 });
    await page.getByRole('button', { name: /^Produkt / }).click({ timeout: 1000 });
  }).toPass({ timeout: 15_000 });
  return page.getByRole('dialog');
}

test('verkauft Dateien und Lizenzschlüssel', async ({ page }) => {
  test.setTimeout(120_000);
  const problems: string[] = [];
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
  page.on('pageerror', (e) => problems.push(e.message));
  await openArea(page);
  const dialog = page.getByRole('dialog');
  const toast = page.locator('.toast');
  const card = (name: string) => page.locator('.offer-row').filter({ hasText: name });
  await openNewProduct(page);
  // Ohne Datei und Preis erscheint nichts, und der Fokus zeigt, was fehlt.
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
  const keys = dialog.getByLabel('Neue Schlüssel, je Zeile einer');
  await expect(keys).toHaveAttribute('required');
  await expect(keys).toBeFocused();
  await keys.fill('AAA-111\nAAA-222\n\nAAA-111\n');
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
  const cover = page.getByRole('button', { name: /Vergrössern.*Zeichenheft/ });
  await cover.click();
  const viewer = page.getByRole('dialog', { name: 'Zeichenheft' });
  await expectFullScreen(viewer);
  await expect(viewer.getByRole('img')).toBeVisible();
  await viewer.getByRole('button', { name: 'Vergrössern' }).click();
  await expect(viewer.getByRole('button', { name: 'Verkleinern' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(cover).toBeFocused();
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

test('zeigt beim Anlegen alle Pflichtfelder und erlaubt einen unvollständigen Entwurf', async ({ page }) => {
  await openArea(page);
  const editor = await openNewProduct(page);
  const name = editor.getByLabel('Name des Produkts');
  const price = editor.getByLabel('Betrag', { exact: true });
  await expect(name).toHaveAttribute('required');
  await expect(price).toHaveAttribute('required');
  await editor.getByRole('button', { name: 'Veröffentlichen' }).click();
  await expect(name).toBeFocused();
  await expect(editor.getByRole('button', { name: '3 Felder prüfen' })).toBeVisible();
  await expect(name).toHaveAccessibleDescription('Gib dem Produkt einen Namen.');
  await expect(price).toHaveAccessibleDescription(/Gib einen Betrag/);
  await name.fill('Erstes Schnittmuster');
  await expect(editor.getByRole('button', { name: '2 Felder prüfen' })).toBeVisible();
  await expect(editor.getByText('Füge mindestens eine Datei hinzu.')).toBeVisible();
  await expectAccessible(page);
  await shot(page, 'produkt-pflichtfelder');
  await editor.getByRole('button', { name: 'Als Entwurf speichern' }).click();
  await expect(editor).toBeHidden();
  await expect(page.locator('.offer-row').filter({ hasText: 'Erstes Schnittmuster' })).toContainText(
    'Entwurf',
  );
});

test('öffnet die passende Produktoption und ordnet auch API-Fehler der Variante zu', async ({ page }) => {
  test.setTimeout(90000);
  await openArea(page);
  await shipping(page);
  const editor = await openNewProduct(page);
  const publish = editor.getByRole('button', { name: 'Veröffentlichen' });
  await editor.getByLabel('Name des Produkts').fill('Handgestrickte Mütze');
  await editor.getByLabel('Physisches Produkt').check();
  await editor.getByLabel('Betrag', { exact: true }).fill('35');
  const weight = editor.getByLabel('Gewicht (g)');
  await weight.fill('');
  await editor.getByRole('button', { name: '+ Variante' }).click();
  const second = editor.getByLabel('Farbe / Grösse').nth(1);
  await editor.getByText('Personalisierung', { exact: true }).click();
  await editor.getByRole('button', { name: '+ Feld' }).click();
  await editor.getByLabel('Frage', { exact: true }).fill('Verpackung');
  await editor.getByLabel('Feldtyp').selectOption('choice');
  await editor.getByText('Personalisierung', { exact: true }).click();
  await publish.click();
  await expect(weight).toBeFocused();
  await expect(weight).toHaveAccessibleDescription(/Gewicht in ganzen Gramm/);
  await expect(second).toHaveAttribute('aria-invalid', 'true');
  await weight.fill('300');
  await editor.getByRole('button', { name: '2 Felder prüfen' }).click();
  await expect(second).toBeFocused();
  await shot(page, 'produkt-variantenfehler');
  await second.fill('Grau');
  await publish.click();
  const options = editor.getByLabel('Optionen mit Komma trennen');
  await expect(options).toBeFocused();
  await expect(options).toHaveAccessibleDescription(/1 bis 30 Optionen/);
  await options.fill('Karton,Beutel');
  await editor.getByLabel('Feldtyp').selectOption('text');
  await editor.getByLabel('Feldtyp').selectOption('choice');
  await expect(options).toHaveValue('Karton,Beutel');
  await page.route(
    '**/v1/products',
    async (route) => {
      if (route.request().method() !== 'POST') return route.continue();
      await route.fulfill({
        status: 422,
        json: {
          code: 'invalid_input',
          errors: [{ field: 'goods.variants.1.name', code: 'too_small' }],
        },
      });
    },
    { times: 1 },
  );
  await publish.click();
  await expect(second).toBeFocused();
  await expect(second).toHaveAccessibleDescription(/Gib der Variante/);
  await expect(editor.getByText('Prüfe deine Eingabe.')).toHaveCount(0);
  await weight.fill('250');
  await expect(second).toHaveAttribute('aria-invalid', 'true');
  await second.fill('Hellgrau');
  await expect(second).not.toHaveAttribute('aria-invalid', 'true');
  await publish.click();
  await expect(editor).toBeHidden();
});

test('zeigt ungültige optionale Preise und Rabatte auch im Entwurf am Feld', async ({ page }) => {
  await openArea(page);
  await shipping(page);
  const editor = await openNewProduct(page);
  await editor.getByLabel('Name des Produkts').fill('Schal');
  await editor.getByLabel('Physisches Produkt').check();
  const panel = editor.getByText('Kollektion, Aktion und Mitgliedervorteile', { exact: true });
  await panel.click();
  const sale = editor.getByLabel('Aktionspreis');
  const discount = editor.getByLabel('Mitgliederrabatt');
  await sale.fill('0.25');
  await discount.fill('95');
  await panel.click();
  const draft = editor.getByRole('button', { name: 'Als Entwurf speichern' });
  await draft.click();
  await expect(sale).toBeFocused();
  await expect(sale).toHaveAccessibleDescription(/zwischen CHF\s1 und CHF/);
  await expect(discount).toHaveAccessibleDescription(/0 bis 90/);
  await sale.fill('');
  await editor.getByRole('button', { name: '1 Feld prüfen' }).click();
  await expect(discount).toBeFocused();
  await discount.fill('10');
  await expect(editor.getByRole('button', { name: '1 Feld prüfen' })).toHaveCount(0);
  await draft.click();
  await expect(editor).toBeHidden();
});

test('schaltet Waren erst nach dem Speichern frei und behält Eingaben beim Wechsel zum Versand', async ({
  page,
  isMobile,
  browserName,
}) => {
  await openArea(page);
  const editor = await openNewProduct(page);
  const name = editor.getByLabel('Name des Produkts');
  const physical = editor.getByLabel('Physisches Produkt');
  await name.fill('Beanie');
  await expect(physical).toBeDisabled();
  await expect(editor.getByText(/Speichere zuerst ein Versandprofil/)).toBeVisible();
  await expect(editor.getByLabel('Lizenzschlüssel', { exact: true })).toBeEnabled();
  await expect(editor).toHaveCSS('opacity', '1');
  await expectAccessible(page);
  await shot(page, 'produkt-versand-fehlt');
  const opened = page.context().waitForEvent('page');
  await editor.getByRole('link', { name: 'Versand einrichten' }).click();
  const setup = await opened;
  await expect(setup).toHaveURL(/studio\/versand$/);
  await setup.getByRole('button', { name: '+ Versandprofil' }).click();
  await setup.getByLabel('Kostenlos ab').fill('0.10');
  await setup.getByLabel('Versandart').selectOption('pickup');
  await setup.getByLabel('Bezeichnung').fill('Abholung am Markt');
  await setup.getByLabel('Ländercodes').fill('ch');
  await setup.getByLabel('Abholbereit nach').fill('2 Tage');
  const save = setup.getByRole('button', { name: 'Versand speichern' });
  await save.click();
  await expect(setup.getByLabel('Öffentlicher Abholort')).toBeFocused();
  await expect(physical).toBeDisabled();
  await setup.getByLabel('Öffentlicher Abholort').fill('Wochenmarkt, Samstag 9–12 Uhr');
  await save.click();
  await expect(setup.getByText('Versand gespeichert')).toBeVisible();
  await setup.close();
  await page.bringToFront();
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(physical).toBeEnabled();
  await expect(name).toHaveValue('Beanie');
  await physical.check();
  await editor.getByLabel('Farbe / Grösse').fill('Grün');
  // Das Profil wurde in einem anderen Tab entfernt. Auch bei veraltetem Status ist der Entwurf gesperrt.
  await shipping(page, false);
  const draft = editor.getByRole('button', { name: 'Als Entwurf speichern' });
  const setupLink = editor.getByRole('link', { name: 'Versand einrichten' });
  // Auf langsamen Geräten kann der erste Frame der Serverantwort noch das alte Formular zeigen.
  const cpu = isMobile && browserName === 'chromium' ? await page.context().newCDPSession(page) : null;
  try {
    await cpu?.send('Emulation.setCPUThrottlingRate', { rate: 10 });
    await draft.click();
    await expect(setupLink).toBeFocused();
    await expect(editor.getByText(/Speichere zuerst ein Versandprofil/)).toBeVisible();
    await expect(setupLink).toBeFocused();
  } finally {
    await cpu?.detach();
  }
  await expect(physical).toBeDisabled();
  // Beim erneuten Versuch ist derselbe Fehler bereits im Formular.
  await draft.click();
  await expect(setupLink).toBeFocused();
  await shipping(page);
  await editor.getByRole('button', { name: 'Erneut prüfen' }).click();
  await expect(physical).toBeEnabled();
  await expect(editor.getByLabel('Farbe / Grösse')).toHaveValue('Grün');
  await draft.click();
  await expect(editor).toBeHidden();
});
