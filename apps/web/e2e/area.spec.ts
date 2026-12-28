import type { Page } from '@playwright/test';
import {
  addAuthenticator,
  addPasskey,
  clickUntil,
  expect,
  expectAccessible,
  expectFullScreen,
  expectRound,
  newEmail,
  openArea,
  PHOTO,
  portrait,
  shot,
  signIn,
  test,
} from './helpers';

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
  const cropDialog = page.getByRole('dialog', { name: 'Titelbild anpassen' });
  await expect(cropDialog).toBeVisible({ timeout: 30_000 });
  await cropDialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByRole('button', { name: 'Titelbild ändern' })).toBeVisible({ timeout: 30_000 });
  // Ein entferntes Bild lässt sich zurückholen.
  await page.getByRole('button', { name: 'Titelbild entfernen' }).click();
  await expect(page.locator('.toast')).toContainText('Titelbild entfernt.');
  await expect(page.locator('.cover-frame > img')).toHaveCount(0);
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(page.locator('.cover-frame > img')).toBeVisible();
  await page.getByTestId('avatar-file').setInputFiles(await portrait(page));
  await page
    .getByRole('dialog', { name: 'Profilbild anpassen' })
    .getByRole('button', { name: 'Speichern' })
    .click({ timeout: 30_000 });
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
  await page.getByRole('link', { name: 'Studio', exact: true }).click();
  await expect(page).toHaveURL('/studio');
  await page.getByRole('button', { name: 'Erstellen', exact: true }).click();
  await page.getByRole('button', { name: /^Beitrag Text, Bilder/ }).click();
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
  await page.getByRole('button', { name: /^Beitrag Text, Bilder/ }).click();
  await dialog.getByLabel('Titel').fill('Nur für Follower');
  await dialog.getByLabel('Text', { exact: true }).fill('Geheimer Text');
  await dialog.getByText('Follower, kostenlos').click();
  await dialog.getByRole('button', { name: 'Veröffentlichen' }).click();
  await expect(dialog).toBeHidden();
  await expectAccessible(page);
  await shot(page, '34-studio', true);

  // Zweiter Faktor im Konto.
  await page.goto('/konto/sicherheit');
  await addPasskey(page);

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
  // Ein Klick vor dem Laden der Skripte geht verloren.
  await expect(async () => {
    await page.getByRole('button', { name: 'Seite veröffentlichen' }).click({ timeout: 1000 });
    await expect(dialog).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 15_000 });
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
  // Im Kopf der Seite und auf den Karten der beiden Beiträge.
  await expectRound(fan, 3);
  await expectAccessible(fan);
  await shot(fan, '39-oeffentlich', true);
  await fan.getByRole('link', { name: 'Willkommen' }).click();
  await expect(fan).toHaveURL(new RegExp(`${handle}\\.localhost:3100/beitrag/`));
  await expect(fan.getByText('Morgen gibt es mehr.')).toBeVisible();
  const picture = fan.locator('.article img');
  await expect.poll(() => picture.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  await expectAccessible(fan);
  await shot(fan, '40-beitrag', true);

  // Folgen öffnet die Registrierung auf der Seite selbst. Wer schon ein Konto hat, kommt von dort zur Anmeldung.
  await fan.goBack();
  const join = fan.getByRole('dialog', { name: 'Mira Vale' });
  await clickUntil(fan.getByRole('link', { name: 'Kostenlos folgen' }), () =>
    expect(join).toBeVisible({ timeout: 2000 }),
  );
  await join.getByRole('link').click();
  await expect(fan).toHaveURL(/localhost:3100\/anmelden/);
  await fan.close();
  expect(problems.filter((p) => !p.includes('422'))).toEqual([]);
});

test('behält den Seitennamen beim schnellen Wechsel aus einem neuen Textfeld', async ({ page }) => {
  await openArea(page);
  // Der Fokus muss beim Einfügen sitzen, bevor der nächste Frame mit weiteren Eingaben beginnt.
  const write = page.getByRole('button', { name: 'Text schreiben' });
  const firstFocus = await write.evaluate((button: HTMLButtonElement) => {
    const firstFrame = new Promise((resolve) =>
      requestAnimationFrame(() => resolve(document.activeElement?.getAttribute('aria-label'))),
    );
    button.click();
    return firstFrame;
  });
  expect(firstFocus).toBe('Text zu «Über mich»');
  const about = page.getByRole('textbox', { name: 'Text zu «Über mich»' });
  const name = page.getByRole('textbox', { name: 'Name der Seite' });
  await about.fill('Musik aus Basel');
  await name.fill('Mira Live');
  await page.keyboard.press('Enter');
  await saved(page);
  await page.reload();
  await expect(name).toHaveValue('Mira Live');
  await expect(about).toHaveValue('Musik aus Basel');
});

