import { expect, expectAccessible, openArea, payingFan, publishPage, shot, test } from './helpers';

test('zeigt Saldo, Zahlungen mit Abzügen und Auszahlungen', async ({ page }) => {
  test.setTimeout(120_000);
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  const handle = await openArea(page);
  await page.goto('/studio/einnahmen');
  await expect(page.getByText('Zuerst der zweite Faktor')).toBeVisible();
  await publishPage(page);
  await page.goto('/studio/einnahmen');
  await expect(page.getByText(/^Noch keine Zahlungen/)).toBeVisible();
  await expect(page.getByText('Noch keine Auszahlung auf dein Bankkonto.')).toBeVisible();
  await expectAccessible(page);

  await payingFan(handle, 'Lea Brunner', { months: 3 });
  await page.reload();
  const list = page.getByRole('region', { name: 'Zahlungen', exact: true });
  await expect(list.getByRole('listitem')).toHaveCount(4);
  await expect(page.getByText('CHF 7.07', { exact: false }).first()).toBeVisible();
  await expectAccessible(page);
  await shot(page, '95-einnahmen', true);

  await list.getByRole('button').first().click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Backstage' })).toBeVisible();
  await expect(dialog.getByText('Plattformgebühr, 5 %')).toBeVisible();
  await expectAccessible(page);
  await shot(page, '96-zahlung');
  await dialog.getByRole('button', { name: 'Schliessen' }).click();

  await list.getByLabel('Art').selectOption('Trinkgeld');
  await expect(page).toHaveURL(/art=tip/);
  await expect(page.getByText('Keine Zahlung passt zu dieser Auswahl.')).toBeVisible();
  await list.getByLabel('Art').selectOption('Mitgliedschaft');
  await list.getByLabel('Zeitraum').selectOption('Letzter Monat');
  await expect(page).toHaveURL(/art=subscription&zeit=last/);
  await expect(list.getByRole('listitem')).toHaveCount(1);
  expect(problems).toEqual([]);
});
