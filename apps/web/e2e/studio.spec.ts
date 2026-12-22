import type { Page } from '@playwright/test';
import { addAuthenticator, expect, expectAccessible, openArea, PHOTO, shot, test } from './helpers';

/** Auf dem Handy liegt die Navigation unten, Einstellungen unter «Mehr». */
async function go(page: Page, name: string) {
  const link = page
    .getByRole('navigation', { name: 'Studio' })
    .getByRole('link', { name, exact: true })
    .filter({ visible: true });
  if (!(await link.count())) {
    await page.getByRole('button', { name: 'Mehr' }).click();
    await page.getByRole('dialog').getByRole('link', { name }).click();
  } else await link.click();
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
}

test('führt durch Beiträge, Zeitplan, Kalender und Einstellungen', async ({ page }) => {
  test.setTimeout(120_000);
  const problems: string[] = [];
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
  page.on('pageerror', (e) => problems.push(e.message));
  await addAuthenticator(page);
  await openArea(page);
  const dialog = page.getByRole('dialog');
  const toast = page.locator('.toast');

  // Vor dem Veröffentlichen zeigt die Startseite den Weg zum Livegang.
  await page.getByRole('link', { name: 'Studio' }).click();
  await expect(page).toHaveURL('/studio');
  await expect(page.getByRole('heading', { name: /Schritte bis zum Livegang/ })).toBeVisible();
  await expect(page.getByText('Noch nichts veröffentlicht.')).toBeVisible();
  await expectAccessible(page);
  await shot(page, '50-start-entwurf', true);

  const create = async (title: string, more?: () => Promise<void>) => {
    await page.getByRole('button', { name: 'Erstellen', exact: true }).click();
    await page.getByRole('button', { name: 'Beitrag Text und Bilder' }).click();
    await dialog.getByLabel('Titel').fill(title);
    await dialog.getByLabel('Text', { exact: true }).fill(`Text zu ${title}`);
    await more?.();
  };
  await create('Hallo Welt', async () => {
    await dialog.getByTestId('post-file').setInputFiles(PHOTO);
    await expect(dialog.getByRole('img', { name: 'Bild 1' })).toBeVisible({ timeout: 30_000 });
  });
  await dialog.getByRole('button', { name: 'Veröffentlichen' }).click();
  await expect(dialog).toBeHidden();

  // I-4: planen, mit Prüfung des Zeitpunkts.
  const day = new Date(Date.now() + 2 * 24 * 3600 * 1000).toISOString().slice(0, 10);
  await create('Neue Single', async () => {
    await dialog.getByText('Zu einem Zeitpunkt').click();
    await dialog.getByLabel('Datum').fill('2020-01-01');
    await dialog.getByRole('button', { name: 'Planen' }).click();
    await expect(dialog.getByText('Dieser Zeitpunkt ist schon vorbei.')).toBeVisible();
    await expect(dialog.getByLabel('Datum')).toBeFocused();
    await dialog.getByLabel('Datum').fill(day);
    await dialog.getByLabel('Uhrzeit').fill('19:30');
    await expectAccessible(page);
    await shot(page, '51-planen');
  });
  await dialog.getByRole('button', { name: 'Planen' }).click();
  await expect(toast).toContainText('19:30');
  await create('Rohfassung');
  await dialog.getByRole('button', { name: 'Als Entwurf speichern' }).click();
  await expect(dialog).toBeHidden();

  // Liste mit Filter und Suche.
  await go(page, 'Beiträge');
  const rows = page.locator('.post-row');
  await expect(rows).toHaveCount(3);
  await expectAccessible(page);
  await shot(page, '52-beitraege', true);
  await page.getByRole('link', { name: 'Geplant', exact: true }).click();
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText('Neue Single');
  await page.getByRole('link', { name: 'Alle', exact: true }).click();
  await expect(rows).toHaveCount(3);
  await page.getByRole('searchbox', { name: 'Titel suchen' }).fill('gibt es nicht');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Kein Beitrag mit «gibt es nicht» im Titel.')).toBeVisible();
  await page.getByRole('link', { name: 'Alle Beiträge zeigen' }).click();
  await expect(rows).toHaveCount(3);

  // Anpinnen, archivieren und zurückholen.
  const act = async (title: string, name: string) => {
    await page.getByRole('button', { name: `Optionen für ${title}` }).click();
    await page.getByRole('button', { name, exact: true }).filter({ visible: true }).click();
  };
  await act('Hallo Welt', 'Zuoberst anpinnen');
  await expect(rows.filter({ hasText: 'Angepinnt' })).toHaveCount(1);
  await act('Hallo Welt', 'Archivieren');
  await expect(rows).toHaveCount(2);
  await toast.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(rows).toHaveCount(3);
  await act('Rohfassung', 'Löschen');
  await expect(rows).toHaveCount(2);
  await toast.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(rows).toHaveCount(3);

  // Kalender: der geplante Beitrag steht an seinem Tag und lässt sich dort öffnen.
  await go(page, 'Kalender');
  if (day.slice(0, 7) !== new Date().toISOString().slice(0, 7)) {
    await page.getByRole('link', { name: 'Nächster Monat' }).click();
  }
  await page
    .locator(`.day:not(.beside)`)
    .nth(Number(day.slice(8)) - 1)
    .click();
  await expect(rows).toHaveCount(1);
  await expectAccessible(page);
  await shot(page, '53-kalender', true);
  await rows
    .getByRole('button', { name: /Neue Single/ })
    .first()
    .click();
  await expect(dialog.getByLabel('Uhrzeit')).toHaveValue('19:30');
  await dialog.getByRole('button', { name: 'Als Entwurf speichern' }).click();
  await expect(rows).toHaveCount(0);
  await page.getByRole('button', { name: 'Beitrag planen' }).click();
  await expect(dialog.getByLabel('Datum')).toHaveValue(day);
  await dialog.getByRole('button', { name: 'Schliessen' }).click();

  await go(page, 'Angebote');
  await expect(page.getByRole('heading', { name: 'Backstage' })).toBeVisible();
  await expectAccessible(page);
  await shot(page, '54-angebote', true);

  // SN-2, SN-3: Ausschalten blendet aus und löscht nichts.
  await go(page, 'Einstellungen');
  await expectAccessible(page);
  await shot(page, '55-einstellungen', true);
  const posts = page.getByRole('switch', { name: /Beiträge/ });
  await posts.click();
  const menu = page.getByRole('navigation', { name: 'Studio' }).filter({ visible: true });
  await expect(menu.getByRole('link', { name: 'Kalender' })).toHaveCount(0);
  await page.goto('/studio/beitraege');
  await expect(rows).toHaveCount(3);
  await page.getByRole('button', { name: 'Einschalten' }).click();
  await expect(menu.getByRole('link', { name: 'Kalender' })).toBeVisible();
  expect(problems).toEqual([]);
});