test('öffnet die Fan-Ansicht erst mit dem letzten Profil und den letzten Abschnitten', async ({ page }) => {
  await openArea(page);
  // Beide Speicherwege sind langsamer als der Wechsel in die Vorschau.
  const writes = new Set<string>();
  page.on('response', (response) => {
    if (response.request().method() === 'PATCH' && response.ok())
      writes.add(new URL(response.url()).pathname);
  });
  let savedAtPreview: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === '/seite/ansicht') savedAtPreview = [...writes].sort();
  });
  await page.route(/\/v1\/(creators\/me|pages\/home)$/, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 600));
    await route.fallback();
  });
  await page.getByRole('textbox', { name: 'Name der Seite' }).fill('Mira am See');
  await page.getByRole('textbox', { name: 'Kurzbeschreibung' }).fill('Konzerte am Wasser');
  await page.getByRole('button', { name: 'Text schreiben' }).click();
  await page.getByRole('textbox', { name: 'Text zu «Über mich»' }).fill('Jeden Freitag in Basel.');
  await page.getByRole('link', { name: 'Als Fan ansehen' }).click();
  await expect(page).toHaveURL('/seite/ansicht');
  expect(savedAtPreview).toEqual(['/v1/creators/me', '/v1/pages/home']);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Mira am See');
  await expect(page.locator('.cp-profile .cp-bio')).toHaveText('Konzerte am Wasser');
  await expect(page.locator('.cp-main .cp-text')).toHaveText('Jeden Freitag in Basel.');

  // Auch beim zweiten Aufruf darf keine vorher geladene Fassung stehen bleiben.
  await page.getByRole('link', { name: 'Seite', exact: true }).click();
  await page.getByRole('textbox', { name: 'Kurzbeschreibung' }).fill('');
  await page.getByRole('link', { name: 'Als Fan ansehen' }).click();
  await expect(page.locator('.cp-profile')).toBeVisible();
  await expect(page.locator('.cp-profile .cp-bio')).toHaveCount(0);
});

