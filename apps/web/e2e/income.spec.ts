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

test('wertet Umsatz, Aufrufe und einzelne Beiträge aus', async ({ page, browser }) => {
  test.setTimeout(120_000);
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  const handle = await openArea(page);
  await publishPage(page);
  await page.goto('/studio/auswertungen');
  await expect(page.getByText('In diesem Zeitraum war noch nichts.')).toBeVisible();
  await expectAccessible(page);

  await payingFan(handle, 'Lea Brunner', { months: 7 });
  await payingFan(handle, 'Noah Keller', { months: 2 });
  await payingFan(handle, 'Ida Roth', { months: 0 });
  const fan = await (await browser.newContext({ locale: 'de-CH' })).newPage();
  const counted = () => fan.waitForResponse((r) => r.url().endsWith('/v1/visits') && r.status() === 204);
  let visit = counted();
  await fan.goto(`http://${handle}.localhost:3100/?utm_source=instagram`);
  await visit;
  visit = counted();
  await fan.getByRole('link', { name: 'Hallo' }).first().click();
  await visit;
  await page.goto('/studio/auswertungen?tage=90');
  const numbers = page.getByRole('region', { name: 'Kennzahlen' });
  await expect(numbers).toContainText('CHF\u00a024aus laufenden Mitgliedschaften');
  await expect(numbers).toContainText('Aufrufe2');
  await expect(page.getByText('Instagram')).toBeVisible();
  const chart = page.getByRole('group', { name: 'Umsatz pro Tag' });
  await chart.focus();
  await page.keyboard.press('End');
  await expect(page.locator('.tip')).toContainText('CHF');
  await expectAccessible(page);
  await shot(page, '97-auswertungen', true);
  await page.getByRole('link', { name: '1 Jahr' }).click();
  await expect(page.getByRole('group', { name: 'Umsatz pro Woche' })).toBeVisible();
  await page.getByRole('button', { name: 'Aufrufe' }).click();
  await page.getByText('Als Tabelle').click();
  await expect(page.getByRole('row').last()).toContainText('2');
  await expectAccessible(page);

  await page.goto('/studio/beitraege');
  await page.getByRole('button', { name: 'Optionen für Hallo' }).click();
  await page.getByRole('link', { name: 'Auswertung ansehen' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Hallo' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Kennzahlen' })).toContainText('Aufrufe1');
  await expectAccessible(page);
  await shot(page, '98-beitrag', true);
  expect(problems).toEqual([]);
});
