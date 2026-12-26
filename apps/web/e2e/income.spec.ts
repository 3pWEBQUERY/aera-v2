import { readFile } from 'node:fs/promises';
import {
  addStatement,
  countedVisits,
  expect,
  expectAccessible,
  openArea,
  payingFan,
  publishPage,
  rejectRefund,
  shot,
  test,
} from './helpers';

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
  await expect(page.getByText(/^Die erste kommt nach dem ersten Monat/)).toBeVisible();
  await expectAccessible(page);

  await payingFan(handle, 'Lea Brunner', { months: 3 });
  await addStatement(handle);
  await page.reload();
  const list = page.getByRole('region', { name: 'Zahlungen', exact: true });
  await expect(list.getByRole('listitem')).toHaveCount(4);
  await expect(page.getByText('CHF 7.07', { exact: false }).first()).toBeVisible();
  await expectAccessible(page);
  await shot(page, '95-einnahmen', true);
  await expect(page.getByText(/^Dein Anteil: CHF.14\.14$/)).toBeVisible();
  const download = page.waitForEvent('download');
  await page.getByRole('link', { name: 'PDF laden: Januar 2026, CHF' }).click();
  const statement = await download;
  expect(statement.suggestedFilename()).toBe('ovateo-abrechnung-2026-01-CHF.pdf');
  expect((await readFile(await statement.path())).subarray(0, 5).toString()).toBe('%PDF-');

  await list.getByRole('button').first().click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Backstage' })).toBeVisible();
  await expect(dialog.getByText('Plattformgebühr, 5 %')).toBeVisible();
  await expectAccessible(page);
  await shot(page, '96-zahlung');
  await dialog.getByRole('button', { name: 'Erstatten' }).click();
  await dialog.getByLabel('Betrag').fill('9');
  await expect(dialog.getByText(/^Gib einen Betrag bis/)).toBeVisible();
  await dialog.getByLabel('Betrag').fill('3');
  await dialog.getByLabel('Grund').selectOption('Doppelt bezahlt');
  await expectAccessible(page);
  await shot(page, '96b-erstatten');
  await dialog.getByRole('button', { name: /3 erstatten$/ }).click();
  await expect(page.getByText(/^Erstattung ausgelöst/)).toBeVisible();
  await expect(list.getByRole('listitem').first()).toContainText('Erstattung läuft');
  await rejectRefund(handle);
  await page.reload();
  await expect(list.getByRole('listitem').first()).toContainText('Erstattung fehlgeschlagen');
  await list.getByRole('button').first().click();
  await expect(dialog.getByText(/^Die Erstattung von CHF.3 hat nicht geklappt/)).toBeVisible();
  await expectAccessible(page);
  await shot(page, '96c-erstattung-fehlgeschlagen');
  await dialog.getByRole('button', { name: 'Erstatten' }).click();
  await dialog.getByLabel('Betrag').fill('3');
  await dialog.getByRole('button', { name: /3 erstatten$/ }).click();
  await expect(list.getByRole('listitem').first()).toContainText('Erstattung läuft');
  await list.getByRole('button').first().click();
  await dialog.getByRole('button', { name: 'Erstatten' }).click();
  await expect(dialog.getByLabel('Betrag')).toHaveValue(/^5/);
  await dialog.getByRole('button', { name: 'Abbrechen' }).click();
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

