import type { AiReport } from '@aera/core/ai';
import { Client } from 'pg';
import { DATABASE_URL } from '../playwright.config';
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
  const db = new Client({ connectionString: DATABASE_URL });
  await db.connect();
  try {
    await db.query(`insert into fx_rates (base, quote, rate, source, as_of) values
      ('EUR', 'USD', 1.10, 'ecb', (now() at time zone 'UTC')::date),
      ('EUR', 'CHF', 0.99, 'ecb', (now() at time zone 'UTC')::date)
      on conflict do nothing`);
  } finally {
    await db.end();
  }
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
    const costs = page.locator('#ai-costs');
    const breakdown = page.locator('#ai-breakdown');
    for (const [index, currency] of ['CHF', 'USD'].entries()) {
      await expect(costs.locator('dt').nth(index)).toHaveText(currency);
      await expect(costs.locator('dd').nth(index)).toContainText(/\d+\.\d+/);
      await expect(breakdown.getByRole('columnheader', { name: currency })).toBeVisible();
      await expect(
        breakdown.locator('tbody tr').filter({ hasText: next }).first().locator('td').nth(index),
      ).toContainText(/\d+\.\d+/);
    }
    await costs.locator('summary').click();
    await expect(costs.getByRole('columnheader', { name: 'CHF / USD' })).toBeVisible();
    await expect(costs.locator('tbody tr').first().locator('td').nth(2)).toContainText(/\d/);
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
