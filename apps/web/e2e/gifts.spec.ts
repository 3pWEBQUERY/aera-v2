import { expect, expectAccessible, newEmail, openCheckout, openFan, shot, signIn, test } from './helpers';
import { openShop, visitor } from './shop';

test('verschenkt eine Mitgliedschaft, und jemand anderes löst sie ein', async ({ page, browser }) => {
  test.setTimeout(120_000);
  const shop = await openShop(page);
  const giver = await visitor(page);
  await giver.page.goto(shop.home);
  await expectAccessible(giver.page);
  // Das Symbol zum Verschenken steht vor «Mitglied werden», in derselben Reihe.
  const [gift, join] = await Promise.all(
    [/verschenken$/, /^Mitglied werden/].map((name) =>
      giver.page.locator('.offer-acts').getByRole('button', { name }).boundingBox(),
    ),
  );
  expect(gift!.x + gift!.width).toBeLessThan(join!.x);
  expect(gift!.y).toBe(join!.y);
  // Weil der Text fehlt, nennt ein Tooltip den Zweck: mit der Maus und mit der Tastatur, Escape schliesst ihn.
  const button = giver.page.getByRole('button', { name: /verschenken$/ });
  const tooltip = giver.page.locator('.tooltip');
  await expect(async () => {
    await giver.page.mouse.move(0, 0);
    await button.hover();
    await expect(tooltip).toHaveText('Backstage verschenken', { timeout: 500 });
  }).toPass();
  await expectAccessible(giver.page);
  await shot(giver.page, '105-geschenk-tooltip');
  await giver.page.mouse.move(0, 0);
  await expect(tooltip).toHaveCount(0);
  await button.focus();
  await expect(tooltip).toBeVisible();
  await giver.page.keyboard.press('Escape');
  await expect(tooltip).toHaveCount(0);
  const dialog = await openCheckout(giver.page, /verschenken$/);
  await expect(dialog.getByText('CHF 24', { exact: true })).toBeVisible();
  await dialog.getByLabel('Dauer').selectOption('1');
  await expect(dialog.getByText('CHF 8', { exact: true })).toBeVisible();
  await dialog.getByLabel('Von (freiwillig)').fill('Lea');
  await dialog.getByLabel('Nachricht (freiwillig)').fill('Alles Gute zum Geburtstag!');
  await dialog.getByLabel('Deine E-Mail').fill(newEmail());
  await dialog.getByLabel('Ich bin mindestens 16 Jahre alt.').check();
  await expectAccessible(giver.page);
  await shot(giver.page, '106-geschenk-kasse');
  await dialog.getByRole('button', { name: 'Weiter zur Zahlung' }).click();
  await dialog.getByRole('button', { name: 'CHF 8 bezahlen' }).click();
  await expect(dialog.getByRole('heading', { name: 'Dein Geschenk ist bereit' })).toBeVisible({
    timeout: 5000,
  });
  const link = await dialog.getByLabel('Link zum Geschenk').inputValue();
  await expectAccessible(giver.page);
  await shot(giver.page, '107-geschenk-bereit');

  const { pathname } = new URL(link);
  const tom = await openFan(browser, page, '10.77.5.1');
  await tom.goto(pathname);
  await expect(tom.getByRole('heading', { name: '1 Monat bei Mira Vale geschenkt' })).toBeVisible();
  await expect(tom.getByText('Alles Gute zum Geburtstag!')).toBeVisible();
  await expect(tom.getByRole('link', { name: 'Anmelden und einlösen' })).toBeVisible();
  await expectAccessible(tom);
  await signIn(tom, newEmail());
  await expect(tom).toHaveURL('/uebersicht');
  await tom.goto(pathname);
  await shot(tom, '108-geschenk');
  await expect(async () => {
    await tom.getByRole('button', { name: 'Geschenk einlösen' }).click({ timeout: 1000 });
    await expect(tom.getByRole('heading', { name: 'Eingelöst!' })).toBeVisible({ timeout: 1000 });
  }).toPass();
  await expect(tom.getByText(/^Dein Zugang läuft bis am/)).toBeVisible();
  await expectAccessible(tom);
  await shot(tom, '109-geschenk-eingeloest');

  await giver.page.goto(pathname);
  await expect(giver.page.getByText('Dieses Geschenk ist schon eingelöst')).toBeVisible();
});
