import type { Page } from '@playwright/test';
import {
  expect,
  expectAccessible,
  expectCreatorLayout,
  newEmail,
  openCheckout,
  openFan,
  send,
  shot,
  test,
} from './helpers';
import { openShop, visitor } from './shop';

/** Produkt für CHF 10 mit einem Schlüssel, denn dafür braucht es keine Datei. */
async function product(page: Page, name: string, key: string) {
  const { id } = await send(page, 'POST', '/products', {
    kind: 'license_key',
    name,
    prices: [{ currency: 'CHF', model: 'fixed', amount_minor: 1000, billing_interval: 'once' }],
  });
  await send(page, 'POST', `/products/${id}/license-keys`, { keys: [key] });
  await send(page, 'PATCH', `/products/${id}`, { status: 'published' });
}

test('bietet einen Zeitpass an, und ein Fan liest damit alles', async ({ page }) => {
  test.setTimeout(120_000);
  const shop = await openShop(page);
  await page.goto('/studio/angebote');
  const panel = page.getByRole('region', { name: 'Zeitpass' });
  await panel.getByLabel('Für 24 Stunden anbieten').check();
  await panel.getByRole('button', { name: 'Speichern' }).click();
  await expect(panel.getByLabel('Preis für 24 Stunden')).toBeFocused();
  await expect(panel.getByText('Gib einen Betrag zwischen 1 und 1000 ein.')).toBeVisible();
  await panel.getByLabel('Preis für 24 Stunden').fill('3');
  await expectAccessible(page);
  await panel.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.locator('.toast')).toContainText('Zeitpass gespeichert.');
  await page.reload();
  await expect(panel.getByLabel('Preis für 24 Stunden')).toHaveValue('3');
  await shot(page, '120-zeitpass-studio', true);

  // Im Editor lässt sich ein Beitrag ausnehmen.
  await page.goto('/studio/beitraege');
  await page.getByRole('button', { name: /^Hinter den Kulissen/ }).click();
  await page.getByRole('dialog').getByText('Weitere Regeln').click();
  await expect(page.getByRole('dialog').getByLabel('Im Zeitpass enthalten')).toBeChecked();

  const fan = await visitor(page);
  await fan.page.goto(shop.home);
  await expect(fan.page.getByRole('heading', { name: 'Alles lesen für 24 Stunden' })).toBeVisible();
  await expectAccessible(fan.page);
  await fan.page.goto(`${shop.home}/beitrag/${shop.slug}`);
  await expectAccessible(fan.page);
  await shot(fan.page, '121-beitrag-zeitpass', true);
  const dialog = await openCheckout(fan.page, 'Oder alles lesen für 24 Stunden: CHF 3');
  await expect(dialog.getByText(/Zugang für 24 Stunden ab der Zahlung/)).toBeVisible();
  await dialog.getByLabel('E-Mail').fill(newEmail());
  await dialog.getByLabel('Ich bin mindestens 16 Jahre alt.').check();
  await dialog.getByLabel(/Ich möchte sofort Zugang/).check();
  await dialog.getByRole('button', { name: 'Weiter zur Zahlung' }).click();
  await dialog.getByRole('button', { name: 'CHF 3 bezahlen' }).click();
  await expect(dialog.getByRole('heading', { name: 'Dein Zeitpass läuft' })).toBeVisible({ timeout: 5000 });
  await dialog.getByRole('button', { name: 'Schliessen' }).click();
  await expect(fan.page.getByText('So ist das Lied entstanden.')).toBeVisible();
  await fan.page.goto(shop.home);
  await expect(fan.page.getByText(/^Dein Zeitpass gilt bis/)).toBeVisible();
  await expect(fan.page.getByRole('button', { name: 'Zeitpass verlängern' })).toBeVisible();
  await expectAccessible(fan.page);
  await shot(fan.page, '122-zeitpass-seite', true);
});

