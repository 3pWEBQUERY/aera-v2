import type { Locator, Page } from '@playwright/test';
import {
  addAuthenticator,
  expect,
  expectAccessible,
  expectCreatorLayout,
  linkFor,
  mailsTo,
  newEmail,
  openArea,
  openTasks,
  openVisitor,
  PHOTO,
  publishPage,
  requestLink,
  setUpPayouts,
  shot,
  signIn,
  sound,
  test,
} from './helpers';

/** Auf dem Handy liegt die Navigation unten, alles Weitere unter «Mehr». Viele Punkte stecken in einer Kategorie. */
async function go(page: Page, name: string) {
  const link = page
    .getByRole('navigation', { name: 'Studio' })
    .getByRole('link', { name, exact: true })
    .filter({ visible: true });
  if (!(await link.count())) {
    const phone = page.viewportSize()!.width <= 1020;
    if (phone) await page.getByRole('button', { name: 'Mehr' }).click();
    const list = phone
      ? page.getByRole('dialog')
      : page.getByRole('navigation', { name: 'Studio' }).filter({ visible: true });
    const target = list.getByRole('link', { name, exact: true });
    for (const group of await list.locator('.nav-group').all())
      if (!(await target.count()) && (await group.getAttribute('aria-expanded')) === 'false')
        await group.click();
    await target.click();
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
  await page.getByRole('link', { name: 'Studio', exact: true }).click();
  await expect(page).toHaveURL('/studio');
  await expect(page.getByRole('heading', { name: /Schritte bis zum Livegang/ })).toBeVisible();
  await expect(page.getByText('Noch nichts veröffentlicht.')).toBeVisible();
  await expectAccessible(page);
  await shot(page, '50-start-entwurf', true);

  const create = async (title: string, more?: () => Promise<void>) => {
    await page.getByRole('button', { name: 'Erstellen', exact: true }).click();
    await page.getByRole('button', { name: /^Beitrag Text, Bilder/ }).click();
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
  await page.getByRole('searchbox', { name: 'Titel oder Schlagwort suchen' }).fill('gibt es nicht');
  await page.keyboard.press('Enter');
  await expect(
    page.getByText('Kein Beitrag mit «gibt es nicht» im Titel oder als Schlagwort.'),
  ).toBeVisible();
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
  // Ein Klick irgendwo auf die Karte öffnet den Editor.
  await page.locator('.tier').click({ position: { x: 5, y: 5 } });
  await expect(dialog.getByLabel('Name der Stufe')).toHaveValue('Backstage');
  await dialog.getByRole('button', { name: 'Schliessen' }).click();
  const tipping = page.getByRole('switch', { name: 'Trinkgeld' });
  const tipped = await tipping.isChecked();
  for (const on of [!tipped, tipped]) {
    await tipping.click();
    await expect(page.locator('.toast')).toContainText(`Trinkgeld ist ${on ? 'ein' : 'aus'}geschaltet.`);
    await expect(tipping).toBeChecked({ checked: on });
  }

  // SN-2, SN-3: Ausschalten blendet aus und löscht nichts.
  await go(page, 'Einstellungen');
  await expectAccessible(page);
  await shot(page, '55-einstellungen', true);
  const posts = page.getByRole('switch', { name: /Beiträge/ });
  const tips = page.getByRole('switch', { name: /Trinkgeld/ });
  const tipsBefore = await tips.isChecked();
  // Auf dem Handy steht der Kalender nie in der Leiste. Darum auf das Speichern warten, nicht nur auf das Menü.
  const saved = ['posts', 'tips'].map((key) =>
    page.waitForResponse((r) => r.url().endsWith(`/creators/me/features/${key}`) && r.ok()),
  );
  // Zwei schnell nacheinander: Beide gelten, auch wenn der erste noch speichert.
  await page.evaluate(
    (switches) => switches.forEach((s) => (s as HTMLElement).click()),
    [await posts.elementHandle(), await tips.elementHandle()],
  );
  await Promise.all(saved);
  await expect(posts).not.toBeChecked();
  await expect(tips).toBeChecked({ checked: !tipsBefore });
  const menu = page.getByRole('navigation', { name: 'Studio' }).filter({ visible: true });
  await expect(menu.getByRole('link', { name: 'Kalender' })).toHaveCount(0);
  await page.goto('/studio/beitraege');
  await expect(rows).toHaveCount(3);
  await page.getByRole('button', { name: 'Einschalten' }).click();
  await expect(page.getByRole('button', { name: 'Einschalten' })).toBeHidden();
  await go(page, 'Kalender');
  expect(problems).toEqual([]);
});

test('zeigt nach dem Veröffentlichen echte Zahlen und offene Aufgaben', async ({ page }) => {
  test.setTimeout(90_000);
  await openArea(page);
  await publishPage(page);

  await page.goto('/studio');
  await expect(page.locator('.metric').first()).toContainText('0');
  await expect(page.getByText('Noch nichts geplant.')).toBeVisible();
  await expect(page.getByText(/^Noch nichts passiert/)).toBeVisible();
  await openTasks(page);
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
  await page.getByRole('button', { name: /^Beitrag Text, Bilder/ }).click();
  await dialog.getByRole('textbox', { name: 'Titel' }).fill('Demo');
  const text = dialog.getByRole('textbox', { name: 'Text', exact: true });
  await text.fill('Offener Anriss\n\nGeheimer Rest');
  await dialog.getByTestId('post-file').setInputFiles(PHOTO);
  await expect(dialog.getByRole('img', { name: 'Bild 1' })).toBeVisible({ timeout: 30_000 });

  // Paywall dort, wo der Cursor steht.
  await dialog.getByText('Wer ihn einzeln kauft').click();
  await text.getByText('Geheimer Rest').click();
  // Auf macOS scrollt Home zum Dokumentanfang. Der Cursor soll an den Anfang dieser Zeile.
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+ArrowLeft' : 'Home');
  await dialog.getByRole('button', { name: 'Paywall hier setzen' }).click();
  await expect(text).toHaveText('Offener Anriss');
  const locked = dialog.getByRole('textbox', { name: 'Gesperrter Text' });
  await expect(locked).toHaveText('Geheimer Rest');
  await expect(locked).toBeFocused();
  await shot(page, '59-paywall');
  // Im gesperrten Teil öffnet dieselbe Schaltfläche den Text wieder.
  await dialog.getByRole('button', { name: 'Ab hier wieder für alle' }).click();
  await expect(dialog.getByRole('textbox', { name: 'Text für alle' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Ende der Paywall entfernen' }).click();
  await expect(locked).toHaveText('Geheimer Rest');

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
  await expect(locked).toHaveText('Geheimer Rest');
  await expect(dialog.getByLabel('Mindestpreis')).toHaveValue('5');
  await expect(dialog.getByLabel('Vorschlag, freiwillig')).toHaveValue('9.50');
  await expect(dialog.getByRole('button', { name: 'Bild 1 gesperrt' })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
  await dialog.getByRole('button', { name: 'Paywall entfernen' }).click();
  await expect(text.locator('p')).toHaveText(['Offener Anriss', 'Geheimer Rest']);
});

test('verbindet Audio, Datei, Link und Umfrage in einem Beitrag und zählt Stimmen', async ({
  page,
  browser,
}) => {
  test.setTimeout(120_000);
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => {
    if (message.text().includes('Content Security Policy')) problems.push(message.text());
  });
  const handle = await openArea(page);
  await publishPage(page);
  const dialog = page.getByRole('dialog');
  await page.goto('/studio');
  await page.getByRole('button', { name: 'Erstellen', exact: true }).click();
  await page.getByRole('button', { name: /^Beitrag Text, Bilder/ }).click();
  await dialog.getByRole('textbox', { name: 'Titel' }).fill('Neue Demo');

  // Was nicht geht, sagt der Editor vor dem Hochladen.
  await dialog
    .getByTestId('post-file-file')
    .setInputFiles({ name: 'start.exe', mimeType: 'application/x-msdownload', buffer: Buffer.from('x') });
  await expect(dialog.getByText(/Pack sie in eine ZIP-Datei/)).toBeVisible();
  await dialog.getByTestId('post-audio-file').setInputFiles(sound('demo.wav', 3));
  await expect(dialog.getByLabel('Titel von demo.wav')).toHaveValue('demo');
  await expect(dialog.getByText(/0:03 · /)).toBeVisible();
  await dialog
    .getByTestId('post-file-file')
    .setInputFiles({ name: 'noten.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 Noten') });
  await expect(dialog.getByLabel('Titel von noten.pdf')).toHaveValue('noten');
  await dialog.getByLabel('Titel von demo.wav').fill('Nachtfahrt');
  await dialog.getByLabel('Titel von noten.pdf').fill('Noten zum Lied');
  const picking = page.waitForEvent('filechooser');
  await dialog.getByRole('button', { name: 'Cover für Nachtfahrt hinzufügen' }).click();
  await (await picking).setFiles(PHOTO);
  await expect(dialog.getByRole('button', { name: 'Cover von Nachtfahrt ändern' })).toBeVisible({
    timeout: 30_000,
  });
  await shot(page, '61b-titel-cover');

  await dialog.getByRole('button', { name: 'Link', exact: true }).click();
  await expect(dialog.getByLabel('Link', { exact: true })).toBeFocused();
  await dialog.getByLabel('Link', { exact: true }).fill('kein link');
  await dialog.getByRole('button', { name: 'Umfrage', exact: true }).click();
  const more = await dialog.getByRole('button', { name: 'Weitere Antwort' }).boundingBox();
  const multiple = await dialog.getByText('Mehrere Antworten erlaubt').boundingBox();
  expect(Math.abs(more!.y + more!.height / 2 - multiple!.y - multiple!.height / 2)).toBeLessThan(3);
  expect(multiple!.x).toBeGreaterThan(more!.x + more!.width);
  await expect(dialog.getByLabel('Frage')).toBeFocused();
  await dialog.getByLabel('Frage').fill('Welche Fassung?');
  await dialog.getByRole('button', { name: 'Veröffentlichen' }).click();
  await expect(dialog.getByText(/Gib eine vollständige Adresse ein/)).toBeVisible();
  await expect(dialog.getByText(/mindestens zwei verschiedene Antworten/)).toBeVisible();
  await expect(dialog.getByLabel('Link', { exact: true })).toBeFocused();
  await dialog.getByLabel('Link', { exact: true }).fill('example.com/demo');
  await dialog.getByLabel('Antwort 1', { exact: true }).fill('Leise');
  await dialog.getByLabel('Antwort 2', { exact: true }).fill('Laut');
  await dialog.getByText('Follower, kostenlos').click();
  await expectAccessible(page);
  await dialog.getByLabel('Frage').scrollIntoViewIfNeeded();
  await shot(page, '62-anhaenge');

  // Wer nicht folgt, sieht vom gesperrten Beitrag nur, was darin steckt.
  const views = dialog.getByRole('navigation', { name: 'Ansicht im Editor' });
  await views.getByRole('button', { name: 'Besucher' }).click();
  await expect(dialog.getByText('Audio, 0:03')).toBeVisible();
  await expect(dialog.locator('.locked > img')).toHaveAttribute('src', /\/blur\?blur=medium$/);
  await expect(dialog.getByText(/Noten zum Lied · /)).toBeVisible();
  await expect(dialog.getByText('Welche Fassung?')).toHaveCount(0);
  await dialog.getByText('Name und Grösse der Dateien zeigen').click();
  await expect(dialog.getByText('Eine Datei ist gesperrt.')).toBeVisible();
  await expect(dialog.getByText(/Noten zum Lied/)).toHaveCount(0);
  await shot(page, '63-gesperrt');
  await views.getByRole('button', { name: 'Follower' }).click();
  await expect(dialog.getByRole('radio', { name: 'Leise' })).toBeVisible();
  // Die Ansicht zeigt den ganzen Beitrag und schneidet ihn nicht ab.
  expect(
    await dialog.locator('.post-preview').evaluate((box) => box.scrollHeight - box.clientHeight),
  ).toBeLessThanOrEqual(1);
  await expectAccessible(page);
  await shot(page, '64-follower');
  await dialog.getByText('Alle', { exact: true }).click();
  await dialog.getByRole('button', { name: 'Veröffentlichen' }).click();
  await expect(dialog).toBeHidden();

  // Auf der Seite des Creators, ohne Konto.
  const fan = await (
    await browser.newContext({ locale: 'de-CH', baseURL: 'http://localhost:3100' })
  ).newPage();
  fan.on('console', (message) => {
    if (message.text().includes('Content Security Policy')) problems.push(message.text());
  });
  await fan.goto(`http://${handle}.localhost:3100`);
  await fan.getByRole('link', { name: 'Neue Demo' }).click();
  await expect(fan.getByRole('heading', { name: 'Neue Demo' })).toBeVisible();
  await expect(fan.getByRole('link', { name: /example\.com/ })).toHaveAttribute(
    'href',
    'https://example.com/demo',
  );
  const player = fan.getByRole('region', { name: 'Audio: Nachtfahrt' });
  const box = (await player.boundingBox())!;
  expect(box.width / box.height).toBeGreaterThan(1.5);
  await expect(player.locator('img')).toHaveJSProperty('complete', true);
  expect(await player.locator('img').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(
    0,
  );
  await expect(player.getByText('0:00 / 0:03')).toBeVisible();
  await shot(fan, '65a-player');
  await player.getByRole('button', { name: 'Abspielen Nachtfahrt' }).click();
  await expect
    .poll(() => fan.locator('audio').evaluate((audio: HTMLAudioElement) => audio.currentTime))
    .toBeGreaterThan(0);
  await player.getByRole('button', { name: 'Pause Nachtfahrt' }).click();
  await player.getByRole('slider', { name: 'Stelle im Audio' }).fill('2');
  await expect(player.getByText('0:02 / 0:03')).toBeVisible();
  await player.getByRole('button', { name: '15 Sekunden zurück' }).click();
  await expect(player.getByText('0:00 / 0:03')).toBeVisible();
  await player.getByRole('button', { name: 'Tempo 1×, ändern' }).click();
  expect(await fan.locator('audio').evaluate((audio: HTMLAudioElement) => audio.playbackRate)).toBe(1.25);
  await player.getByRole('button', { name: 'Ton aus' }).click();
  await expect(player.getByRole('button', { name: 'Ton ein' })).toBeVisible();
  const download = fan.waitForEvent('download');
  await fan.getByRole('button', { name: 'Herunterladen Noten zum Lied' }).click();
  expect((await download).suggestedFilename()).toBe('Noten zum Lied.pdf');
  await expectAccessible(fan);
  await shot(fan, '65-beitrag', true);

  // Abstimmen braucht ein Konto. Nach der Anmeldung geht es am selben Ort weiter.
  await fan.getByRole('button', { name: 'Abstimmen' }).click();
  await expect(fan.getByText('Wähle zuerst eine Antwort.')).toBeVisible();
  await fan.getByRole('radio', { name: 'Leise' }).check();
  await fan.getByRole('button', { name: 'Abstimmen' }).click();
  await fan.locator('.article').getByRole('link', { name: 'Anmelden' }).last().click();
  const email = newEmail();
  await requestLink(fan, email);
  await fan.goto(await linkFor(email));
  await expect(fan).toHaveURL(new RegExp(`/c/${handle}/beitrag/`));
  await fan.getByRole('radio', { name: 'Leise' }).check();
  await fan.getByRole('button', { name: 'Abstimmen' }).click();
  await expect(fan.getByText('Eine Stimme', { exact: true })).toBeVisible();
  await expect(fan.getByRole('listitem').filter({ hasText: 'Leise' })).toContainText('100 %');
  await fan.getByRole('button', { name: 'Stimme ändern' }).click();
  await fan.getByRole('radio', { name: 'Laut' }).check();
  await fan.getByRole('button', { name: 'Abstimmen' }).click();
  await expect(fan.getByRole('listitem').filter({ hasText: 'Laut' })).toContainText('100 %');
  await expectAccessible(fan);
  await shot(fan, '66-ergebnis', true);

  // Mit Stimmen steht die Umfrage fest, der Rest bleibt änderbar.
  await page.goto('/studio/beitraege');
  await page.getByRole('button', { name: /^Neue Demo/ }).click();
  await expect(dialog.getByText(/Es gibt schon Stimmen/)).toBeVisible();
  await expect(dialog.getByLabel('Frage')).not.toBeEditable();
  await dialog.getByRole('button', { name: 'Noten zum Lied entfernen' }).click();
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(dialog).toBeHidden();
  await fan.reload();
  await expect(fan.getByText('Eine Stimme', { exact: true })).toBeVisible();
  await expect(fan.getByText('Noten zum Lied')).toHaveCount(0);
  // Titel und Cover überstehen das Speichern.
  await expect(player.locator('img')).toBeVisible();

  // Ohne Cover trägt der Player die Farbe der Seite.
  await page.getByRole('button', { name: /^Neue Demo/ }).click();
  await expect(dialog.getByLabel('Titel von demo.wav')).toHaveValue('Nachtfahrt');
  await dialog.getByRole('button', { name: 'Cover entfernen' }).click();
  await expect(dialog.getByRole('button', { name: 'Cover für Nachtfahrt hinzufügen' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(dialog).toBeHidden();
  await fan.emulateMedia({ colorScheme: 'dark' });
  await fan.reload();
  await expect(player.getByRole('button', { name: 'Abspielen Nachtfahrt' })).toBeVisible();
  await expect(player.locator('img')).toHaveCount(0);
  await expectAccessible(fan);
  await shot(fan, '67-ohne-cover');
  expect(problems).toEqual([]);
});

test('ordnet Beiträge als Serie und führt Fans über Schlagworte und Suche', async ({ page, browser }) => {
  test.setTimeout(120_000);
  const handle = await openArea(page);
  await publishPage(page);
  const dialog = page.getByRole('dialog');
  await page.goto('/studio/sammlungen');
  const hero = page.getByRole('region', { name: 'Ein Thema, viele Beiträge.' });
  const intro = hero.getByText(/Fasse Texte, Bilder und Videos/);
  await expect(intro).toBeVisible();
  await hero.locator('img').evaluate((img: HTMLImageElement) => img.decode());
  await expectAccessible(page);
  await hero.getByRole('button', { name: 'Neue Sammlung' }).click();
  await dialog.getByText('Serie, mit nummerierten Teilen').click();
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(dialog.getByText('Gib der Sammlung einen Namen.')).toBeVisible();
  await expect(dialog.getByLabel('Name', { exact: true })).toBeFocused();
  await dialog.getByLabel('Name', { exact: true }).fill('Aus dem Studio');
  await dialog.getByLabel('Beschreibung, freiwillig').fill('Wie ein Album entsteht.');
  await dialog.getByRole('checkbox', { name: 'Hallo' }).check();
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('Serie · ein Beitrag')).toBeVisible();
  await expect(intro).toBeHidden();
  await expect(hero.getByRole('button', { name: 'Neue Sammlung' })).toBeVisible();

  // Vom Beitrag aus in die Serie, mit Schlagworten.
  await page.getByRole('button', { name: 'Erstellen', exact: true }).click();
  await page.getByRole('button', { name: /^Beitrag Text, Bilder/ }).click();
  await dialog.getByRole('textbox', { name: 'Titel' }).fill('Zweite Folge');
  await dialog.getByRole('textbox', { name: 'Text', exact: true }).fill('Heute mit Gitarre');
  // Enter übernimmt ein Schlagwort, statt den Beitrag zu veröffentlichen. Ein Komma tut dasselbe.
  const tags = dialog.getByLabel('Schlagworte', { exact: true });
  await tags.fill('Studio');
  await tags.press('Enter');
  await expect(tags).toHaveValue('');
  await expect(tags).toBeFocused();
  await tags.pressSequentially('#Gitarre,studio');
  await tags.press('Enter');
  const chosen = dialog.getByRole('list', { name: 'Gewählte Schlagworte' }).getByRole('listitem');
  await expect(chosen).toHaveText(['Studio', 'Gitarre']);
  await tags.fill('Falsch');
  await tags.press('Enter');
  await dialog.getByRole('button', { name: 'Schlagwort Falsch entfernen' }).click();
  await expect(chosen).toHaveText(['Studio', 'Gitarre']);
  await dialog.getByRole('checkbox', { name: 'Aus dem Studio' }).check();
  await expectAccessible(page);
  await tags.scrollIntoViewIfNeeded();
  await shot(page, '70-schlagworte');
  await dialog.getByRole('button', { name: 'Veröffentlichen' }).click();
  await expect(dialog).toBeHidden();

  // Reihenfolge ändern, mit dem Fokus auf derselben Zeile.
  await expect(page.getByText('Serie · 2 Beiträge')).toBeVisible();
  await page.getByRole('button', { name: /^Aus dem Studio/ }).click();
  const rows = dialog.getByRole('list').last().getByRole('listitem');
  await expect(rows).toContainText([/1\. Hallo/, /2\. Zweite Folge/]);
  await dialog.getByRole('button', { name: 'Zweite Folge nach oben' }).click();
  await expect(rows).toContainText([/1\. Zweite Folge/, /2\. Hallo/]);
  await expect(dialog.getByRole('button', { name: 'Zweite Folge nach oben' })).toBeFocused();
  await expectAccessible(page);
  await shot(page, '71-sammlung');
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(dialog).toBeHidden();
  await shot(page, '72-sammlungen');
  await page.goto('/studio/beitraege?suche=gitarre');
  await expect(page.getByRole('button', { name: /^Zweite Folge/ })).toBeVisible();

  // So finden sich Fans zurecht.
  const fan = await (await browser.newContext({ locale: 'de-CH' })).newPage();
  await fan.goto(`http://${handle}.localhost:3100`);
  await shot(fan, '73-seite', true);
  await fan
    .getByRole('navigation', { name: 'Sammlungen und Serien' })
    .getByRole('link', { name: 'Aus dem Studio' })
    .click();
  await expect(fan.getByRole('heading', { level: 1, name: 'Aus dem Studio' })).toBeVisible();
  await expect(fan.getByText('Serie, 2 Teile')).toBeVisible();
  await expectCreatorLayout(fan, '.article h1', '.cp-posts');
  await expect(fan.locator('.post strong')).toHaveText(['Zweite Folge', 'Hallo']);
  await expectAccessible(fan);
  await shot(fan, '74-serie', true);
  await fan.getByRole('link', { name: 'Zweite Folge' }).click();
  await expect(fan.getByText('Teil 1 von 2 der Serie')).toBeVisible();
  await expectAccessible(fan);
  await shot(fan, '75-beitrag', true);
  await fan.getByRole('link', { name: '#Studio' }).click();
  await expect(fan.getByRole('heading', { name: '#Studio' })).toBeVisible();
  await expect(fan.locator('.post strong')).toHaveText(['Zweite Folge']);
  await fan.goto(`http://${handle}.localhost:3100?suche=hall`);
  await expect(fan.locator('.post strong')).toHaveText(['Hallo']);
  await fan.getByRole('searchbox', { name: 'Beiträge suchen' }).fill('Saxofon');
  await fan.getByRole('searchbox', { name: 'Beiträge suchen' }).press('Enter');
  await expect(fan.getByText('Dazu gibt es hier keine Beiträge.')).toBeVisible();
  expect((await fan.goto(`http://${handle}.localhost:3100?sammlung=gibt-es-nicht`))?.status()).toBe(404);

  // In der Ansicht als Fan bleibt die Rolle erhalten.
  await page.goto('/seite/ansicht?als=follower&suche=hallo');
  await page.getByRole('searchbox', { name: 'Beiträge suchen' }).fill('Folge');
  await page.getByRole('searchbox', { name: 'Beiträge suchen' }).press('Enter');
  await expect(page).toHaveURL(/als=follower.*suche=Folge/);
  await expect(page.locator('.post strong')).toHaveText(['Zweite Folge']);

  await page.goto('/studio/sammlungen');
  await page.getByRole('button', { name: /^Aus dem Studio/ }).click();
  await dialog.getByRole('button', { name: 'Löschen' }).click();
  await page.getByRole('dialog', { name: '«Aus dem Studio» löschen?' }).getByRole('button').last().click();
  await expect(page.getByText('Sammlung gelöscht.')).toBeVisible();
  await expect(intro).toBeVisible();
});

test('merkt sich Zugang und Preis als Vorlage und stellt das Milchglas ein', async ({ page }) => {
  test.setTimeout(120_000);
  await openArea(page);
  await publishPage(page);
  const dialog = page.getByRole('dialog');
  const editor = dialog.first();
  const compose = async () => {
    await page.getByRole('button', { name: 'Erstellen', exact: true }).click();
    await page.getByRole('button', { name: /^Beitrag Text, Bilder/ }).click();
  };
  await page.goto('/studio/beitraege');
  await compose();
  await expect(dialog.getByText('Vorlage anwenden')).toHaveCount(0);
  await dialog.getByRole('textbox', { name: 'Titel' }).fill('Skizzen');
  await dialog.getByRole('textbox', { name: 'Text', exact: true }).fill('Ein Blick ins Heft');
  await dialog.getByTestId('post-file').setInputFiles(PHOTO);
  await expect(dialog.getByRole('img', { name: 'Bild 1' })).toBeVisible({ timeout: 30_000 });
  await dialog.getByText('Wer ihn einzeln kauft').click();

  // Ohne Preis gibt es keine Vorlage; die Eingabetaste im Namen schickt den Beitrag nicht ab.
  await dialog.getByRole('button', { name: 'Als Vorlage speichern' }).click();
  await expect(dialog.getByLabel('Betrag')).toBeFocused();
  await dialog.getByLabel('Betrag').fill('5');
  await dialog.getByRole('button', { name: 'Als Vorlage speichern' }).click();
  const naming = page.getByRole('dialog', { name: 'Als Vorlage speichern' });
  await naming.getByLabel('Name der Vorlage').press('Enter');
  await expect(naming.getByText('Gib der Vorlage einen Namen.')).toBeVisible();
  await naming.getByLabel('Name der Vorlage').fill('Einzelverkauf');
  await naming.getByRole('checkbox', { name: 'Neue Beiträge damit beginnen' }).check();
  await expectAccessible(page);
  await shot(page, '80-vorlage');
  await naming.getByLabel('Name der Vorlage').press('Enter');
  await expect(naming).toBeHidden();
  await expect(editor.getByRole('textbox', { name: 'Titel' })).toHaveValue('Skizzen');

  // Stärke und Umfang wirken schon in der Ansicht im Editor.
  await dialog.getByRole('button', { name: 'Stark', exact: true }).click();
  await dialog.getByRole('checkbox', { name: 'Anzahl und Dauer des Gesperrten zeigen' }).uncheck();
  await dialog.getByRole('button', { name: 'Stark', exact: true }).scrollIntoViewIfNeeded();
  await shot(page, '81-milchglas');
  const views = dialog.getByRole('navigation', { name: 'Ansicht im Editor' });
  await views.getByRole('button', { name: 'Besucher' }).click();
  await expect(dialog.locator('.locked img')).toHaveAttribute('src', /blur\?blur=strong$/);
  await expect(dialog.getByText('Ein Bild ist gesperrt.')).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Veröffentlichen' }).click();
  await expect(dialog).toBeHidden();

  // Neue Beiträge beginnen mit der Vorlage.
  await compose();
  await expect(dialog.getByLabel('Betrag')).toHaveValue('5');
  await dialog.getByRole('radio', { name: 'Alle', exact: true }).check();
  await expect(dialog.getByLabel('Betrag')).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Einzelverkauf', exact: true }).click();
  await expect(dialog.getByLabel('Betrag')).toHaveValue('5');
  await expectAccessible(page);
  await shot(page, '82-anwenden');
  await page.goto('/studio/einstellungen');
  await expect(page.getByText(/^Einzeln · CHF\s5$/)).toHaveCount(2);
  await page.getByRole('button', { name: 'Zurücksetzen' }).click();
  await expect(page.getByText('Neue Beiträge sind am Anfang wieder für alle.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Zurücksetzen' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Leicht' }).click();
  await expect(page.getByRole('button', { name: 'Leicht' })).toHaveAttribute('aria-pressed', 'true');
  await expectAccessible(page);
  await shot(page, '83-einstellungen', true);
  await page.getByRole('button', { name: 'Vorlage «Einzelverkauf» löschen' }).click();
  await expect(page.getByText(/Noch keine Vorlagen/)).toBeVisible();

  // Der Beitrag behält seine eigene Einstellung.
  await page.goto('/studio/beitraege');
  await page.getByRole('button', { name: /^Skizzen/ }).click();
  await expect(dialog.getByRole('button', { name: 'Stark', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  // Vor bestätigter Auszahlung ist er öffentlich noch nicht zu sehen, in der Ansicht als Fan schon.
  await page.goto('/seite/ansicht?als=visitor');
  await page.getByRole('link', { name: 'Skizzen' }).click();
  await expect(page.locator('.locked img')).toBeVisible();
  await expect(page.getByText('Ein Bild ist gesperrt.')).toHaveCount(0);
});

test('öffnet einen Beitrag später für alle und zeigt bis dahin einen Anriss', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(90_000);
  const handle = await openArea(page);
  await publishPage(page);
  await setUpPayouts(page);
  // Was Stripe erst ab einem höheren Umsatz braucht, ist keine offene Aufgabe.
  await page.goto('/studio');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByText(/Stripe braucht noch Angaben/)).toHaveCount(0);
  const dialog = page.getByRole('dialog');
  await page.goto('/studio/beitraege');
  await page.getByRole('button', { name: 'Erstellen', exact: true }).click();
  await page.getByRole('button', { name: /^Beitrag Text, Bilder/ }).click();
  await dialog.getByRole('textbox', { name: 'Titel' }).fill('Vorab');
  await dialog
    .getByRole('textbox', { name: 'Text', exact: true })
    .fill('Zuerst kommt der freie Anfang. '.repeat(10) + 'Geheimer Schluss');
  await dialog.getByRole('radio', { name: 'Mitglieder', exact: true }).check();
  await dialog.getByRole('checkbox', { name: 'Später für weitere öffnen' }).check();
  const day = dialog.getByRole('group', { name: 'Für wen ab wann?' }).getByLabel('Datum');
  await day.fill('2020-01-01');
  await dialog.getByRole('button', { name: 'Kurz', exact: true }).click();
  await expectAccessible(page);
  await dialog.getByRole('button', { name: 'Veröffentlichen' }).click();
  await expect(day).toBeFocused();
  await expect(dialog.getByText('Dieser Zeitpunkt ist schon vorbei.')).toBeVisible();
  const next = new Date().getFullYear() + 1;
  await day.fill(`${next}-03-14`);
  await shot(page, '84-spaeter');
  const views = dialog.getByRole('navigation', { name: 'Ansicht im Editor' });
  await views.getByRole('button', { name: 'Besucher' }).click();
  await expect(dialog.getByText(`Ab 14. März ${next} für alle offen.`)).toBeVisible();
  await expect(dialog.getByText('Geheimer Schluss')).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Veröffentlichen' }).click();
  await expect(dialog).toBeHidden();

  const visitor = await openVisitor(browser, baseURL);
  await visitor.goto(`/c/${handle}/beitrag/vorab`);
  await expect(visitor.getByText(`Ab 14. März ${next} für alle offen.`)).toBeVisible();
  await expect(visitor.getByText(/^Zuerst kommt der freie Anfang\..*…$/)).toBeVisible();
  await expect(visitor.getByText('Geheimer Schluss')).toHaveCount(0);
  await expectAccessible(visitor);
  await shot(visitor, '85-anriss', true);

  // Der Editor zeigt danach dieselben Angaben.
  await page.goto('/studio/beitraege');
  await page.getByRole('button', { name: /^Vorab/ }).click();
  await expect(day).toHaveValue(`${next}-03-14`);
});

test('ändert Zugang und Preis mehrerer Beiträge auf einmal', async ({ page }) => {
  test.setTimeout(90_000);
  await openArea(page);
  const dialog = page.getByRole('dialog');
  for (const title of ['Folge eins', 'Folge zwei', 'Folge drei']) {
    await page.goto('/studio/beitraege');
    await page.getByRole('button', { name: 'Erstellen', exact: true }).click();
    await page.getByRole('button', { name: /^Beitrag Text, Bilder/ }).click();
    await dialog.getByRole('textbox', { name: 'Titel' }).fill(title);
    await dialog.getByRole('textbox', { name: 'Text', exact: true }).fill('Aus dem Studio');
    await dialog.getByRole('button', { name: 'Als Entwurf speichern' }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByRole('button', { name: new RegExp(`^${title}`) })).toBeVisible();
  }
  await page.getByRole('button', { name: 'Auswählen', exact: true }).click();
  const bar = page.getByRole('group', { name: 'Auswahl' });
  await expect(bar.getByRole('button', { name: 'Zugang und Preis' })).toBeDisabled();
  await page.getByRole('checkbox', { name: /^Folge eins/ }).check();
  await expect(bar.getByText('Ein Beitrag ausgewählt')).toBeVisible();
  await page.getByRole('checkbox', { name: /^Folge drei/ }).check();
  await expectAccessible(page);
  await shot(page, '90-auswahl');
  await bar.getByRole('button', { name: 'Zugang und Preis' }).click();

  await expect(dialog.getByRole('listitem')).toHaveText(['Folge drei', 'Folge eins']);
  await dialog.getByText('Wer ihn einzeln kauft').click();
  await dialog.getByRole('button', { name: '2 Beiträge ändern' }).click();
  await expect(dialog.getByLabel('Betrag')).toBeFocused();
  await dialog.getByLabel('Betrag').fill('4.50');
  await dialog.getByRole('checkbox', { name: 'Auch das für alle gleich festlegen' }).check();
  await dialog.getByText('Nur den Titel').click();
  await expectAccessible(page);
  await shot(page, '91-mehrere');
  await dialog.getByRole('button', { name: '2 Beiträge ändern' }).click();
  await expect(page.getByText('2 Beiträge geändert.')).toBeVisible();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('checkbox')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Folge eins.*Einzeln/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Folge zwei.*Für alle/ })).toBeVisible();
  await page.getByRole('button', { name: /^Folge drei/ }).click();
  await expect(dialog.getByLabel('Betrag')).toHaveValue('4.50');
  await expect(dialog.getByRole('radio', { name: 'Nur den Titel' })).toBeChecked();
});

test('schickt einen Beitrag per E-Mail an Follower, die das möchten', async ({ page, browser }) => {
  test.setTimeout(240_000);
  const handle = await openArea(page);
  await publishPage(page);

  const context = await browser.newContext({ locale: 'de-CH', baseURL: 'http://localhost:3100' });
  const fan = await context.newPage();
  const address = newEmail();
  await signIn(fan, address);
  await expect(fan).toHaveURL('/uebersicht');
  await fan.goto(`/folgen/${handle}`);
  const wish = fan.getByLabel('Neue Beiträge per E-Mail erhalten');
  // Die Zustimmung ist nie vorausgewählt.
  await expect(wish).not.toBeChecked();
  await wish.check();
  await expectAccessible(fan);
  await shot(fan, '80-folgen-email');
  await fan.getByRole('button', { name: 'Kostenlos folgen' }).click();
  await expect(fan.getByRole('heading', { name: 'Du folgst Mira Vale' })).toBeVisible();
  await fan.reload();
  await expect(wish).toBeChecked();

  await page.goto('/studio');
  const dialog = page.getByRole('dialog');
  await page.getByRole('button', { name: 'Erstellen', exact: true }).click();
  await page.getByRole('button', { name: /^Beitrag Text, Bilder/ }).click();
  await dialog.getByLabel('Titel').fill('Brief aus dem Studio');
  await dialog
    .getByLabel('Text', { exact: true })
    .fill('Heute habe ich den ganzen Tag am neuen Lied gearbeitet.\n\nAm Freitag hört ihr mehr.');
  const email = dialog.getByLabel('Auch als E-Mail schicken');
  await dialog.getByText('Wer ihn einzeln kauft').click();
  await expect(email).toBeHidden();
  await dialog.getByText('Follower, kostenlos').click();
  await email.check();
  await email.scrollIntoViewIfNeeded();
  await expectAccessible(page);
  await shot(page, '81-editor-email');
  await dialog.getByRole('button', { name: 'Veröffentlichen' }).click();
  await expect(dialog).toBeHidden();

  // Der Worker schaut jede Minute nach.
  const letters = async () =>
    (await mailsTo(address)).filter((mail) => mail.subject === 'Brief aus dem Studio');
  await expect.poll(async () => (await letters()).length, { timeout: 90_000 }).toBe(1);
  const [mail] = await letters();
  expect(mail!.text).toContain('Am Freitag hört ihr mehr.');
  const letter = await context.newPage();
  await letter.setContent(mail!.html);
  await shot(letter, '82-email', true);

  const [post, leave] = mail!.text.match(/http\S+/g)!;
  expect(post).toContain('/beitrag/brief-aus-dem-studio');
  // Abmelden geht ohne Anmeldung.
  const visitor = await (
    await browser.newContext({ locale: 'de-CH', baseURL: 'http://localhost:3100' })
  ).newPage();
  await visitor.goto(leave!);
  await expectAccessible(visitor);
  await shot(visitor, '83-abmelden');
  await visitor.getByRole('button', { name: 'Abbestellen' }).click();
  await expect(visitor.getByRole('heading', { name: 'Du bist abgemeldet' })).toBeFocused();
  await fan.reload();
  await expect(fan.getByRole('heading', { name: 'Du folgst Mira Vale' })).toBeVisible();
  await expect(wish).not.toBeChecked();
});

test('formatiert den Text und zeigt ihn auf der Seite gleich', async ({ page, isMobile }) => {
  test.setTimeout(120_000);
  const handle = await openArea(page);
  // Die Adresse führt beim Entwurf zur Ansicht als Fan, danach auf die Seite. Auf dem Handy fehlt ihr der Platz.
  const address = page.getByRole('link', { name: new RegExp(`^${handle}\\.`) });
  if (!isMobile) await expect(address).toHaveAttribute('href', '/seite/ansicht');
  await publishPage(page);
  if (!isMobile) {
    await page.goto('/seite');
    const [site] = await Promise.all([page.waitForEvent('popup'), address.click()]);
    await expect(site).toHaveURL(`http://${handle}.localhost:3100/`);
    await site.close();
  }

  await page.goto('/studio');
  const dialog = page.getByRole('dialog');
  await page.getByRole('button', { name: 'Erstellen', exact: true }).click();
  await page.getByRole('button', { name: /^Beitrag Text, Bilder/ }).click();
  await dialog.getByLabel('Titel').fill('Tourtagebuch');
  const text = dialog.getByRole('textbox', { name: 'Text', exact: true });
  const tool = (name: string) => dialog.getByRole('button', { name, exact: true });
  await text.click();
  await tool('Überschrift').click();
  await expect(tool('Überschrift')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.type('Bern');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Der Abend war ');
  await page.keyboard.press('ControlOrMeta+b');
  await page.keyboard.type('laut');
  await page.keyboard.press('ControlOrMeta+b');
  await page.keyboard.type(' und lang.');
  await page.keyboard.press('Enter');
  await tool('Liste').click();
  await page.keyboard.type('Erstes Lied');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Zugabe');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await tool('Zitat').click();
  await page.keyboard.type('Nochmals!');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Tickets: ');
  await tool('Link im Text').click();
  const link = dialog.getByLabel('Adresse des Links im Text');
  await link.fill('javascript:alert(1)');
  await link.press('Enter');
  await expect(dialog.getByText('Gib eine gültige Adresse ein.')).toBeVisible();
  await link.fill('example.com/tour');
  await expectAccessible(page);
  await link.press('Enter');
  await expect(text.getByRole('link', { name: 'example.com/tour' })).toBeVisible();
  await expect(text).toBeFocused();
  await expectAccessible(page);
  await shot(page, '90-formatieren');
  await dialog.getByRole('button', { name: 'Veröffentlichen' }).click();
  await expect(dialog).toBeHidden();

  const shown = async (root: Locator) => {
    await expect(root.getByRole('heading', { level: 2, name: 'Bern' })).toBeVisible();
    await expect(root.locator('strong', { hasText: 'laut' })).toBeVisible();
    await expect(root.locator('ul:not([aria-label]) > li')).toHaveText(['Erstes Lied', 'Zugabe']);
    await expect(root.locator('ul').last()).toHaveCSS('list-style-type', 'disc');
    await expect(root.locator('blockquote')).toHaveText('Nochmals!');
    await expect(root.getByRole('link', { name: 'example.com/tour' })).toHaveAttribute(
      'href',
      'https://example.com/tour',
    );
  };
  // Nach dem Speichern steht im Editor dasselbe wie auf der Seite.
  await page.goto('/studio/beitraege');
  await page.getByRole('button', { name: /^Tourtagebuch/ }).click();
  await shown(text);
  await page.goto(`http://${handle}.localhost:3100/beitrag/tourtagebuch`);
  await shown(page.getByRole('article'));
  await expectAccessible(page);
  await shot(page, '91-formatiert', true);
});
