import {
  expect,
  expectAccessible,
  newEmail,
  openCheckout,
  openFan,
  shot,
  signIn,
  test,
  withStripe,
} from './helpers';
import { openShop } from './shop';

test('gibt neuen Mitgliedern eine Probezeit', async ({ page, browser }) => {
  test.setTimeout(120_000);
  const shop = await openShop(page);
  await page.goto('/studio/angebote');
  const editor = page.getByRole('dialog');
  await expect(async () => {
    await page
      .getByRole('main')
      .getByRole('button', { name: 'Backstage: Stufe bearbeiten', exact: true })
      .click({ timeout: 1000 });
    await expect(editor).toBeVisible({ timeout: 1000 });
  }).toPass();
  await editor.getByLabel('Probezeit').selectOption('7');
  await expectAccessible(page);
  await editor.getByRole('button', { name: 'Speichern' }).click();
  await expect(editor).toBeHidden();

  const fan = await openFan(browser, page, '10.77.4.1');
  await withStripe(fan.context());
  await signIn(fan, newEmail());
  await expect(fan).toHaveURL('/uebersicht');
  await fan.goto(`/c/${shop.handle}`);
  await expect(fan.getByText('Neu hier? 7 Tage kostenlos')).toBeVisible();
  const join = await openCheckout(fan, /^Mitglied werden/);
  await expect(join.getByText(/^Kostenlos bis .*, danach CHF.8 im Monat/)).toBeVisible();
  await join.getByLabel(/Ich möchte sofort Zugang/).check();
  await expectAccessible(fan);
  await shot(fan, '103-kasse-probezeit');
  await join.getByRole('button', { name: 'Weiter zur Zahlung' }).click();
  await join.getByRole('button', { name: 'Kostenlos starten' }).click();
  await expect(join.getByRole('heading', { name: 'Willkommen!' })).toBeVisible({ timeout: 5000 });

  await fan.goto('/mitgliedschaften');
  await expect(fan.getByText(/^Kostenlos bis .*, dann folgt die erste Abbuchung$/)).toBeVisible();
  await expectAccessible(fan);
});