test('verkauft zwei Produkte als Bundle', async ({ page }) => {
  test.setTimeout(120_000);
  const shop = await openShop(page);
  await product(page, 'Pinsel', 'PINSEL-1');
  await product(page, 'Farben', 'FARBEN-1');
  await page.goto('/studio/angebote');
  const dialog = page.getByRole('dialog');
  await page.getByRole('button', { name: 'Bundle anlegen' }).click();
  await dialog.getByLabel('Name des Bundles').fill('Malset');
  await dialog.getByLabel('Pinsel').check();
  await dialog.getByRole('button', { name: 'Veröffentlichen' }).click();
  await expect(dialog.getByText('Wähle mindestens zwei veröffentlichte Produkte oder Kurse.')).toBeVisible();
  await dialog.getByLabel('Farben').check();
  await expect(dialog.getByText('Einzeln zusammen CHF 20')).toBeVisible();
  await dialog.getByLabel('Betrag').fill('15');
  await expectAccessible(page);
  await shot(page, '123-bundle', true);
  await dialog.getByRole('button', { name: 'Veröffentlichen' }).click();
  await expect(page.locator('.toast')).toContainText('Dein Bundle steht im Shop.');
  await expect(page.locator('.offer-row').filter({ hasText: 'Malset' })).toContainText('2 Produkte');
  await expectAccessible(page);

  const fan = await visitor(page);
  await fan.page.goto(shop.home);
  await expectAccessible(fan.page);
  await fan.page.getByRole('link', { name: /Malset/ }).click();
  await expect(fan.page).toHaveURL(`${shop.home}/bundle/malset`);
  await expect(fan.page.getByText('Einzeln zusammen CHF 20')).toBeVisible();
  await expectCreatorLayout(fan.page, '.article.product');
  await expectAccessible(fan.page);
  await shot(fan.page, '124-bundle-seite', true);
  await openCheckout(fan.page, 'Kaufen');
  const checkout = fan.page.getByRole('dialog');
  await checkout.getByLabel('E-Mail').fill(newEmail());
  await checkout.getByLabel('Ich bin mindestens 16 Jahre alt.').check();
  await checkout.getByLabel(/Ich möchte sofort Zugang/).check();
  await checkout.getByRole('button', { name: 'Weiter zur Zahlung' }).click();
  await checkout.getByRole('button', { name: 'CHF 15 bezahlen' }).click();
  await expect(checkout.getByRole('heading', { name: 'Gekauft' })).toBeVisible({ timeout: 5000 });
  await checkout.getByRole('button', { name: 'Schliessen' }).click();
  await expect(fan.page.getByText('Gehört dir')).toBeVisible();
  await expectAccessible(fan.page);
  // Unter localhost gilt die Anmeldung nicht für die Hauptdomain; was dort liegt, prüft die API.
  await expect(fan.page.getByRole('link', { name: /: Farben$/ })).toHaveAttribute(
    'href',
    /\/bibliothek\/produkt\/[\da-f-]{36}$/,
  );
});

