import { expect, expectAccessible, newEmail, openCheckout, send, shot, test } from './helpers';
import { openShop, visitor } from './shop';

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
  for (const [name, key] of [
    ['Pinsel', 'PINSEL-1'],
    ['Farben', 'FARBEN-1'],
  ]) {
    const { id } = await send(page, 'POST', '/products', {
      kind: 'license_key',
      name,
      prices: [{ currency: 'CHF', model: 'fixed', amount_minor: 1000, billing_interval: 'once' }],
    });
    await send(page, 'POST', `/products/${id}/license-keys`, { keys: [key] });
    await send(page, 'PATCH', `/products/${id}`, { status: 'published' });
  }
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
