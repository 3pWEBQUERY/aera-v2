import {
  expect,
  expectAccessible,
  expectCreatorLayout,
  expectFullScreen,
  mailsTo,
  newEmail,
  openCheckout,
  send,
  shot,
  test,
} from './helpers';
import { openShop, visitor } from './shop';

test('kündigt ein Angebot mit Countdown und Warteliste an', async ({ page }) => {
  test.setTimeout(120_000);
  const shop = await openShop(page);
  await page.goto('/studio/aktionsseiten');
  const dialog = page.getByRole('dialog');
  await expect(async () => {
    await page.getByRole('button', { name: 'Neue Aktionsseite' }).first().click({ timeout: 1000 });
    await expect(dialog).toBeVisible({ timeout: 1000 });
  }).toPass();
  await expectFullScreen(dialog);
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(dialog.getByText('Gib der Aktion einen Titel.')).toBeVisible();
  await dialog.getByLabel('Titel').fill('Neues Album zuerst hören');
  await dialog.getByLabel('Beschreibung (freiwillig)').fill('Zehn Lieder, einen Monat vor allen anderen.');
  await dialog.getByLabel('Angebot').selectOption({ label: 'Hinter den Kulissen' });
  const day = new Date(Date.now() + 3 * 24 * 3600_000).toISOString().slice(0, 10);
  await dialog.getByLabel('Start', { exact: true }).fill(day);
  await dialog.getByLabel('Ende (freiwillig)').fill('2020-01-01');
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(dialog.getByText('Das Ende muss nach dem Start liegen.')).toBeVisible();
  await dialog.getByLabel('Ende (freiwillig)').fill('');
  await expectAccessible(page);
  await shot(page, '115-aktionsseite-neu');
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(dialog).toBeHidden();
  await page.getByRole('button', { name: /^Veröffentlichen: Neues Album/ }).click();
  await expect(page.getByText('Startet bald')).toBeVisible();

  const fan = await visitor(page);
  const address = `/c/${shop.handle}/aktion/neues-album-zuerst-hoeren`;
  await fan.page.goto(address);
  await expectCreatorLayout(fan.page, '.campaign');
  await expect(fan.page.getByRole('heading', { level: 1, name: 'Neues Album zuerst hören' })).toBeVisible();
  // Was es gibt, bleibt bis zum Start verborgen.
  await expect(fan.page.getByText('Hinter den Kulissen')).toHaveCount(0);
  await expect(fan.page.locator('.link-clock b').first()).toHaveText(/^0[23]$/);
  await expectAccessible(fan.page);
  await shot(fan.page, '116-aktionsseite-countdown', true);
  const email = newEmail();
  await fan.page.getByLabel('E-Mail').fill(email);
  await fan.page.getByRole('button', { name: 'Auf die Warteliste' }).click();
  await expect(fan.page.getByRole('heading', { name: 'Schau in dein Postfach' })).toBeVisible();

  let link = '';
  await expect(async () => {
    link = (await mailsTo(email))[0]!.text.match(/http\S+\/warteliste#\S+/)![0];
  }).toPass();
  await fan.page.goto(link);
  await fan.page.getByRole('button', { name: 'Ja, eintragen' }).click();
  await expect(fan.page.getByRole('heading', { name: 'Du stehst auf der Warteliste' })).toBeFocused();
  await shot(fan.page, '117-warteliste');

  await page.reload();
  await expect(page.getByText('Eine Person wartet')).toBeVisible();
  await expectAccessible(page);
  await shot(page, '118-aktionsseiten-studio', true);
  const { items } = await page.evaluate(async () => (await fetch('/v1/campaigns')).json());
  await send(page, 'PATCH', `/campaigns/${items[0].id}`, {
    starts_at: new Date(Date.now() - 60_000).toISOString(),
    ends_at: new Date(Date.now() + 24 * 3600_000).toISOString(),
  });
  await fan.page.goto(address);
  await expect(fan.page.getByRole('heading', { name: 'Hinter den Kulissen' })).toBeVisible();
  await expect(fan.page.getByText('Endet in')).toBeVisible();
  await expectAccessible(fan.page);
  await shot(fan.page, '119-aktionsseite-laeuft', true);
  const buy = await openCheckout(fan.page, 'Freischalten');
  await expect(buy.getByText('CHF 4.50')).toBeVisible();
});