test('zeigt nach dem Veröffentlichen echte Zahlen und offene Aufgaben', async ({ page }) => {
  test.setTimeout(90_000);
  await addAuthenticator(page);
  await openArea(page);
  const dialog = page.getByRole('dialog');
  await page.goto('/seite?aufgabe=tiers_ready');
  await dialog.getByLabel('Vorteil 1', { exact: true }).fill('Alle Beiträge');
  await dialog.getByRole('button', { name: 'Fertigstellen' }).click();
  await expect(dialog).toBeHidden();
  await page.goto('/seite?aufgabe=first_post');
  await dialog.getByLabel('Titel').fill('Hallo');
  await dialog.getByLabel('Text', { exact: true }).fill('Hallo zusammen');
  await dialog.getByRole('button', { name: 'Veröffentlichen' }).click();
  await expect(dialog).toBeHidden();
  await page.goto('/konto/sicherheit');
  await page.getByRole('button', { name: 'Passkey hinzufügen' }).click();
  await expect(page.getByText('Dein Konto ist mit einem zweiten Faktor geschützt.')).toBeVisible();
  await page.goto('/seite?aufgabe=publish_page');
  await dialog.getByRole('button', { name: 'Seite veröffentlichen' }).click();
  await expect(page.getByText('Deine Seite ist online.')).toBeVisible();

  await page.goto('/studio');
  await expect(page.getByText('Umsatz heute')).toBeVisible();
  await expect(page.locator('.figures dd').first()).toContainText(/CHF\s0/);
  await expect(page.getByText('Noch nichts geplant.')).toBeVisible();
  await expect(page.getByRole('button', { name: /Öffnen: Auszahlung einrichten/ })).toBeVisible();
  await expectAccessible(page);
  await shot(page, '56-start', true);
});

