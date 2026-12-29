import {
  test,
  expect,
  mailsTo,
  newEmail,
  send,
  shot,
  expectAccessible,
  expectCreatorLayout,
} from './helpers';
import { openShop, visitor } from './shop';

// Die Versandbestätigung verlinkt direkt auf die Bestellung. Nur der Beleg meldet Gäste an.
function receiptLink(mails: { text: string }[], orderId: string) {
  for (const mail of mails) {
    for (const line of mail.text.split('\n')) {
      const url = URL.parse(line);
      if (
        url?.pathname === '/anmelden/link' &&
        url.searchParams.get('weiter') === '/bestellungen#' + orderId &&
        url.hash.length > 1
      )
        return url.href;
    }
  }
}

test('findet den Gastlink der richtigen Bestellung unabhängig von der Reihenfolge der E-Mails', () => {
  const receipt = { text: 'Beleg\nhttp://localhost:3100/anmelden/link?weiter=%2Fbestellungen%23abc#gast' };
  const shipping = { text: 'Versendet\nhttp://localhost:3100/bestellungen#abc' };
  const other = { text: 'http://localhost:3100/anmelden/link?weiter=%2Fbestellungen%23xyz#gast' };
  expect(receiptLink([shipping, other], 'abc')).toBeUndefined();
  for (const mails of [
    [receipt, shipping],
    [shipping, other, receipt],
  ]) {
    expect(receiptLink(mails, 'abc')).toBe(
      'http://localhost:3100/anmelden/link?weiter=%2Fbestellungen%23abc#gast',
    );
  }
});