test('verkauft ein Bundle gemeinsam mit einem anderen Creator', async ({ page, browser }) => {
  test.setTimeout(150_000);
  const mira = await openShop(page);
  const other = await openFan(browser, page, '10.9.0.8');
  const jon = await openShop(other);
  await product(page, 'Pinsel', 'PINSEL-2');
  await product(other, 'Farben', 'FARBEN-2');

  await page.goto('/studio/angebote');
  const dialog = page.getByRole('dialog');
  await page.getByRole('button', { name: 'Bundle anlegen' }).click();
  await dialog.getByLabel('Name des Bundles').fill('Malset');
  await dialog.getByLabel('Pinsel').check();
  await dialog.getByLabel('Betrag').fill('15');
  await dialog.getByLabel('Adresse der Seite').fill('gibt-es-nicht');
  await dialog.getByRole('button', { name: 'Hinzufügen' }).click();
  await expect(dialog.getByText('Gib eine Zahl von 1 bis 90 ein.')).toBeVisible();
  await dialog.getByLabel('Anteil in Prozent').fill('40');
  await dialog.getByRole('button', { name: 'Hinzufügen' }).click();
  await expect(dialog.getByText('40 % · wird beim Speichern eingeladen')).toBeVisible();
  await expectAccessible(page);
  await dialog.getByRole('button', { name: 'Veröffentlichen' }).click();
  await expect(dialog.getByText(/^gibt-es-nicht: Diese Seite gibt es nicht/)).toBeVisible();
  await dialog.getByRole('button', { name: 'Entfernen: gibt-es-nicht' }).click();
  await dialog.getByLabel('Adresse der Seite').fill(jon.handle);
  await dialog.getByLabel('Anteil in Prozent').fill('40');
  await shot(page, '190-bundle-gemeinsam', true);
  await dialog.getByRole('button', { name: 'Veröffentlichen' }).click();
  await expect(page.locator('.toast')).toContainText('sobald alle zugesagt haben');
  const offer = page.locator('.offer-row').filter({ hasText: 'Malset' });
  await expect(offer).toHaveCount(1);
  await expect(offer).toContainText('Ruht, bis alle zugesagt haben.');

  await other.goto('/studio/kooperationen');
  const join = other.getByRole('dialog');
  await expect(async () => {
    await other.getByRole('button', { name: 'Ansehen: Malset' }).click({ timeout: 1000 });
    await expect(join).toBeVisible({ timeout: 1000 });
  }).toPass();
  await expect(join.getByText('Du bekommst 40 % von jedem Verkauf')).toBeVisible();
  await join.getByRole('button', { name: 'Mitmachen' }).click();
  await expect(join.getByText('Wähle mindestens eines deiner Produkte.')).toBeVisible();
  await join.getByLabel('Farben').check();
  await expectAccessible(other);
  await shot(other, '191-bundle-angebot', true);
  await join.getByRole('button', { name: 'Mitmachen' }).click();
  await expect(other.locator('.toast')).toContainText('Du bist dabei.');
  await expect(other.getByRole('region', { name: 'Gemeinsame Bundles' })).toContainText('Im Shop');
  await expectAccessible(other);
  await shot(other, '192-gemeinsame-bundles', true);

  // Auf Jons Seite führt das Bundle zu Mira, die es verkauft.
  const fan = await visitor(page);
  await fan.page.goto(jon.home);
  await fan.page.getByRole('link', { name: /Malset/ }).click();
  await expect(fan.page).toHaveURL(`${mira.home}/bundle/malset`);
  await expect(fan.page.getByRole('link', { name: 'Farben' })).toHaveAttribute(
    'href',
    new RegExp(`${jon.handle}\\..*/produkt/farben$`),
  );
  await expectAccessible(fan.page);
  await shot(fan.page, '193-bundle-seite-gemeinsam', true);
  const checkout = await openCheckout(fan.page, 'Kaufen');
  await checkout.getByLabel('E-Mail').fill(newEmail());
  await checkout.getByLabel('Ich bin mindestens 16 Jahre alt.').check();
  await checkout.getByLabel(/Ich möchte sofort Zugang/).check();
  await checkout.getByRole('button', { name: 'Weiter zur Zahlung' }).click();
  await checkout.getByRole('button', { name: 'CHF 15 bezahlen' }).click();
  await expect(checkout.getByRole('heading', { name: 'Gekauft' })).toBeVisible();
  await expect(async () => {
    await other.reload();
    await expect(other.getByRole('region', { name: 'Erhaltene Anteile' })).toContainText('Malset', {
      timeout: 1000,
    });
  }).toPass();

  await page.reload();
  await page.getByRole('button', { name: 'Malset: Bundle bearbeiten' }).click();
  await expect(dialog.getByText('40 % · Farben')).toBeVisible();
  await expect(dialog.getByText('Davon gehen noch 40 % an deine Partner.')).toBeVisible();
  await expect(dialog.getByText(/^Änderst du den Preis/)).toBeVisible();
  await dialog.getByLabel('Betrag').fill('12');
  await dialog.getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(offer).toContainText('Ruht, bis alle zugesagt haben.');
  await other.reload();
  await expect(other.getByText('Neuer Preis, wartet auf deine Zusage')).toBeVisible();
  await expect(async () => {
    await other.getByRole('button', { name: 'Aussteigen: Malset' }).click({ timeout: 1000 });
    await expect(join).toBeVisible({ timeout: 1000 });
  }).toPass();
  await join.getByRole('button', { name: 'Aussteigen' }).click();
  await expect(other.locator('.toast')).toContainText('Du bist ausgestiegen.');
});
