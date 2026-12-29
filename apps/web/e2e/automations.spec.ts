import { clickUntil, expect, expectAccessible, newEmail, openFan, send, shot, signIn, test } from './helpers';
import { openShop } from './shop';

test.use({ actionTimeout: 15_000 });

test('legt Automationen an, führt sie aus und schaltet sie ab', async ({ page, browser }) => {
  test.setTimeout(240_000);
  const { handle } = await openShop(page);
  await send(page, 'PATCH', '/creators/me/features/inbox', { enabled: true });
  await page.goto('/studio/automationen');
  const editor = page.getByRole('dialog');

  // Ein Vorschlag füllt den Editor aus.
  await clickUntil(page.getByRole('button', { name: '«Für Trinkgeld danken» verwenden' }), () =>
    expect(editor.getByLabel('Name', { exact: true })).toHaveValue('Für Trinkgeld danken', { timeout: 1000 }),
  );
  await expect(editor.getByLabel('Anlass', { exact: true })).toHaveValue('tipped');
  await editor.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByText('Automation gespeichert')).toBeVisible();
  await expect(page.getByText('Jemand gibt Trinkgeld → sofort eine Nachricht')).toBeVisible();

  await page.getByRole('button', { name: 'Neue Automation' }).click();
  await editor.getByLabel('Anlass', { exact: true }).selectOption('Jemand folgt dir');
  await expect(editor.getByLabel('Name', { exact: true })).toHaveValue('Neuer Follower');
  await editor.getByRole('button', { name: 'Speichern' }).click();
  await expect(editor.getByText('Schreib noch eine Nachricht.')).toBeVisible();
  await expect(editor.getByLabel('Nachricht im 1. Schritt')).toBeFocused();
  await editor.getByLabel('Nachricht im 1. Schritt').fill('Hallo {name}, hier ist ein Geschenk für dich.');
  await editor.getByRole('button', { name: 'Weiterer Schritt' }).click();
  await editor.getByLabel('2. Schritt', { exact: true }).selectOption('Zugang schenken');
  await editor.getByLabel('Zeitpunkt des 2. Schritts').selectOption('Sofort');
  await editor.getByRole('button', { name: 'Speichern' }).click();
  await expect(editor.getByText(/Wähle, wozu die Person Zugang bekommt/)).toBeVisible();
  await editor.getByLabel('Zugang im 2. Schritt', { exact: true }).selectOption('Hinter den Kulissen');
  await editor.getByLabel('Dauer des Zugangs im 2. Schritt').selectOption('30 Tage');
  await expectAccessible(page);
  await shot(page, '110-automation-editor');
  await editor.getByRole('button', { name: 'Speichern' }).click();
  await expect(
    page.getByText('Jemand folgt dir → sofort eine Nachricht, sofort Zugang zu «Hinter den Kulissen»'),
  ).toBeVisible();
  await expectAccessible(page);
  await shot(page, '111-automationen', true);

  const fan = await openFan(browser, page, '10.8.1.7');
  await signIn(fan, newEmail());
  await expect(fan).not.toHaveURL(/anmelden/);
  await send(fan, 'POST', `/creators/${handle}/follow`, { email_opt_in: false });
  // Der Worker führt Fälliges im Minutentakt aus.
  await expect(async () => {
    await page.reload();
    await expect(page.getByText('2 Schritte ausgeführt')).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 90_000 });
  await fan.goto('/postfach');
  await fan
    .getByRole('link', { name: /Mira Vale/ })
    .first()
    .click();
  await expect(fan.getByText(/hier ist ein Geschenk für dich/).last()).toBeVisible();

  const toggle = page.getByRole('switch', { name: 'Neuer Follower einschalten' });
  await toggle.uncheck();
  await expect(page.getByText(/Automation ausgeschaltet/)).toBeVisible();
  await page.reload();
  await expect(toggle).not.toBeChecked();
  await clickUntil(page.getByRole('button', { name: 'Neuer Follower löschen' }), () =>
    expect(editor).toBeVisible({ timeout: 1000 }),
  );
  await editor.getByRole('button', { name: 'Löschen' }).click();
  await expect(page.getByText('Automation gelöscht')).toBeVisible();
  // Der Auslöser bleibt als Vorlage sichtbar, die gespeicherte Regel muss auch nach dem Laden weg sein.
  await page.reload();
  const saved = page.getByRole('region', { name: 'Automationen', exact: true });
  await expect(saved.getByRole('switch', { name: 'Für Trinkgeld danken einschalten' })).toBeVisible();
  await expect(saved.getByText('Jemand folgt dir')).toHaveCount(0);
  await expect(saved.getByRole('switch', { name: 'Neuer Follower einschalten' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Workflow-Vorlagen' })).toBeVisible();
});
