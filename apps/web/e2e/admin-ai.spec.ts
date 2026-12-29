import type { AiReport } from '@aera/core/ai';
import {
  addAuthenticator,
  addPasskey,
  expect,
  expectAccessible,
  newEmail,
  openDialog,
  send,
  setRole,
  signIn,
  test,
} from './helpers';

test('wechselt das KI-Modell, prüft den Verbrauch und behält die Auswahl nach dem Neuladen', async ({
  page,
  isMobile,
}) => {
  test.setTimeout(90_000);
  const email = newEmail();
  await signIn(page, email);
  await expect(page).toHaveURL('/uebersicht');
  expect((await page.goto('/admin/ki'))!.status()).toBe(404);
  await addAuthenticator(page);
  await page.goto('/konto/sicherheit');
  await addPasskey(page);
  setRole('admin', email);
  await page.goto('/admin/plattform');
  if (isMobile) await openDialog(page, 'Mehr');
  await page.getByRole('link', { name: 'KI-Verwaltung', exact: true }).click();
  await expect(page).toHaveURL('/admin/ki');

  // Beide Browser teilen die Datenbank. Jeder prüft eine andere Funktion und lässt sie eingeschaltet.
  const feature = isMobile ? 'highlights' : 'drafts';
  const read = async () => {
    const report: AiReport = await (await page.request.get('/v1/admin/ai')).json();
    return report.settings.find((item) => item.feature === feature)!;
  };
  const previous = await read();
  const form = page.locator('#ai-' + feature);
  const model = form.getByRole('combobox', { name: 'Modell' });
  const save = form.getByRole('button', { name: 'Änderungen speichern' });
  await expect(model).toHaveValue(previous.model);
  const next = previous.model === 'gpt-6.3-astra' ? 'gpt-5.4-mini' : 'gpt-6.3-astra';
  try {
    await model.selectOption(next);
    await form.getByLabel('Anfragen pro Tag').fill('5000');
    await save.click();
    await expect.poll(async () => (await read()).model).toBe(next);
    await page.reload();
    await expect(model).toHaveValue(next);
    await expect(form.getByLabel('Anfragen pro Tag')).toHaveValue('5000');
    await page.getByRole('link', { name: '7 Tage', exact: true }).click();
    await expect(page).toHaveURL('/admin/ki?tage=7');
    await expect(page.locator('#ai-breakdown')).toContainText(next);
    await expectAccessible(page);
  } finally {
    const saved = await read();
    if (saved.revision !== previous.revision) {
      await send(page, 'PUT', '/admin/ai/' + feature, {
        model: previous.model,
        enabled: previous.enabled,
        dailyLimit: previous.dailyLimit,
        revision: saved.revision,
      });
    }
  }
});