test('lässt bei Speicherfehlern die Eingabe im Editor und versucht die Vorschau erneut', async ({
  page,
  isMobile,
}) => {
  await openArea(page);
  const path = '**/v1/creators/me';
  await page.route(path, (route) => route.abort());
  const bio = page.getByRole('textbox', { name: 'Kurzbeschreibung' });
  await bio.fill('Neue Musik aus Basel');
  const link = isMobile ? page.getByRole('link', { name: 'Als Fan ansehen' }) : page.locator('.address');
  await link.click();
  await expect(page.locator('.save-note')).toHaveText('Nicht gespeichert');
  await expect(page.locator('.toast')).toContainText('Nicht gespeichert');
  await expect(page).toHaveURL('/seite');
  await expect(bio).toHaveValue('Neue Musik aus Basel');
  await page.unroute(path);
  await link.click();
  await expect(page.locator('.cp-profile .cp-bio')).toHaveText('Neue Musik aus Basel');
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
  await page.goto('/konto/sicherheit');
  await addPasskey(page);
  await page.goto('/seite?aufgabe=publish_page');
  await page.getByRole('dialog').getByRole('button', { name: 'Seite veröffentlichen' }).click();
  await expect(page.getByText('Deine Seite ist online.')).toBeVisible();

  const fan = await (
    await browser.newContext({ locale: 'de-CH', baseURL: 'http://localhost:3100' })
  ).newPage();
  await signIn(fan, newEmail());
  await expect(fan).toHaveURL('/uebersicht');
  await fan.goto(`/folgen/${handle}`);
  await expectAccessible(fan);
  await shot(fan, '41-folgen');
  await fan.getByRole('button', { name: 'Kostenlos folgen' }).click();
  await expect(fan.getByRole('heading', { name: 'Du folgst Mira Vale' })).toBeVisible();
  await fan.getByRole('button', { name: 'Nicht mehr folgen' }).click();
  await expect(fan.getByRole('button', { name: 'Kostenlos folgen' })).toBeVisible();

  // Zurück auf Entwurf: Die Seite verschwindet wieder.
  await page.getByRole('button', { name: /(?:^|, )Menü$/ }).click();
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
    const editor = page.getByRole('dialog', { name: 'Profilbild anpassen' });
    await expect(editor).toBeVisible({ timeout: 30_000 });
    await expectFullScreen(editor);
    const preview = editor.locator('.crop-preview');
    await expect(preview).toHaveCSS('border-radius', '50%');
    const zoom = editor.getByRole('slider', { name: 'Zoom' });
    const save = editor.getByRole('button', { name: 'Speichern' });
    await expect(save).toBeEnabled();
    await zoom.press('PageUp');
    await preview.press('ArrowLeft');
    await preview.press('ArrowDown');
    const position = await preview.locator('img').evaluate((img) => img.style.objectPosition);
    expect(
      position
        .split(' ')
        .map(parseFloat)
        .every((n) => n !== 50),
    ).toBe(true);
    await expectAccessible(page);
    await shot(page, `avatar-editor-${name}`);
    await save.click();
    await expect(page.locator('.cp-ava img')).toHaveAttribute('src', /avatar\?v=/, { timeout: 30_000 });
    if (old) await expect(page.locator('.cp-ava img')).not.toHaveAttribute('src', old, { timeout: 30_000 });
    await page.reload();
    await page.getByRole('button', { name: 'Profilbild anpassen' }).click();
    await expect(zoom).toHaveValue('130');
    await expect(preview.locator('img')).toHaveCSS('object-position', position);
    await editor.getByRole('button', { name: 'Zurücksetzen' }).click();
    await expect(zoom).toHaveValue('100');
    await editor.getByRole('button', { name: 'Abbrechen' }).click();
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

test('öffnet Auswahl und Termin über die ganze Fläche', async ({ page }) => {
  await openArea(page);
  await page.goto('/seite');
  const dialog = page.getByRole('dialog');
  await clickUntil(page.getByRole('button', { name: 'Abschnitt hinzufügen' }), () =>
    expect(dialog).toBeVisible({ timeout: 1000 }),
  );
  await expectFullScreen(dialog);
  await expectAccessible(page);
  await shot(page, '44-abschnitt-hinzufuegen');
  await dialog.getByRole('button', { name: /^Termine/ }).click();
  await page.getByRole('button', { name: /Termin eintragen/ }).click();
  await expectFullScreen(dialog);
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(dialog.getByLabel('Was findet statt?')).toBeFocused();
  await dialog.getByLabel('Was findet statt?').fill('Konzert in Zürich');
  await dialog.getByLabel('Datum').fill('2099-05-01');
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('Konzert in Zürich')).toBeVisible();
});

test('speichert Zoom und Position des Titelbilds und kann sie erneut bearbeiten', async ({
  page,
  isMobile,
}) => {
  test.setTimeout(90_000);
  await openArea(page);
  await page.getByTestId('cover-file').setInputFiles(PHOTO);
  const dialog = page.getByRole('dialog', { name: 'Titelbild anpassen' });
  await expect(dialog).toBeVisible({ timeout: 30_000 });
  await expectFullScreen(dialog);
  const zoom = dialog.getByRole('slider', { name: 'Zoom' });
  const save = dialog.getByRole('button', { name: 'Speichern' });
  await expect(save).toBeEnabled();
  await dialog.getByRole('button', { name: 'Vergrössern' }).click();
  await expect(zoom).toHaveValue('110');
  await dialog.getByRole('button', { name: 'Verkleinern' }).click();
  await expect(zoom).toHaveValue('100');
  await zoom.press('End');
  await expect(zoom).toHaveValue('400');
  await dialog.getByRole('button', { name: 'Zurücksetzen' }).click();
  await expect(zoom).toHaveValue('100');
  await zoom.press('PageUp');
  await expect(zoom).toHaveValue('130');
  const preview = dialog.locator('.crop-preview');
  const box = (await preview.boundingBox())!;
  const frame = (await page.locator('.cover-frame').boundingBox())!;
  expect(box.width / box.height).toBeCloseTo(frame.width / frame.height, 2);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.58, box.y + box.height * 0.43, { steps: 4 });
  await page.mouse.up();
  const position = () => preview.locator('img').evaluate((img) => img.style.objectPosition);
  const moved = await position();
  expect(
    moved
      .split(' ')
      .map(parseFloat)
      .every((n) => n !== 50),
  ).toBe(true);
  await preview.press('ArrowUp');
  const final = await position();
  expect(final).not.toEqual(moved);
  await expectAccessible(page);
  await shot(page, 'cover-editor');
  await save.click();
  const cover = page.locator('.cover-frame img');
  await expect(cover).toHaveCSS('object-position', final);
  await page.reload();
  await expect(cover).toHaveCSS('object-position', final);
  await page.getByRole('button', { name: 'Titelbild anpassen' }).click();
  await expect(zoom).toHaveValue('130');
  await dialog.getByRole('button', { name: 'Zurücksetzen' }).click();
  if (isMobile) {
    await expect(save).toBeEnabled();
    await expectAccessible(page);
    const touch = await page.context().newCDPSession(page);
    const fingers = (distance: number) =>
      [-1, 1].map((sign, id) => ({
        id,
        x: Math.round(box.x + box.width / 2) + sign * distance,
        y: Math.round(box.y + box.height / 2),
      }));
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: fingers(40) });
    await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: fingers(80) });
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await touch.detach();
    await expect(zoom).toHaveValue('200');
  }
  await dialog.getByRole('button', { name: 'Abbrechen' }).click();
  await expect(cover).toHaveCSS('object-position', final);
  const oldImage = await cover.getAttribute('src');
  await page.getByTestId('cover-file').setInputFiles(await portrait(page));
  await expect(dialog).toBeVisible({ timeout: 30_000 });
  await expect(zoom).toHaveValue('100');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(cover).toHaveAttribute('src', oldImage!);
  await page.getByRole('button', { name: 'Titelbild entfernen' }).click();
  await expect(cover).toHaveCount(0);
  await page.route('**/v1/creators/me', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 500));
    await route.fallback();
  });
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await page.getByRole('link', { name: 'Als Fan ansehen' }).click();
  await expect(page).toHaveURL('/seite/ansicht');
  await expect(cover).toHaveCSS('object-position', final);
  await expect(cover).toHaveCSS('transform', 'matrix(1.3, 0, 0, 1.3, 0, 0)');
});