test('wertet Umsatz, Aufrufe und einzelne Beiträge aus', async ({ page }) => {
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
  await countedVisits(handle, 'instagram', 2);

  await page.goto('/studio/auswertungen?tage=90');
  const numbers = page.getByRole('region', { name: 'Kennzahlen' });
  const recurring = numbers.getByRole('button', { name: /^Wiederkehrend im Monat/ });
  await expect(recurring.locator('strong')).toHaveText('CHF\u00a024');
  await expect(recurring).toContainText('+200%');
  await expect(recurring).toContainText('aus laufenden Mitgliedschaften');
  await expect(numbers).toContainText('Besuche2');
  await expect(page.getByText('Instagram')).toBeVisible();
  // Drei Eintrittsmonate; Lea ist seit sieben Monaten dabei und damit in ihrer Zeile immer noch da.
  const cohorts = page.getByRole('region', { name: 'Wie lange Mitglieder bleiben' });
  const rows = cohorts.getByRole('row');
  await expect(rows).toHaveCount(4);
  await expect(rows.first()).toContainText('nach 6 Monaten');
  await expect(rows.last()).toContainText(/100\s?%1 von 1/);
  const chart = page.getByRole('group', { name: 'Umsatz pro Tag' });
  await chart.focus();
  await page.keyboard.press('End');
  await expect(page.locator('.tip')).toContainText('CHF');
  await expectAccessible(page);
  await shot(page, '97-auswertungen', true);
  await page.getByRole('link', { name: '1 Jahr' }).click();
  await expect(page.getByRole('group', { name: 'Umsatz pro Woche' })).toBeVisible();
  await page.getByRole('button', { name: 'Besuche' }).click();
  await page.getByText('Als Tabelle').click();
  await expect(page.getByRole('row').last()).toContainText('2');
  await expectAccessible(page);

  await numbers.getByRole('button', { name: 'Ansicht anpassen' }).click();
  const settings = page.getByRole('dialog', { name: 'Ansicht anpassen' });
  await settings.getByRole('checkbox', { name: 'Umsatz', exact: true }).uncheck();
  await settings.getByRole('checkbox', { name: 'Beitragsaufrufe' }).check();
  await settings.getByRole('button', { name: 'Beitragsaufrufe nach oben' }).click();
  await settings.getByRole('button', { name: 'Speichern' }).click();
  await numbers.getByRole('button', { name: /^Beitragsaufrufe/ }).click();
  await numbers.getByRole('button', { name: 'Balken', exact: true }).click();
  await numbers.getByRole('checkbox', { name: 'Vorperiode' }).uncheck();
  await page.reload();
  await expect(numbers.getByRole('button', { name: /^Beitragsaufrufe/, pressed: true })).toBeVisible();
  await expect(numbers.getByRole('button', { name: /^Umsatz/ })).toHaveCount(0);
  await expect(numbers).toContainText(/Beitragsaufrufe.*Wiederkehrend im Monat/s);
  await expect(numbers.getByRole('button', { name: 'Balken', pressed: true })).toBeVisible();
  await expect(numbers.getByRole('checkbox', { name: 'Vorperiode' })).not.toBeChecked();

  await page.goto('/studio/beitraege');
  await page.getByRole('button', { name: 'Optionen für Hallo' }).click();
  await page.getByRole('link', { name: 'Auswertung ansehen' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Hallo' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Kennzahlen' })).toContainText('Aufrufe1');
  await expectAccessible(page);
  await shot(page, '98-beitrag', true);
  expect(problems).toEqual([]);
});

test('exportiert Mitglieder und das ganze Archiv', async ({ page }) => {
  test.setTimeout(120_000);
  const handle = await openArea(page);
  await page.goto('/studio/exporte');
  await expect(page.getByText('Zuerst der zweite Faktor')).toBeVisible();
  await publishPage(page);
  await payingFan(handle, 'Lea Brunner', { months: 2 });
  await page.goto('/studio/mitglieder');
  await page.getByRole('link', { name: 'Daten exportieren' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Daten exportieren' })).toBeVisible();
  await expectAccessible(page);
  for (const [kind, type] of [
    ['Mitglieder', 'csv'],
    ['Alles', 'zip'],
  ] as const) {
    await page.getByRole('button', { name: `${kind}: Erstellen` }).click();
    const button = page.getByRole('button', { name: `${kind}: Herunterladen` });
    await expect(button).toBeVisible({ timeout: 30_000 });
    const [file] = await Promise.all([page.waitForEvent('download'), button.click()]);
    expect(file.suggestedFilename()).toMatch(new RegExp(`^ovateo-${handle}-.+\\.${type}$`));
    const content = await readFile(await file.path());
    if (type === 'csv') expect(content.toString()).toContain('Lea Brunner;');
    else expect(content.subarray(0, 2).toString()).toBe('PK');
  }
  await expectAccessible(page);
  await shot(page, '99-exporte', true);
});

test('zeigt Aufrufe, Likes und Kommentare in der Liste der Beiträge', async ({ page }) => {
  test.setTimeout(90_000);
  const handle = await openArea(page);
  await publishPage(page);
  await countedVisits(handle, 'instagram', 1);
  await page.goto('/studio/beitraege');
  await expect(page.getByRole('button', { name: /^Hallo/ })).toHaveAccessibleName(
    /Aufrufe: 1 Likes: 0 Kommentare: 0$/,
  );
  await expect(page.getByText('Aufrufe', { exact: true })).toBeVisible({
    visible: !test.info().project.use.isMobile,
  });
  await expectAccessible(page);
  await shot(page, '57-beitraege-zahlen');

  // In der Auswahl bleiben die Zahlen stehen; unter «Entwürfe» gibt es keine.
  await page.getByRole('button', { name: 'Auswählen' }).click();
  await expect(page.getByRole('checkbox', { name: /^Hallo.*Aufrufe: 1/ })).toBeVisible();
  await shot(page, '58-beitraege-auswahl');
  await page.goto('/studio/beitraege?status=draft');
  await expect(page.locator('.counts')).toHaveCount(0);
});
