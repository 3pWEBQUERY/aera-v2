import {
  expect,
  expectAccessible,
  openArea,
  openFan,
  payingFan,
  publishPage,
  shot,
  signIn,
  test,
} from './helpers';

test('verbindet einen Server bei Discord und gibt Mitgliedern ihre Rolle', async ({ page, browser }) => {
  test.setTimeout(90_000);
  const handle = await openArea(page);
  await publishPage(page);

  // Abbrechen bei Discord ändert nichts.
  await page.goto('/studio/discord');
  await expectAccessible(page);
  await shot(page, 'discord-leer');
  await page.getByRole('link', { name: 'Server verbinden' }).click();
  await page.getByRole('link', { name: 'Abbrechen' }).click();
  await expect(page.getByText('Du hast das Verbinden abgebrochen.')).toBeVisible();
  await page.getByRole('link', { name: 'Server verbinden' }).click();
  // Wer wählt, bevor React gestartet ist, darf seine Wahl nicht verlieren. Darum warten die Skripte hier darauf.
  let start = () => {};
  const started = new Promise<void>((resolve) => (start = resolve));
  const isScript = /\.js(\?|$)/;
  await page.route(isScript, async (route) => {
    await started;
    await route.fallback();
  });
  await page.getByRole('link', { name: 'Autorisieren' }).click();
  await expect(page.getByText('Dein Server ist verbunden.')).toBeVisible();
  await expect(page.getByText('Miras Runde')).toBeVisible();
  const role = page.getByLabel('Backstage');
  await expect(role.getByRole('option', { name: 'Moderation (steht über unserem Bot)' })).toBeDisabled();
  await role.selectOption('Gold');
  start();
  // Das Menü geht erst auf, wenn React läuft.
  const menu = page.getByRole('button', { name: 'Optionen für Miras Runde' });
  await expect(async () => {
    await menu.click();
    await expect(page.getByRole('button', { name: 'Trennen' })).toBeVisible({ timeout: 500 });
  }).toPass();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByText('Gespeichert')).toBeVisible();
  await page.unroute(isScript);
  await expectAccessible(page);
  await shot(page, 'discord-rollen', true);

  // Das Mitglied tritt aus seinem Konto bei.
  const email = await payingFan(handle, 'Lea Brunner', { months: 1 });
  const fan = await openFan(browser, page, '10.74.0.1');
  await signIn(fan, email);
  await expect(fan).not.toHaveURL(/anmelden/);
  await fan.goto('/mitgliedschaften');
  await expectAccessible(fan);
  await fan.getByRole('link', { name: 'Miras Runde beitreten' }).click();
  await fan.getByRole('link', { name: 'Autorisieren' }).click();
  await expect(fan.getByText('Du bist auf dem Server.')).toBeVisible();
  await expect(fan.getByText('Beigetreten')).toBeVisible();
  await expect(fan.getByText('Dein Konto bei Discord: lea')).toBeVisible();
  await expectAccessible(fan);
  await shot(fan, 'discord-mitglied', true);
  await page.reload();
  await expect(page.getByText('Ein Mitglied ist beigetreten')).toBeVisible();

  await fan.getByRole('button', { name: 'Discord trennen' }).click();
  await fan.getByRole('dialog').getByRole('button', { name: 'Trennen' }).click();
  await expect(fan.getByText('Discord getrennt')).toBeVisible();
  await expect(fan.getByRole('link', { name: 'Miras Runde beitreten' })).toBeVisible();

  await page.getByRole('button', { name: 'Optionen für Miras Runde' }).click();
  await page.getByRole('button', { name: 'Trennen' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Trennen' }).click();
  await expect(page.getByRole('link', { name: 'Server verbinden' })).toBeVisible();
});