test('sperrt einen Teil des Beitrags, verkauft ihn einzeln und zeigt die Ansicht der Fans', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await openArea(page);
  const dialog = page.getByRole('dialog');
  await page.goto('/studio');
  await page.getByRole('button', { name: 'Erstellen', exact: true }).click();
  await page.getByRole('button', { name: 'Beitrag Text und Bilder' }).click();
  await dialog.getByRole('textbox', { name: 'Titel' }).fill('Demo');
  const text = dialog.getByRole('textbox', { name: 'Text', exact: true });
  await text.fill('Offener Anriss\n\nGeheimer Rest');
  await dialog.getByTestId('post-file').setInputFiles(PHOTO);
  await expect(dialog.getByRole('img', { name: 'Bild 1' })).toBeVisible({ timeout: 30_000 });

  // Paywall dort, wo der Cursor steht.
  await dialog.getByText('Wer ihn einzeln kauft').click();
  await text.evaluate((field: HTMLTextAreaElement) => {
    field.focus();
    field.setSelectionRange(16, 16);
  });
  await dialog.getByRole('button', { name: 'Paywall hier setzen' }).click();
  await expect(text).toHaveValue('Offener Anriss');
  const locked = dialog.getByRole('textbox', { name: 'Gesperrter Text' });
  await expect(locked).toHaveValue('Geheimer Rest');
  await expect(locked).toBeFocused();
  await shot(page, '59-paywall');
  // Im gesperrten Teil öffnet dieselbe Schaltfläche den Text wieder.
  await dialog.getByRole('button', { name: 'Ab hier wieder für alle' }).click();
  await expect(dialog.getByRole('textbox', { name: 'Text für alle' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Ende der Paywall entfernen' }).click();
  await expect(locked).toHaveValue('Geheimer Rest');

  // Ohne Preis geht es nicht weiter, ein zu tiefer Vorschlag auch nicht.
  await dialog.getByRole('button', { name: 'Veröffentlichen' }).click();
  await expect(dialog.getByLabel('Betrag')).toBeFocused();
  await dialog.getByText('Freie Preiswahl').click();
  await dialog.getByLabel('Mindestpreis').fill('5');
  await dialog.getByLabel('Vorschlag, freiwillig').fill('3');
  await dialog.getByRole('button', { name: 'Veröffentlichen' }).click();
  await expect(dialog.getByText(/mindestens so hoch/)).toBeVisible();
  await dialog.getByLabel('Vorschlag, freiwillig').fill('9.50');
  await dialog.getByLabel('Text über dem Milchglas, freiwillig').fill('Mit allen Skizzen');
  await expectAccessible(page);
  await shot(page, '60-editor');

  // V-5: Ansicht im Editor, bevor gespeichert ist.
  const views = dialog.getByRole('navigation', { name: 'Ansicht im Editor' });
  await views.getByRole('button', { name: 'Besucher' }).click();
  await expect(dialog.getByText('Offener Anriss')).toBeVisible();
  await expect(dialog.getByText('Geheimer Rest')).toHaveCount(0);
  await expect(dialog.getByText('Mit allen Skizzen')).toBeVisible();
  await expect(dialog.getByText(/ab CHF\s5/)).toBeVisible();
  await expect(dialog.getByText('Ein Bild ist gesperrt.')).toBeVisible();
  await expectAccessible(page);
  await shot(page, '61-ansicht');
  await dialog.getByText('Gar nichts').click();
  await expect(dialog.getByText('In dieser Rolle ist der Beitrag nicht zu sehen.')).toBeVisible();
  await dialog.getByText('Vorschau hinter Milchglas').click();
  await views.getByRole('button', { name: 'Schreiben' }).click();
  await dialog.getByRole('button', { name: 'Bild 1 gesperrt' }).click();
  await dialog.getByRole('button', { name: 'Veröffentlichen' }).click();
  await expect(dialog).toBeHidden();

  // Gespeichert ist alles so, wie es eingegeben wurde.
  await page.goto('/studio/beitraege');
  await page.getByRole('button', { name: /^Demo/ }).click();
  await expect(locked).toHaveValue('Geheimer Rest');
  await expect(dialog.getByLabel('Mindestpreis')).toHaveValue('5');
  await expect(dialog.getByLabel('Vorschlag, freiwillig')).toHaveValue('9.50');
  await expect(dialog.getByRole('button', { name: 'Bild 1 gesperrt' })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
  await dialog.getByRole('button', { name: 'Paywall entfernen' }).click();
  await expect(text).toHaveValue('Offener Anriss\n\nGeheimer Rest');
});
