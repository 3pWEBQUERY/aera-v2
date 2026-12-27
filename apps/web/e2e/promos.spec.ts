import {
  clickUntil,
  openFan,
  signIn,
  expect,
  expectAccessible,
  expectFullScreen,
  newEmail,
  openCheckout,
  send,
  shot,
  test,
} from './helpers';
import { openShop, visitor } from './shop';

test('legt einen Rabattcode an, und ein Fan kauft damit günstiger', async ({ page }) => {
  test.setTimeout(120_000);
  const shop = await openShop(page);
  await page.goto('/studio/rabatte');
  const editor = page.getByRole('dialog');
  await expect(async () => {
    await page.getByRole('button', { name: 'Rabattcode anlegen' }).click({ timeout: 1000 });
    await expect(editor).toBeVisible({ timeout: 1000 });
  }).toPass();
  await expectFullScreen(editor);
  await editor.getByRole('button', { name: 'Anlegen und Link kopieren' }).click();
  await expect(editor.getByText('Der Code braucht 3 bis 30 Zeichen')).toBeVisible();
  const code = editor.getByLabel('Code', { exact: true });
  await editor.getByRole('button', { name: 'Code erzeugen' }).click();
  await expect(code).toHaveValue(/^[A-Z2-9]{8}$/);
  await expect(editor.getByText('Der Code braucht 3 bis 30 Zeichen')).toBeHidden();
  const first = await code.inputValue();
  await editor.getByRole('button', { name: 'Code erzeugen' }).click();
  await expect(code).not.toHaveValue(first);
  await expectAccessible(page);
  await shot(page, '100-rabattcode-erzeugt', true);
  // Ein erzeugter Code geht nicht ohne Rückfrage verloren.
  await editor.getByRole('button', { name: 'Schliessen' }).click();
  await page.getByRole('button', { name: 'Weiter bearbeiten' }).click();
  await code.fill('sommer');
  await editor.getByLabel('Rabatt in Prozent').fill('20');
  await editor.getByLabel('Höchstzahl Einlösungen').fill('1');
  await expectAccessible(page);
  await shot(page, '100-rabattcode-neu', true);
  await editor.getByRole('button', { name: 'Anlegen und Link kopieren' }).click();
  await expect(editor).toBeHidden();
  await expect(page.getByText('0 von 1 eingelöst')).toBeVisible();

  const fan = await visitor(page);
  await fan.page.goto(`${shop.home}/beitrag/${shop.slug}`);
  const dialog = await openCheckout(fan.page, 'Freischalten');
  await expect(dialog.getByText('CHF 4.50')).toBeVisible();
  await dialog.getByRole('button', { name: 'Rabattcode eingeben' }).click();
  await dialog.getByLabel('Rabattcode').fill('winter');
  await dialog.getByRole('button', { name: 'Einlösen' }).click();
  await expect(dialog.getByText('Diesen Code gibt es nicht.')).toBeVisible();
  await expectAccessible(fan.page);
  await dialog.getByLabel('Rabattcode').fill('sommer');
  await dialog.getByRole('button', { name: 'Einlösen' }).click();
  await expect(dialog.getByText('SOMMER: CHF 0.90 günstiger')).toBeVisible();
  await dialog.getByRole('button', { name: 'SOMMER entfernen' }).click();
  await expect(dialog.getByText('CHF 4.50')).toBeVisible();
  // Der Link des Creators bringt den Code gleich mit.
  await fan.page.goto(`${shop.home}/beitrag/${shop.slug}?rabatt=Sommer`);
  await openCheckout(fan.page, 'Freischalten');
  await expect(dialog.getByText('SOMMER: CHF 0.90 günstiger')).toBeVisible();
  await dialog.getByLabel('E-Mail').fill(newEmail());
  await dialog.getByLabel('Ich bin mindestens 16 Jahre alt.').check();
  await dialog.getByLabel(/Ich möchte sofort Zugang/).check();
  await expectAccessible(fan.page);
  await shot(fan.page, '101-kasse-rabattcode');
  await dialog.getByRole('button', { name: 'Weiter zur Zahlung' }).click();
  await dialog.getByRole('button', { name: 'CHF 3.60 bezahlen' }).click();
  await expect(dialog.getByRole('heading', { name: 'Freigeschaltet' })).toBeVisible({ timeout: 5000 });

  await page.reload();
  await expect(page.getByText('1 von 1 eingelöst')).toBeVisible();
  await expect(page.getByText('CHF 3.60')).toBeVisible();
  await expect(page.getByText('Aufgebraucht')).toBeVisible();
  await expectAccessible(page);
  await shot(page, '102-rabatte', true);
  await page.getByRole('button', { name: 'SOMMER ändern' }).click();
  await editor.getByLabel('Höchstzahl Einlösungen').fill('');
  await editor.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByText('1 Einlösung', { exact: true })).toBeVisible();
  await expect(page.getByText('Aufgebraucht')).toBeHidden();
  await page.getByRole('button', { name: 'SOMMER beenden' }).click();
  await page.getByRole('button', { name: 'Beenden', exact: true }).click();
  await expect(page.getByText('Mit einem Rabattcode gibst du')).toBeVisible();
});

