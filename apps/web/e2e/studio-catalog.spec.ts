import { fillCatalog } from './studio-fixture';
import { expect, openDialog, send, test } from './helpers';
import { openShop } from './shop';

test('erreicht ältere Angebote und Beiträge per Cursor und Suche und behält die Auswahl', async ({
  page,
}) => {
  test.setTimeout(180_000);
  const { handle, slug } = await openShop(page);
  const product = await send(page, 'POST', '/products', {
    name: 'Stiftset',
    kind: 'license_key',
    prices: [{ currency: 'CHF', model: 'fixed', amount_minor: 1000, billing_interval: 'once' }],
  });
  await send(page, 'POST', `/products/${product.id}/license-keys`, { keys: ['STIFTE'] });
  await send(page, 'PATCH', `/products/${product.id}`, { status: 'published' });
  await fillCatalog(handle);

  const editor = page.getByRole('dialog');
  // Diese Ansicht hat selbst keine Produkte geladen. Die Suche muss das richtige Produkt mitbringen.
  await page.goto('/studio/auswertungen');
  await expect(async () => {
    await page.keyboard.press('Control+k');
    await expect(editor.getByRole('combobox')).toBeVisible({ timeout: 1000 });
  }).toPass();
  await editor.getByRole('combobox').fill('Stiftset');
  await editor.getByRole('option', { name: /^Stiftset/ }).click();
  await expect(editor.getByLabel('Name des Produkts')).toHaveValue('Stiftset');
  await editor.getByRole('button', { name: 'Schliessen' }).click();
  await page.goto('/studio/angebote');
  const products = page.getByRole('region', { name: 'Produkte' });
  const old = products.getByRole('button', { name: /Stiftset/ });
  await expect(old).toHaveCount(0);
  await page.route('**/v1/products?*cursor=*', (route) => route.abort(), { times: 1 });
  await products.getByRole('button', { name: 'Weitere laden' }).click();
  await expect(products.getByRole('alert')).toBeVisible();
  await expect(products.getByRole('heading', { name: /^Datei / })).toHaveCount(100);
  await products.getByRole('button', { name: 'Nochmals versuchen' }).click();
  await expect(old).toBeVisible();
  await old.click();
  await expect(editor.getByLabel('Name des Produkts')).toHaveValue('Stiftset');
  await editor.getByRole('button', { name: 'Schliessen' }).click();
  await products.getByRole('searchbox').fill('stiFTset');
  await expect(products.getByRole('heading', { name: /^Datei / })).toHaveCount(0);
  await expect(old).toBeVisible();

  await openDialog(page, 'Bundle anlegen');
  await editor.getByRole('searchbox').fill('Stiftset');
  await editor.getByLabel('Stiftset', { exact: true }).check();
  await editor.getByRole('searchbox').fill('Datei 100');
  await editor.getByLabel('Datei 100', { exact: true }).check();
  await expect(editor.getByLabel('Stiftset', { exact: true })).toBeChecked();
  await editor.getByLabel('Name des Bundles').fill('Werkzeug');
  await editor.getByRole('button', { name: 'Als Entwurf speichern' }).click();
  await expect(editor).toBeHidden();
  await openDialog(page, /Werkzeug.*Bundle bearbeiten/);
  await expect(editor.getByLabel('Stiftset', { exact: true })).toBeChecked();
  await editor.getByRole('button', { name: 'Schliessen' }).click();

  await page.goto('/studio/automationen');
  await openDialog(page, 'Neue Automation');
  await editor.getByLabel('Anlass', { exact: true }).selectOption('purchased');
  await editor.getByRole('searchbox', { name: /Was gekauft wird/ }).fill('Stiftset');
  await editor.getByLabel('Was gekauft wird', { exact: true }).selectOption(product.id);
  await editor.getByLabel('1. Schritt', { exact: true }).selectOption('access');
  const access = editor.getByLabel('Zugang im 1. Schritt', { exact: true });
  await editor.getByRole('searchbox', { name: /Zugang im 1. Schritt/ }).fill('Kulissen');
  await access.selectOption({ label: 'Hinter den Kulissen' });
  await editor.getByRole('searchbox', { name: /Zugang im 1. Schritt/ }).fill('Artikel 100');
  await expect(access.locator('option:checked')).toHaveText('Hinter den Kulissen');
  await editor.getByRole('button', { name: 'Speichern' }).click();
  await expect(
    page.getByText(/Jemand kauft etwas \(Stiftset\).*Zugang zu «Hinter den Kulissen»/),
  ).toBeVisible();
  await page.reload();
  await openDialog(page, 'Kauf ändern');
  await expect(access.locator('option:checked')).toHaveText('Hinter den Kulissen');
  await editor.getByRole('button', { name: 'Schliessen' }).click();

  await page.goto('/studio/kurzlinks');
  await openDialog(page, 'Kurzlink anlegen');
  await editor.getByLabel('Name', { exact: true }).fill('Klang');
  const select = editor.getByLabel('Führt zu', { exact: true });
  for (let i = 0; i < 4; i++) {
    await editor.getByRole('button', { name: 'Weitere laden' }).click();
    await expect(select.locator('optgroup option').nth(25 * (i + 1))).toHaveCount(1);
  }
  await select.selectOption({ label: 'Hinter den Kulissen' });
  await editor.getByRole('searchbox').fill('nichtvorhanden');
  await expect(editor.getByText(/Nichts gefunden/)).toBeVisible();
  await expect(select).toHaveValue(`/beitrag/${slug}`);
  await editor.getByRole('button', { name: 'Anlegen und kopieren' }).click();
  await expect(page.getByText(/führt zu «Hinter den Kulissen»/)).toBeVisible();
  await page.reload();
  await expect(page.getByText(/führt zu «Hinter den Kulissen»/)).toBeVisible();
});
