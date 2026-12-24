import { activityText } from '../lib/activity';
import type { StudioActivity } from '../lib/types';
import { studioDe } from '../messages/studio-de';
import {
  addPaidMessage,
  clickUntil,
  countedVisits,
  expect,
  expectAccessible,
  openArea,
  payingFan,
  publishPage,
  shot,
  test,
} from './helpers';

test('nennt unbekannte Arten von Aktivität einen Kauf', () => {
  const text = (kind: string, label: string | null) =>
    activityText(studioDe.studio.board.did, { kind: kind as StudioActivity['kind'], label });
  expect(text('tip', null)).toBe('hat dir Trinkgeld gegeben');
  expect(text('etwas-neues', 'Atelier')).toBe('hat «Atelier» gekauft');
  expect(text('etwas-neues', null)).toBe('hat etwas gekauft');
});

test('zeigt Zahlen, Beiträge und Aktivität auf der Startseite des Studios', async ({ page }) => {
  test.setTimeout(120_000);
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  const handle = await openArea(page);
  await publishPage(page);
  await payingFan(handle, 'Noah Keller', { months: 1 });
  await addPaidMessage(handle, 'Lea Brunner', 'Danke dir');
  await countedVisits(handle, 'instagram', 2);

  await page.goto('/studio');
  const metric = (name: RegExp) => page.locator('.metric').filter({ hasText: name });
  await expect(metric(/^Umsatz/)).toContainText('18');
  await expect(metric(/^Aktive Mitglieder/)).toContainText('1');
  await expect(metric(/^Beitragsaufrufe/)).toContainText('1');
  const side = page.getByRole('region', { name: 'Aktivität und Aufgaben' });
  const rows = side.getByRole('listitem');
  await expect(rows.first()).toContainText('Lea Brunner');
  await expect(rows.first()).toContainText(/hat dir Trinkgeld gegeben\+\sCHF\s10/);
  await expect(side.getByText('hat «Backstage» verlängert')).toBeVisible();
  await expect(side.getByText('Noch nichts geplant.')).toBeVisible();
  await expect(side.getByRole('link', { name: 'Kalender' })).toBeVisible();
  await expectAccessible(page);
  await shot(page, '210-uebersicht', true);

  // Jede Kennzahl hat ihr Diagramm, auch mit der Tastatur lesbar.
  await clickUntil(metric(/^Beitragsaufrufe/), () =>
    expect(page.getByRole('group', { name: 'Beitragsaufrufe pro Tag' })).toBeVisible({ timeout: 1000 }),
  );
  await page.getByRole('group', { name: 'Beitragsaufrufe pro Tag' }).focus();
  await page.keyboard.press('End');
  const tip = page.locator('.graph-tip');
  await expect(tip).toContainText('1Vorperiode 0');
  const before = page.getByRole('button', { name: 'Vorperiode' });
  await before.click();
  await expect(before).toHaveAttribute('aria-pressed', 'false');
  await page.getByRole('group', { name: 'Beitragsaufrufe pro Tag' }).focus();
  await page.keyboard.press('End');
  await expect(tip).not.toContainText('Vorperiode');
  await metric(/^Aktive Mitglieder/).click();
  await expect(page.locator('.graph .trace')).toHaveCount(1);
  await expectAccessible(page);

  const pin = page.getByRole('link', { name: /: Hallo$/ });
  await expect(pin).toBeVisible();
  await page.getByRole('button', { name: 'Beiträge', exact: true }).click();
  await expect(pin).toBeHidden();
  await page.getByRole('button', { name: 'Beiträge', exact: true }).click();

  await page.getByRole('link', { name: '30 Tage' }).click();
  await expect(page).toHaveURL('/studio?tage=30');
  await expect(page.getByText('Tag mit Beitrag')).toBeHidden();
  await expect(page.locator('.graph-days > span')).toHaveCount(30);
  await pin.click();
  await expect(page).toHaveURL(/\/studio\/auswertungen\//);

  await page.goto('/studio');
  await page.getByRole('link', { name: 'Alle Aktivitäten anzeigen' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Aktivität' })).toBeVisible();
  await expect(page.getByText('folgt dir jetzt')).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('link', { name: /^Lea Brunner/ }).click();
  await expect(page).toHaveURL(/\/studio\/mitglieder\//);
  expect(problems).toEqual([]);
});
