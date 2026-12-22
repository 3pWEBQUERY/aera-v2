import type { Page } from '@playwright/test';
import {
  addAuthenticator,
  expect,
  expectAccessible,
  expectRound,
  fillAddress,
  newEmail,
  newHandle,
  PHOTO,
  portrait,
  shot,
  signIn,
  test,
} from './helpers';

/** Neuer Creator mit einer Stufe «Backstage» als Entwurf, direkt in «Mein Bereich». */
async function openArea(page: Page) {
  const handle = newHandle();
  await signIn(page, newEmail());
  await expect(page).toHaveURL('/konto');
  await page.goto('/start');
  await fillAddress(page, handle);
  for (const heading of [
    'Was machst du?',
    'Was soll deine Seite können?',
    'Wie soll sie aussehen?',
    'Womit startest du?',
  ]) {
    await page.getByRole('button', { name: 'Weiter', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: heading })).toBeFocused();
  }
  await page.getByRole('button', { name: /Mitgliedschaft/ }).click();
  await page.getByLabel('Name der Stufe').fill('Backstage');
  await page.getByLabel('Preis im Monat').fill('8');
  await page.getByRole('button', { name: 'Fertig' }).click();
  await expect(page).toHaveURL('/seite');
  return handle;
}
const saved = (page: Page) => expect(page.locator('.save-note')).toHaveText('Gespeichert');
const site = (page: Page, handle: string, path = '') => page.goto(`http://${handle}.localhost:3100${path}`);