test('gibt einem Mitglied die ersten Monate günstiger', async ({ page }) => {
  const shop = await openShop(page);
  await send(page, 'POST', '/promo-codes', { code: 'START', percent: 50, months: 3, applies_to: 'tier' });
  const fan = await visitor(page);
  await fan.page.goto(`${shop.home}/?rabatt=START`);
  const dialog = await openCheckout(fan.page, /^Mitglied werden/);
  await expect(dialog.getByText('START: CHF 4 günstiger im Monat, 3 Monate lang')).toBeVisible();
  await expect(dialog.getByText('Danach CHF 8 im Monat.')).toBeVisible();
});

test('startet eine Aktion, und die Seite zeigt den Preis daneben', async ({ page }) => {
  const shop = await openShop(page);
  await page.goto('/studio/rabatte');
  const editor = page.getByRole('dialog');
  await expect(async () => {
    await page.getByRole('button', { name: 'Aktion anlegen' }).click({ timeout: 1000 });
    await expect(editor).toBeVisible({ timeout: 1000 });
  }).toPass();
  await expectFullScreen(editor);
  await editor.getByLabel('Name der Aktion').fill('Winteraktion');
  await editor.getByLabel('Rabatt in Prozent').fill('20');
  await editor.getByRole('button', { name: 'Aktion starten' }).click();
  await expect(editor.getByText('Wähle einen letzten Tag')).toBeVisible();
  const last = new Date(Date.now() + 5 * 24 * 3600_000).toISOString().slice(0, 10);
  await editor.getByLabel('Letzter Tag').fill(last);
  await expectAccessible(page);
  await shot(page, '103-aktion-neu', true);
  await editor.getByRole('button', { name: 'Aktion starten' }).click();
  await expect(editor).toBeHidden();
  await expect(page.getByText('Winteraktion').first()).toBeVisible();
  await expectAccessible(page);
  await shot(page, '104-aktionen', true);

  const fan = await visitor(page);
  await fan.page.goto(shop.home);
  await expect(fan.page.getByText('Winteraktion, bis').first()).toBeVisible();
  await expectAccessible(fan.page);
  await shot(fan.page, '105-aktion-seite', true);
  await fan.page.goto(`${shop.home}/beitrag/${shop.slug}`);
  await expect(fan.page.getByText(/^CHF\s3\.60 einmalig, statt CHF\s4\.50$/)).toBeVisible();
  const dialog = await openCheckout(fan.page, 'Freischalten');
  await expect(dialog.getByText('Winteraktion: CHF 0.90 günstiger')).toBeVisible();
  await expect(dialog.getByText('CHF 3.60')).toBeVisible();
  await expectAccessible(fan.page);
});

test('verschenkt einen Beitrag per Code und schaltet ihn ohne Zahlung frei', async ({ page, browser }) => {
  test.setTimeout(150_000);
  const shop = await openShop(page);
  await page.goto('/studio/rabatte');
  const sheet = page.getByRole('dialog');
  await clickUntil(page.getByRole('button', { name: 'Geschenkcode erstellen' }), () =>
    expect(sheet).toBeVisible({ timeout: 1000 }),
  );
  await expectFullScreen(sheet);
  await expect(sheet.getByLabel('Anzahl Geschenke')).toHaveValue('1');
  await sheet.getByLabel('Code', { exact: true }).fill('FREUDE');
  await sheet.getByLabel('Gilt für').selectOption({ label: 'Hinter den Kulissen' });
  await expectAccessible(page);
  await shot(page, 'geschenkcode', true);
  await sheet.getByRole('button', { name: 'Anlegen und Link kopieren' }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByRole('button', { name: 'Code kopieren FREUDE' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Teilen FREUDE' })).toBeVisible();
  await expectAccessible(page);
  const fan = await openFan(browser, page, '10.74.1.1');
  await signIn(fan, newEmail());
  await expect(fan).toHaveURL('/uebersicht');
  await fan.goto('/c/' + shop.handle + '/beitrag/' + shop.slug + '?rabatt=FREUDE');
  const dialog = await openCheckout(fan, 'Freischalten');
  const age = dialog.getByLabel('Ich bin mindestens 16 Jahre alt.');
  if (await age.isVisible()) await age.check();
  await dialog.getByLabel(/Ich möchte sofort Zugang/).check();
  await expectAccessible(fan);
  await dialog.getByRole('button', { name: 'Geschenk einlösen' }).click();
  await expect(dialog.getByRole('heading', { name: 'Freigeschaltet' })).toBeVisible();
  await page.reload();
  await expect(page.getByText('1 von 1 eingelöst')).toBeVisible();
  await fan.context().close();
});
