import type { Browser, Page } from '@playwright/test';
import { expect, expectAccessible, newEmail, openArea, publishPage, shot, signIn, test } from './helpers';

/** Zweites Konto in einem eigenen Browser, mit eigener IP-Adresse. */
async function openFan(browser: Browser, like: Page, ip: string) {
  const context = await browser.newContext({
    baseURL: new URL(like.url()).origin,
    viewport: like.viewportSize(),
    extraHTTPHeaders: { 'x-forwarded-for': ip },
  });
  return context.newPage();
}

test.use({ actionTimeout: 15_000 });

test('Creator und Fan schreiben sich, ohne die Seite neu zu laden', async ({ page, browser }) => {
  test.setTimeout(150_000);
  const problems: string[] = [];
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
  page.on('pageerror', (e) => problems.push(e.message));
  const phone = page.viewportSize()!.width < 860;
  const dialog = page.getByRole('dialog');
  const handle = await openArea(page);
  await publishPage(page);

  // Nach dem Einschalten ein leeres Postfach mit der geltenden Regel.
  await page.goto('/studio/postfach');
  await expect(page.getByText('Das Postfach ist ausgeschaltet')).toBeVisible();
  await expect(page.getByText('Mitglieder können dir schreiben.')).toBeHidden();
  await page.getByRole('button', { name: 'Einschalten' }).click();
  await expect(page.getByText('Mitglieder können dir schreiben.')).toBeVisible();
  await expectAccessible(page);
  await shot(page, '70-postfach-leer');

  // Mit dem Startwert schreiben nur Mitglieder.
  const fan = await openFan(browser, page, '10.77.1.2');
  await signIn(fan, newEmail());
  await expect(fan).toHaveURL('/konto');
  await fan.goto(`/c/${handle}`);
  await shot(fan, '71-seite');
  await fan.getByRole('link', { name: 'Nachricht', exact: true }).click();
  await expect(fan.getByText('Mira Vale liest Nachrichten von Mitgliedern.')).toBeVisible();
  await expectAccessible(fan);

  await page.getByRole('button', { name: 'Regeln' }).click();
  await dialog.getByText('Alle', { exact: true }).click();
  await expectAccessible(page);
  await shot(page, '72-regeln');
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByText('Alle mit einem Konto können dir schreiben.')).toBeVisible();

  // D-4: Vorlage und Schnellantwort.
  const add = async (kind: string, title: string, body: string) => {
    await dialog.getByRole('button', { name: 'Neue Vorlage' }).click();
    await dialog.getByText(kind, { exact: true }).click();
    await dialog.getByLabel('Titel').fill(title);
    await dialog.getByLabel('Text', { exact: true }).fill(body);
    await dialog.getByRole('button', { name: 'Speichern' }).click();
    await expect(dialog.getByText(title, { exact: true })).toBeVisible();
  };
  await page.getByRole('button', { name: 'Vorlagen' }).click();
  await dialog.getByRole('button', { name: 'Neue Vorlage' }).click();
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(dialog.getByLabel('Titel')).toBeFocused();
  await dialog.getByRole('button', { name: 'Abbrechen' }).click();
  await add('Vorlage', 'Willkommen', 'Schön, dass du da bist! Neues gibt es jeden Freitag.');
  await add('Schnellantwort', 'Danke', 'Danke dir!');
  await expectAccessible(page);
  await shot(page, '73-vorlagen');
  await dialog.getByRole('button', { name: 'Schliessen' }).click();

  // Erste Nachricht des Fans.
  await fan.reload();
  await fan.getByLabel('Dein Name').fill('Noah Frei');
  await fan.getByLabel('Nachricht', { exact: true }).fill('Hallo Mira, wann kommt das nächste Lied?');
  await expectAccessible(fan);
  await shot(fan, '74-erste-nachricht');
  await fan.getByRole('button', { name: 'Senden' }).click();
  await expect(fan).toHaveURL(/\/postfach\/[0-9a-f-]{36}$/);
  await expect(fan.getByText('Hallo Mira, wann kommt das nächste Lied?').last()).toBeVisible();

  // Sie erscheint beim Creator von selbst.
  const row = page.getByRole('link', { name: /Noah Frei/ });
  await expect(row).toBeVisible();
  await expect(row).toContainText('ungelesen');
  const nav = page.getByRole('navigation', { name: 'Studio' }).getByRole('link', { name: /^Postfach/ });
  await expect(nav.filter({ visible: true })).toContainText('ungelesen');
  await shot(page, '75-neue-nachricht');
  await row.click();
  const log = page.getByRole('log');
  await expect(log).toContainText('wann kommt das nächste Lied?');
  await expect(page.getByRole('heading', { level: 2, name: 'Noah Frei' })).toBeVisible();
  if (!phone) {
    await expect(row).not.toContainText('ungelesen');
    await expect(nav.filter({ visible: true })).not.toContainText('ungelesen');
  }

  const field = page.getByRole('textbox', { name: 'Nachricht' });
  await page.getByRole('button', { name: 'Danke' }).click();
  await expect(field).toHaveValue('Danke dir!');
  await page.getByRole('button', { name: 'Vorlage einfügen' }).click();
  await shot(page, '76-vorlage-waehlen');
  await page.getByRole('button', { name: 'Willkommen' }).click();
  await expect(field).toHaveValue('Danke dir!\nSchön, dass du da bist! Neues gibt es jeden Freitag.');
  await page.getByRole('button', { name: 'Senden' }).click();
  await expect(field).toHaveValue('');
  await expect(fan.getByRole('log')).toContainText('Neues gibt es jeden Freitag.');
  await expectAccessible(page);
  await expectAccessible(fan);

  // Am Computer sendet die Eingabetaste.
  const answer = fan.getByRole('textbox', { name: 'Nachricht' });
  await answer.fill('Super, bis Freitag!');
  if (phone) await fan.getByRole('button', { name: 'Senden' }).click();
  else await answer.press('Enter');
  await expect(log).toContainText('Super, bis Freitag!');
  await shot(page, '77-gespraech-creator');
  await shot(fan, '78-gespraech-fan');

  // Sperren, zurücknehmen und nochmals sperren.
  await page.getByRole('button', { name: 'Optionen für Noah Frei' }).click();
  await page.getByRole('button', { name: 'Fan sperren' }).click();
  await expect(page.getByText('Du hast diesen Fan gesperrt.')).toBeVisible();
  await shot(page, '79-gesperrt');
  await expectAccessible(page);
  await answer.fill('Noch da?');
  await fan.getByRole('button', { name: 'Senden' }).click();
  await expect(fan.locator('.composer').getByRole('alert')).not.toBeEmpty();
  await expect(answer).toHaveValue('Noch da?');
  await page.getByRole('button', { name: 'Sperre aufheben' }).click();
  await expect(field).toBeVisible();
  await fan.getByRole('button', { name: 'Senden' }).click();
  await expect(log).toContainText('Noch da?');

  // Filter, auf dem Handy über den Weg zurück zur Liste.
  if (phone) await page.getByRole('link', { name: 'Zurück zum Postfach' }).click();
  await page.getByRole('link', { name: 'Unbeantwortet' }).click();
  await expect(row).toBeVisible();
  await page.getByRole('link', { name: 'Ungelesen', exact: true }).click();
  await expect(page.getByText('Alles gelesen.')).toBeVisible();
  await expect(row).toBeHidden();

  // Fremde Gespräche gibt es nicht.
  const other = await openFan(browser, page, '10.77.1.3');
  await signIn(other, newEmail());
  await expect(other).toHaveURL('/konto');
  await other.goto(new URL(fan.url()).pathname);
  await expect(other.getByRole('log')).toHaveCount(0);
  await expect(other.getByText('Noah Frei')).toHaveCount(0);
  expect(problems).toEqual([]);
});