test('verkauft einen bestickten Schal und bearbeitet seine Rückgabe', async ({ page }) => {
  test.setTimeout(150000);
  const shop = await openShop(page);
  await send(page, 'PATCH', '/creators/me/features/shop', { enabled: true });
  await page.goto('/studio/versand');
  await expect(page.getByRole('heading', { name: 'Verbindungen' })).toHaveCount(0);
  await expect(page.getByText('Noch nicht eingerichtet', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '+ Versandprofil' }).click();
  await page.getByLabel('Bezeichnung').fill('Paket B-Post');
  await page.getByLabel('Ländercodes').fill('ch');
  await page.getByLabel('Lieferzeit').fill('2 bis 3 Tage');
  await page.getByLabel('Grundpreis').fill('5');
  await page.getByLabel('Absender für selbst gedruckte Adressetiketten speichern').check();
  await page.getByLabel('Name', { exact: true }).fill('Mira Atelier');
  await page.getByLabel('Strasse und Hausnummer').fill('Mustergasse 7');
  await page.getByLabel('PLZ').fill('4000');
  await page.getByLabel('Ort', { exact: true }).fill('Basel');
  await page.getByRole('button', { name: 'Versand speichern' }).click();
  await expect(page.getByText('Versand gespeichert')).toBeVisible();
  await expect(page.getByText('Eingerichtet', { exact: true })).toBeVisible();
  await shot(page, 'shop-versand', true);
  await expectAccessible(page);
  await page.goto('/studio/angebote');
  const editor = page.getByRole('dialog');
  await expect(async () => {
    await page.getByRole('button', { name: 'Produkt anlegen' }).click({ timeout: 1000 });
    await expect(editor).toBeVisible({ timeout: 1000 });
  }).toPass();
  await editor.getByLabel('Name des Produkts').fill('Schal');
  await editor.getByLabel('Physisches Produkt').check();
  await editor.getByLabel('Betrag').fill('29');
  await editor.getByLabel('Angebotsart').selectOption('made');
  await editor.getByLabel('Farbe / Grösse').fill('Waldgrün');
  await editor.getByLabel('Materialien').fill('Wolle');
  await editor.getByLabel('Pflegehinweise').fill('Von Hand waschen.');
  await editor.getByText('Personalisierung', { exact: true }).click();
  await editor.getByRole('button', { name: '+ Feld' }).click();
  await editor.getByLabel('Frage', { exact: true }).fill('Stickerei');
  await editor.getByLabel('Aufpreis').fill('2');
  await editor.getByText('Unter Beiträgen und Videos zeigen').click();
  await editor.getByLabel('Hinter den Kulissen').check();
  await shot(page, 'shop-editor');
  await editor.getByRole('button', { name: 'Veröffentlichen' }).click();
  await expect(editor).toBeHidden();
  const fan = await visitor(page),
    buyer = fan.page;
  await buyer.goto(shop.home + '/beitrag/' + shop.slug);
  await buyer.locator('a[href*="/produkt/schal"]').first().click();
  const header = buyer.getByRole('banner');
  await expect(header.getByRole('link', { name: 'Mira Vale' })).toHaveAttribute('href', shop.home);
  await expect(header.getByRole('button', { name: /Sprache/ })).toBeVisible();
  await expect(header.getByRole('link', { name: 'Registrieren' })).toBeVisible();
  const bar = (await header.boundingBox())!;
  expect((await buyer.locator('.cp-hero').boundingBox())!.y).toBeGreaterThanOrEqual(bar.y + bar.height);
  await expect(buyer.getByRole('heading', { level: 1 })).toHaveText('Schal');
  await expect(header.getByRole('link', { name: 'Anmelden' })).toHaveAttribute(
    'href',
    /weiter=.*%2Fprodukt%2Fschal$/,
  );
  await expect(buyer.getByRole('link', { name: 'Shop', exact: true })).toHaveAttribute(
    'href',
    shop.home + '#abschnitt-shop',
  );
  const footer = buyer.locator('footer');
  await expectCreatorLayout(buyer, '.cp-product', '.product-footer');
  await expect(footer.getByRole('link', { name: 'Weiter einkaufen' })).toHaveAttribute(
    'href',
    shop.home + '#abschnitt-shop',
  );
  await expect(footer.getByRole('link', { name: 'Impressum' })).toBeVisible();
  await expect(footer.getByRole('link', { name: 'Melden' })).toHaveAttribute('href', /%2Fprodukt%2Fschal/);
  // Mit breitem Titelbild und angemeldetem Konto bleibt die Navigation ebenfalls eigenständig.
  await send(page, 'PATCH', '/creators/me/theme', { layout: 'banner' });
  await page.goto(`/c/${shop.handle}/produkt/schal`);
  const account = page.getByRole('banner');
  await expect(account.getByRole('link', { name: 'Dein Bereich' })).toHaveAttribute('href', /\/uebersicht$/);
  await expect(account.getByRole('button', { name: /Sprache/ })).toBeVisible();
  const top = (await account.boundingBox())!;
  await expectCreatorLayout(page, '.cp-hero', '.product', '.product-footer');
  expect((await page.locator('.cp-hero').boundingBox())!.y).toBeGreaterThanOrEqual(top.y + top.height);
  await shot(page, 'shop-account');
  await expect(buyer.getByText('Waldgrün', { exact: true })).toBeVisible();
  await expect(buyer.getByText('Wolle', { exact: true })).toBeVisible();
  await buyer.getByText('Pflege', { exact: true }).click();
  await expect(buyer.getByText('Von Hand waschen.')).toBeVisible();
  await buyer.getByLabel('Stickerei').fill('Anna');
  await expect(buyer.locator('.shop-price')).toHaveText('CHF 31');
  await expectAccessible(buyer);
  await shot(buyer, 'shop-product', true);
  await buyer.getByRole('button', { name: /In den Warenkorb/ }).click();
  const d = buyer.getByRole('dialog');
  await d.getByLabel('Name', { exact: true }).fill('Anna Test');
  await d.getByLabel('Strasse und Hausnummer').fill('Musterstrasse 7');
  await d.getByLabel('PLZ').fill('8000');
  await d.getByLabel('Ort', { exact: true }).fill('Zürich');
  await shot(buyer, 'shop-cart');
  await expect(d).toContainText('CHF 36');
  await d.getByRole('button', { name: 'Zur Kasse' }).click();
  const email = newEmail();
  await d.getByLabel('E-Mail').fill(email);
  await d.getByLabel('Ich bin mindestens 16 Jahre alt.').check();
  await expect(d.getByLabel(/Ich möchte sofort Zugang/)).toHaveCount(0);
  await d.getByRole('button', { name: 'Weiter zur Zahlung' }).click();
  await d.getByRole('button', { name: 'CHF 36 bezahlen' }).click();
  await expect(d.getByRole('link', { name: /Bestellungen/ })).toBeVisible({ timeout: 15000 });
  await page.goto('/studio/bestellungen');
  const order = page.locator('article.shop-box').first();
  await expect(order).toContainText('Stickerei · Anna');
  await expect(order.getByText('Mira Atelier')).toBeHidden();
  await page.emulateMedia({ media: 'print' });
  await page.evaluate(() => {
    window.print = () => {
      document.body.dataset.printed = document.body.innerText;
    };
  });
  await order.getByRole('button', { name: 'Adressetikett drucken' }).click();
  const printed = await page.locator('body').getAttribute('data-printed');
  expect(printed).toContain('Mira Atelier');
  expect(printed).toContain('Musterstrasse 7');
  expect(printed).not.toContain('Stickerei');
  await page.emulateMedia({ media: 'screen' });
  await order.getByLabel('Status').selectOption('sent');
  await order.getByLabel('Sendungsnummer').fill('CH1234');
  await order.getByRole('button', { name: 'Aktualisieren' }).click();
  await expect(order.locator('.shop-badge')).toHaveText('Versendet');
  await shot(page, 'shop-orders', true);
  const orderId = await order.evaluate((element) => element.id);
  expect(orderId).toBeTruthy();
  let link: string | undefined;
  await expect
    .poll(
      async () => {
        link = receiptLink(await mailsTo(email), orderId);
        return !!link;
      },
      { timeout: 10_000, message: 'Kaufbeleg mit Gastlink für diese Bestellung' },
    )
    .toBe(true);
  await buyer.goto(link!);
  await buyer.getByRole('button', { name: 'Jetzt anmelden' }).click();
  await expect(buyer.getByText(/CH1234/)).toBeVisible();
  await buyer.getByText('Rückgabe anfragen').click();
  await buyer.getByLabel('Rückgabegrund').fill('Falsche Farbe');
  await buyer.getByRole('button', { name: 'Anfrage senden' }).click();
  await expect(buyer.locator('.shop-badge')).toHaveText('Rückgabe angefragt');
  await fan.context.close();
});