test('führt vom Entwurf bis zur öffentlichen Seite', async ({ page, browser }) => {
  test.setTimeout(120_000);
  const problems: string[] = [];
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
  page.on('pageerror', (e) => problems.push(e.message));
  await addAuthenticator(page);
  const handle = await openArea(page);

  // MB-1, MB-5, MB-6: Status, offene Punkte und Erledigtes aus dem Onboarding.
  await expect(page.getByText('Entwurf, noch nicht öffentlich')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Noch drei Schritte bis zum Livegang' })).toBeVisible();
  await expect(page.getByText('Name und Adresse, erledigt')).toBeVisible();
  await expectAccessible(page);
  await shot(page, '30-entwurf', true);

  // Als Entwurf sieht sie sonst niemand.
  const fan = await (await browser.newContext({ locale: 'de-CH' })).newPage();
  expect((await site(fan, handle))?.status()).toBe(404);

  // MB-8: Die Seite nennt, was fehlt.
  await page.getByRole('button', { name: 'Seite veröffentlichen' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('listitem')).toHaveText([
    /Zweiten Faktor/,
    /Ersten Beitrag/,
    /Stufen fertigstellen/,
  ]);
  await expectAccessible(page);
  await shot(page, '31-fehlt');
  await dialog.getByRole('button', { name: 'Öffnen: Stufen fertigstellen' }).click();

  // Stufe: Vorteile fehlen noch.
  await dialog.getByRole('button', { name: 'Fertigstellen' }).click();
  await expect(dialog.getByText('Nenne mindestens einen Vorteil.')).toBeVisible();
  await dialog.getByLabel('Vorteil 1', { exact: true }).fill('Alle Beiträge für Mitglieder');
  await expectAccessible(page);
  await shot(page, '32-stufe');
  await dialog.getByRole('button', { name: 'Fertigstellen' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator('.offer').getByText('Alle Beiträge für Mitglieder')).toBeVisible();

  // MB-2: Texte direkt auf der Seite.
  await page.getByRole('textbox', { name: 'Kurzbeschreibung' }).fill('Songs aus dem Wohnzimmer');
  await page.getByRole('button', { name: 'Text schreiben' }).click();
  await page.getByRole('textbox', { name: 'Text zu «Über mich»' }).fill('Ich bin Mira.\nIch singe.');
  await page.getByRole('textbox', { name: 'Name der Seite' }).fill('Mira Vale Live');
  await page.keyboard.press('Enter');
  await saved(page);
  await page.getByTestId('cover-file').setInputFiles(PHOTO);
  await expect(page.getByRole('button', { name: 'Titelbild ändern' })).toBeVisible({ timeout: 30_000 });
  await page.getByTestId('avatar-file').setInputFiles(await portrait(page));
  await expect(page.getByRole('button', { name: 'Profilbild ändern' })).toBeVisible({ timeout: 30_000 });

  // Abschnitte: hinzufügen, verschieben, entfernen und zurückholen.
  await page.getByRole('button', { name: 'Abschnitt hinzufügen' }).click();
  await dialog.getByRole('button', { name: /Fragen und Antworten/ }).click();
  await page.getByRole('button', { name: 'Frage hinzufügen' }).click();
  await page.getByRole('textbox', { name: 'Frage 1' }).fill('Kann ich kündigen?');
  await page.getByRole('textbox', { name: 'Antwort 1' }).fill('Ja, jederzeit.');
  await page.getByRole('button', { name: 'Fragen und Antworten nach oben' }).click();
  await page.getByRole('button', { name: 'Über mich entfernen' }).click();
  await expect(page.getByRole('textbox', { name: 'Text zu «Über mich»' })).toBeHidden();
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(page.getByRole('textbox', { name: 'Text zu «Über mich»' })).toHaveValue(/Ich singe/);
  await saved(page);
  await page.reload();
  await expect(page.getByRole('textbox', { name: 'Name der Seite' })).toHaveValue('Mira Vale Live');
  const order = page.locator('.section-title textarea');
  await expect(order).toHaveCount(4);
  await expect(order.nth(2)).toHaveValue('Fragen und Antworten');

  // MB-4: Beitrag über «Erstellen», auch im Studio.
  await page.getByRole('link', { name: 'Studio' }).click();
  await expect(page).toHaveURL('/studio');
  await page.getByRole('button', { name: 'Erstellen', exact: true }).click();
  await page.getByRole('button', { name: 'Beitrag Text und Bilder' }).click();
  await dialog.getByRole('button', { name: 'Veröffentlichen' }).click();
  await expect(dialog.getByText('Gib dem Beitrag einen Titel.')).toBeVisible();
  await dialog.getByLabel('Titel').fill('Willkommen');
  await dialog.getByLabel('Text', { exact: true }).fill('Schön, bist du da.\n\nMorgen gibt es mehr.');
  await dialog.getByTestId('post-file').setInputFiles(PHOTO);
  await expect(dialog.getByRole('img', { name: 'Bild 1' })).toBeVisible({ timeout: 30_000 });
  await expectAccessible(page);
  await shot(page, '33-beitrag');
  await dialog.getByRole('button', { name: 'Veröffentlichen' }).click();
  await expect(dialog).toBeHidden();
  await page.getByRole('button', { name: 'Erstellen', exact: true }).click();
  await page.getByRole('button', { name: 'Beitrag Text und Bilder' }).click();
  await dialog.getByLabel('Titel').fill('Nur für Follower');
  await dialog.getByLabel('Text', { exact: true }).fill('Geheimer Text');
  await dialog.getByText('Follower, kostenlos').click();
  await dialog.getByRole('button', { name: 'Veröffentlichen' }).click();
  await expect(dialog).toBeHidden();
  await expectAccessible(page);
  await shot(page, '34-studio', true);

  // Zweiter Faktor im Konto.
  await page.goto('/konto');
  await page.getByRole('button', { name: 'Passkey hinzufügen' }).click();
  await expect(page.getByText('Dein Konto ist mit einem zweiten Faktor geschützt.')).toBeVisible();

  // MB-3: Als Fan ansehen, mit Rolle und Breite.
  await page.goto('/seite');
  await expect(page.getByRole('heading', { name: 'Bereit zum Veröffentlichen' })).toBeVisible();
  await page.getByRole('link', { name: 'Als Fan ansehen' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Mira Vale Live' })).toBeVisible();
  await expectAccessible(page);
  await shot(page, '35-fan', true);
  await page.getByRole('link', { name: /Nur für Follower/ }).click();
  await expect(page.getByRole('heading', { name: 'Dieser Beitrag ist gesperrt' })).toBeVisible();
  await expect(page.getByText('Geheimer Text')).toHaveCount(0);
  await expectAccessible(page);
  await shot(page, '36-gesperrt');
  await page.getByRole('link', { name: 'Follower', exact: true }).click();
  await expect(page.getByText('Geheimer Text')).toBeVisible();

  // Veröffentlichen.
  await page.getByRole('link', { name: 'Seite', exact: true }).click();
  await page.getByRole('button', { name: 'Seite veröffentlichen' }).click();
  await shot(page, '37-veroeffentlichen');
  await dialog.getByRole('button', { name: 'Seite veröffentlichen' }).click();
  await expect(page.getByText('Deine Seite ist online.')).toBeVisible();
  await expect(page.getByText('Öffentlich', { exact: true })).toBeVisible();

  // MB-9: Die Übersicht ersetzt die Checkliste.
  await expect(page.getByRole('heading', { name: 'Übersicht' })).toBeVisible();
  await expect(page.getByText('Neue Mitglieder')).toBeVisible();
  await expect(page.getByRole('heading', { name: /Livegang|Bereit/ })).toHaveCount(0);
  await expectAccessible(page);
  await shot(page, '38-uebersicht', true);

  // Die öffentliche Seite auf eigener Adresse.
  fan.on('pageerror', (e) => problems.push(e.message));
  await site(fan, handle);
  await expect(fan).toHaveTitle('Mira Vale Live');
  await expect(fan.getByText('Ich singe.')).toBeVisible();
  await expect(fan.getByText('Beiträge und Angebote')).toHaveCount(0);
  await expectRound(fan, 1);
  await expectAccessible(fan);
  await shot(fan, '39-oeffentlich', true);
  await fan.getByRole('link', { name: 'Willkommen' }).click();
  await expect(fan).toHaveURL(new RegExp(`${handle}\\.localhost:3100/beitrag/`));
  await expect(fan.getByText('Morgen gibt es mehr.')).toBeVisible();
  const picture = fan.locator('.article img');
  await expect.poll(() => picture.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  await expectAccessible(fan);
  await shot(fan, '40-beitrag', true);

  // Folgen läuft über die Anmeldung auf der Hauptdomain und führt zurück.
  await fan.goBack();
  await fan.getByRole('link', { name: 'Kostenlos folgen' }).click();
  await expect(fan).toHaveURL(/localhost:3100\/anmelden/);
  await fan.close();
  expect(problems.filter((p) => !p.includes('422'))).toEqual([]);
});

test('lässt einen Fan folgen und wieder aufhören', async ({ page, browser }) => {
  test.setTimeout(90_000);
  await addAuthenticator(page);
  const handle = await openArea(page);
  // Ohne Stufe hält die Mitgliedschaft das Veröffentlichen nicht auf.
  await page.getByRole('button', { name: 'Backstage: Vorteile ergänzen' }).click();
  await page.getByRole('button', { name: 'Stufe entfernen' }).click();
  await page.getByRole('dialog', { name: '«Backstage» entfernen?' }).getByRole('button').last().click();
  await expect(page.getByText('Stufe entfernt.')).toBeVisible();
  await page.goto('/seite?aufgabe=first_post');
  await page.getByRole('dialog').getByLabel('Titel').fill('Hallo');
  await page.getByRole('dialog').getByLabel('Text', { exact: true }).fill('Hallo zusammen');
  await page.getByRole('dialog').getByRole('button', { name: 'Veröffentlichen' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await page.goto('/konto');
  await page.getByRole('button', { name: 'Passkey hinzufügen' }).click();
  await expect(page.getByText('Dein Konto ist mit einem zweiten Faktor geschützt.')).toBeVisible();
  await page.goto('/seite?aufgabe=publish_page');
  await page.getByRole('dialog').getByRole('button', { name: 'Seite veröffentlichen' }).click();
  await expect(page.getByText('Deine Seite ist online.')).toBeVisible();

  const fan = await (
    await browser.newContext({ locale: 'de-CH', baseURL: 'http://localhost:3100' })
  ).newPage();
  await signIn(fan, newEmail());
  await expect(fan).toHaveURL('/konto');
  await fan.goto(`/folgen/${handle}`);
  await expectAccessible(fan);
  await shot(fan, '41-folgen');
  await fan.getByRole('button', { name: 'Kostenlos folgen' }).click();
  await expect(fan.getByRole('heading', { name: 'Du folgst Mira Vale' })).toBeVisible();
  await fan.getByRole('button', { name: 'Nicht mehr folgen' }).click();
  await expect(fan.getByRole('button', { name: 'Kostenlos folgen' })).toBeVisible();

  // Zurück auf Entwurf: Die Seite verschwindet wieder.
  await page.getByRole('button', { name: 'Menü' }).click();
  await page.getByRole('button', { name: 'Wieder auf Entwurf stellen' }).click();
  await expect(page.getByText('Entwurf, noch nicht öffentlich')).toBeVisible();
  expect((await fan.goto(`/c/${handle}`))?.status()).toBe(404);
});

test('fragt nach, bevor ein angefangener Beitrag verloren geht', async ({ page }) => {
  await openArea(page);
  await page.goto('/seite?aufgabe=first_post');
  await page.getByRole('dialog').getByLabel('Titel').fill('Angefangen');
  await page.keyboard.press('Escape');
  const ask = page.getByRole('dialog', { name: 'Änderungen verwerfen?' });
  await expect(ask).toBeVisible();
  await ask.getByRole('button', { name: 'Weiter bearbeiten' }).click();
  await page.getByRole('button', { name: 'Als Entwurf speichern' }).click();
  await expect(page.getByText('«Angefangen» ist noch ein Entwurf.')).toBeVisible();
  await page.getByRole('button', { name: 'Fortsetzen' }).click();
  await page.getByRole('button', { name: 'Löschen', exact: true }).click();
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(page.getByText('«Angefangen» ist noch ein Entwurf.')).toBeVisible();
});

test('zeigt das Profilbild überall rund, egal in welchem Format', async ({ page }) => {
  test.setTimeout(90_000);
  await openArea(page);
  const formats = { hoch: { width: 200, height: 400 }, quer: { width: 300, height: 150 } };
  for (const [name, size] of Object.entries(formats)) {
    await page.goto('/seite');
    const buffer = await page.screenshot({ clip: { x: 0, y: 100, ...size } });
    const old = await page
      .locator('.cp-ava img')
      .getAttribute('src', { timeout: 500 })
      .catch(() => null);
    await page
      .getByTestId('avatar-file')
      .setInputFiles({ name: `${name}.png`, mimeType: 'image/png', buffer });
    await expect(page.locator('.cp-ava img')).toHaveAttribute('src', /images/, { timeout: 30_000 });
    if (old) await expect(page.locator('.cp-ava img')).not.toHaveAttribute('src', old, { timeout: 30_000 });
    await expectRound(page, 2);
    await shot(page, `60-avatar-${name}`);
    await page.goto('/studio');
    await expectRound(page, 1);
    await page.goto('/seite/ansicht');
    await expectRound(page, 2);
    await shot(page, `61-avatar-${name}`);
  }
});

test.describe('im dunklen Modus auf einem schmalen Bildschirm', () => {
  test.use({ colorScheme: 'dark', viewport: { width: 320, height: 640 } });
  test('bleibt «Mein Bereich» lesbar', async ({ page }) => {
    test.setTimeout(60_000);
    await openArea(page);
    await expectAccessible(page);
    await shot(page, '50-dunkel', true);
    for (const [path, name] of [
      ['/studio', '51-dunkel'],
      ['/seite/ansicht', '52-dunkel'],
    ] as const) {
      await page.goto(path);
      await expectAccessible(page);
      await shot(page, name, true);
    }
    for (const task of ['first_post', 'tiers_ready', 'payout_account', 'publish_page']) {
      await page.goto(`/seite?aufgabe=${task}`);
      await expect(page.getByRole('dialog')).toBeVisible();
      await expectAccessible(page);
      await shot(page, `53-dunkel-${task}`);
    }
  });
});
