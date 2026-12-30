import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { rename, writeFile } from 'node:fs/promises';
import type { ServerReport } from '@aera/core/server-report';
import type { Page } from '@playwright/test';
import { openShop, visitor } from './shop';
import { REPORT_FILE } from '../playwright.config';
import {
  addAuthenticator,
  chargeback,
  clickUntil,
  expect,
  expectAccessible,
  expectRound,
  film,
  linkFor,
  newEmail,
  openArea,
  openCheckout,
  payingFan,
  openVisitor,
  payPlan,
  PHOTO,
  portrait,
  publishPage,
  setRole,
  shot,
  signIn,
  test,
} from './helpers';

/** Meldet einen Admin an. Der zweite Faktor kommt erst dazu, nachdem der Bereich ihn verlangt hat. */
async function openAdmin(page: Page) {
  const email = newEmail();
  await signIn(page, email);
  await expect(page).toHaveURL('/uebersicht');
  expect((await page.goto('/admin'))!.status()).toBe(404);
  setRole('admin', email);
  await page.goto('/admin');
  await expect(page.getByRole('heading', { name: 'Zuerst ein zweiter Faktor' })).toBeVisible();
  await expectAccessible(page);
  await addAuthenticator(page);
  await page.getByRole('link', { name: 'Einrichten' }).click();
  const added = page.getByText('Dein Konto ist mit einem zweiten Faktor geschützt.');
  await expect(async () => {
    if (!(await added.isVisible())) await page.getByRole('button', { name: 'Passkey hinzufügen' }).click();
    await expect(added).toBeVisible({ timeout: 3000 });
  }).toPass();
  await page.getByRole('link', { name: 'Admin', exact: true }).click();
  await expect(page).toHaveURL('/admin/meldungen');
}

test('melden, sperren, aufheben und nachlesen', async ({ page, browser, baseURL }) => {
  test.setTimeout(120_000);
  const handle = await openArea(page);
  await publishPage(page);
  const owner = await (await page.request.get('/v1/me')).json();

  // Ohne Konto, von der öffentlichen Seite aus.
  const visitor = await openVisitor(browser, baseURL);
  const address = `/c/${handle}/beitrag/hallo`;
  await visitor.goto(address);
  await visitor.getByRole('link', { name: 'Melden', exact: true }).click();
  await expect(visitor.getByText('Beitrag «Hallo»')).toBeVisible();
  await visitor.getByLabel('Verletzt mein Urheberrecht').check();
  await expectAccessible(visitor);
  await shot(visitor, '90-melden', true);
  await visitor.getByLabel('Wem gehört das Werk?').fill('Ada Vale');
  await visitor.getByLabel('Welches Werk ist es?').fill('Mein Gedicht «Hallo zusammen»');
  await visitor.getByLabel(/Ich bin sicher/).check();
  await visitor.getByLabel('Dein voller Name').fill('Ada Vale');
  await visitor.getByLabel('Deine E-Mail').fill('ada@example.com');
  await visitor.getByRole('button', { name: 'Meldung senden' }).click();
  await expect(visitor.getByRole('heading', { name: 'Danke für deine Meldung' })).toBeFocused();

  const staff = await openVisitor(browser, baseURL);
  await openAdmin(staff);
  // Andere Tests melden auch; diese Meldung findet sich über den Namen der Seite nicht eindeutig.
  const { items } = await (await staff.request.get('/v1/admin/reports?limit=100&category=copyright')).json();
  const report = items.find((item: { target: { url: string } }) => item.target?.url.includes(handle));
  await expectAccessible(staff);
  await shot(staff, '91-meldungen');
  await staff.goto(`/admin/meldungen/${report.id}`);
  await expect(staff.getByText('Hallo zusammen', { exact: true })).toBeVisible();
  await expect(staff.getByText('ada@example.com')).toBeVisible();
  await expect(async () => {
    await staff.getByRole('button', { name: 'Übernehmen' }).click();
    await expect(staff.getByText('Du hast die Meldung übernommen.')).toBeVisible({ timeout: 2000 });
  }).toPass();
  await staff.getByLabel('Beitrag sperren').check();
  await staff.getByRole('button', { name: 'Massnahme treffen' }).click();
  await expect(staff.getByText('Schreib eine Begründung.')).toBeVisible();
  await expectAccessible(staff);
  await staff.getByLabel('Begründung').fill('Der Text gehört Ada Vale.');
  await shot(staff, '92-meldung', true);
  await staff.getByRole('button', { name: 'Massnahme treffen' }).click();
  await expect(staff.getByText('Inhalt gesperrt')).toBeVisible();

  // Wirkt sofort, und der Creator erfährt den Grund.
  expect((await visitor.goto(address))!.status()).toBe(404);
  // Nach dem Link zur Anmeldung ist das die zweite Nachricht.
  await linkFor(owner.email, 2);
  await page.goto('/studio/beitraege');
  await expect(page.getByText('Gesperrt', { exact: true })).toBeVisible();

  await staff.getByRole('button', { name: /^Aufheben/ }).click();
  const dialog = staff.getByRole('dialog');
  await dialog.getByLabel('Begründung').fill('Ada hat zugestimmt.');
  await expectAccessible(staff);
  await dialog.getByRole('button', { name: 'Aufheben' }).click();
  await expect(dialog).toBeHidden();
  await expect(staff.getByText(/Ada hat zugestimmt/)).toBeVisible();
  expect((await visitor.goto(address))!.status()).toBe(200);

  await staff.goto('/admin/massnahmen');
  await expectAccessible(staff);
  await shot(staff, '93-massnahmen');
  await staff.goto('/admin/protokoll');
  await expect(staff.getByText('Der Text gehört Ada Vale.').first()).toBeVisible();
  await expectAccessible(staff);
  await shot(staff, '94-protokoll');
});

test('findet den Inhalt auch über eine eingegebene Adresse', async ({ page }) => {
  await page.goto('/melden');
  await expectAccessible(page);
  await page.getByLabel('Adresse der Seite oder des Beitrags').fill('https://example.com/irgendwo');
  await page.getByRole('button', { name: 'Weiter' }).click();
  await expect(page.getByText('Unter dieser Adresse gibt es bei Ovateo nichts Öffentliches.')).toBeVisible();
});

test('gibt als Admin die eigene Seite frei und kann sie nicht selbst ablehnen', async ({ page }) => {
  const handle = await openArea(page);
  await publishPage(page);
  const owner = await (await page.request.get('/v1/me')).json();
  setRole('admin', owner.email);
  await page.goto(`/admin/creator?suche=${handle}`);
  await page.getByRole('link', { name: new RegExp('@' + handle) }).click();
  await expect(page.getByRole('button', { name: 'Ablehnen' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Freigeben', exact: true }).click();
  await expect(page.getByText('Freigegeben', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText('Freigegeben', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Freigabe zurücknehmen' })).toHaveCount(0);
  await expect(page.getByText(/Darüber entscheidet jemand anderes/)).toHaveCount(0);
});

test('Seite ablehnen, nochmals prüfen, freigeben und das Konto ansehen', async ({
  page,
  browser,
  baseURL,
  isMobile,
}) => {
  test.setTimeout(120_000);
  const handle = await openArea(page);
  await page.getByTestId('cover-file').setInputFiles(PHOTO);
  await page
    .getByRole('dialog', { name: 'Titelbild anpassen' })
    .getByRole('button', { name: 'Speichern' })
    .click({ timeout: 30_000 });
  await expect(page.getByRole('button', { name: 'Titelbild ändern' })).toBeVisible({ timeout: 30_000 });
  await page.getByTestId('avatar-file').setInputFiles(PHOTO);
  await page
    .getByRole('dialog', { name: 'Profilbild anpassen' })
    .getByRole('button', { name: 'Speichern' })
    .click({ timeout: 30_000 });
  await expect(page.getByRole('button', { name: 'Profilbild ändern' })).toBeVisible({ timeout: 30_000 });
  await publishPage(page);
  const owner = await (await page.request.get('/v1/me')).json();

  const staff = await openVisitor(browser, baseURL);
  await openAdmin(staff);
  await staff.goto('/admin/creator');
  await expectAccessible(staff);
  await shot(staff, '95-creator');
  await staff.goto(`/admin/creator?suche=${handle}`);
  const card = staff.getByRole('link', { name: new RegExp('@' + handle) });
  await expect(card).toContainText('Zu prüfen');
  await expect(card).toContainText('Tarif Standard');
  await expectRound(staff, 1);
  const avatar = await card.locator('.face img').getAttribute('src');
  await card.locator('.review-cover img').evaluate((img: HTMLImageElement) => img.decode());
  if (isMobile) {
    await staff.setViewportSize({ width: 320, height: 720 });
    await staff.emulateMedia({ colorScheme: 'dark' });
  }
  await expectAccessible(staff);
  await shot(staff, 'admin-creator-card');
  // Auch beim ersten Seitenaufruf können beide Bilder sofort fehlschlagen.
  await staff.route('**/v1/images/**', (route) => route.abort());
  await staff.reload();
  await expect(card.locator('.review-face')).toHaveText('MV');
  await expect(card.locator('img')).toHaveCount(0);
  await staff.unroute('**/v1/images/**');
  await card.press('Enter');
  await expect(staff.getByRole('heading', { name: 'Sichtung vor der ersten Auszahlung' })).toBeVisible();
  await expect(staff.locator('.review-face img')).toHaveAttribute('src', avatar!);
  if (isMobile) {
    await staff.setViewportSize({ width: 1280, height: 720 });
    await staff.emulateMedia({ colorScheme: 'light' });
  }
  const dialog = staff.getByRole('dialog');
  await expect(async () => {
    await staff.getByRole('button', { name: 'Ablehnen' }).click();
    await expect(dialog).toBeVisible({ timeout: 2000 });
  }).toPass();
  await dialog.getByRole('button', { name: 'Ablehnen' }).click();
  await expect(dialog.getByText('Schreib eine Begründung.')).toBeVisible();
  await expectAccessible(staff);
  await dialog.getByLabel('Begründung').fill('Das Titelbild gehört jemand anderem.');
  await dialog.getByRole('button', { name: 'Ablehnen' }).click();
  await expect(dialog).toBeHidden();
  await expect(staff.getByText('Abgelehnt', { exact: true })).toBeVisible();

  // Der Creator erfährt den Grund und bittet um eine neue Sichtung.
  await linkFor(owner.email, 2);
  await page.goto('/seite?aufgabe=payout_account');
  await expect(page.getByText('Das Titelbild gehört jemand anderem.')).toBeVisible();
  await expectAccessible(page);
  await shot(page, '96-abgelehnt');
  const again = page.getByRole('button', { name: 'Nochmals prüfen lassen' });
  await again.click();
  await expect(again).toBeHidden();

  await staff.reload();
  await expect(staff.getByText('Zu prüfen', { exact: true })).toBeVisible();
  await expect(async () => {
    await staff.getByRole('button', { name: 'Freigeben' }).click({ timeout: 2000 });
    await expect(staff.getByText('Freigegeben', { exact: true })).toBeVisible({ timeout: 2000 });
  }).toPass();
  await expectAccessible(staff);
  await shot(staff, '97-freigegeben', true);

  await staff.getByRole('link', { name: 'Support-Ansicht öffnen' }).click();
  await expect(staff.getByLabel('E-Mail oder Adresse der Seite')).toHaveValue(handle);
  await expect(async () => {
    await staff.getByRole('button', { name: 'Konto ansehen' }).click();
    await expect(staff.getByText('Schreib, warum du das Konto ansiehst.')).toBeVisible({ timeout: 2000 });
  }).toPass();
  await expectAccessible(staff);
  await staff.getByLabel('Grund').fill('Fragt nach einem Beleg.');
  await staff.getByRole('button', { name: 'Konto ansehen' }).click();
  await expect(staff.getByText(/^Nur lesend, offen bis/)).toBeVisible();
  await expect(staff.getByRole('heading', { name: owner.email })).toBeVisible();
  await expect(staff.getByText('Entscheid der Plattform').first()).toBeVisible();
  await expectAccessible(staff);
  await shot(staff, '98-support', true);
  const address = staff.url();
  await staff.getByRole('button', { name: 'Ansicht schliessen' }).click();
  await expect(staff).toHaveURL('/admin/support');
  await staff.goto(address);
  await expect(staff.getByRole('heading', { name: 'Diese Ansicht ist geschlossen' })).toBeVisible();
  await staff.goto('/admin/protokoll');
  await expect(staff.getByText('Konto angesehen').first()).toBeVisible();
});

test('Kennzahlen, Schalter, Gebühren und Hinweise', async ({ page, browser, baseURL }) => {
  test.setTimeout(150_000);
  const handle = await openArea(page);
  await publishPage(page);
  const visitor = await openVisitor(browser, baseURL);
  const admin = await openVisitor(browser, baseURL);
  await openAdmin(admin);

  await admin.goto('/admin/kennzahlen');
  await expect(admin.getByRole('heading', { name: 'Kennzahlen', level: 1 })).toBeVisible();
  await expect(admin.getByText('Seiten online')).toBeVisible();
  await expectAccessible(admin);
  await shot(admin, 'admin-kennzahlen');
  await admin.getByRole('link', { name: '1 Jahr' }).click();
  await expect(admin).toHaveURL('/admin/kennzahlen?tage=365');

  // Nur öffnen, nicht ausschalten: Andere Browser-Tests laufen zur selben Zeit.
  await admin.goto('/admin/plattform');
  await expectAccessible(admin);
  await shot(admin, 'admin-schalter');
  const toggle = admin.getByRole('switch', { name: /^Neue Creator/ });
  await expect(toggle).toBeChecked();
  await toggle.click();
  const dialog = admin.getByRole('dialog', { name: 'Neue Creator ausschalten?' });
  await expect(dialog).toBeVisible();
  await expectAccessible(admin);
  await dialog.getByRole('button', { name: 'Abbrechen' }).click();
  await expect(toggle).toBeChecked();

  await admin.getByRole('link', { name: 'Gebühren', exact: true }).click();
  await expect(admin.getByRole('button', { name: 'Trinkgeld, Standard: 0%, ändern' })).toBeVisible();
  await expectAccessible(admin);
  await shot(admin, 'admin-gebuehren');
  await admin.goto(`/admin/creator?stand=alle&suche=${handle}`);
  await expect(admin.locator('.review-face')).toHaveText('MV');
  await admin.getByRole('link', { name: new RegExp(handle) }).click();
  await admin.getByRole('link', { name: 'Eigene Gebühr festlegen' }).click();
  await expect(admin).toHaveURL(/creator=/);
  const id = new URL(admin.url()).searchParams.get('creator');
  await admin.getByRole('button', { name: 'Hinzufügen' }).click();
  await admin.getByLabel('Gebühr in Prozent').fill('200');
  await admin.getByRole('button', { name: 'Speichern' }).click();
  await expect(admin.getByText('Gib eine Zahl von 0 bis 100 ein')).toBeVisible();
  await expectAccessible(admin);
  await admin.getByLabel('Gebühr in Prozent').fill('3,5');
  await admin.getByRole('button', { name: 'Speichern' }).click();
  const exception = admin
    .getByRole('listitem')
    .filter({ has: admin.locator(`a[href="/admin/creator/${id}"]`), hasText: '3.5%' });
  await expect(exception).toBeVisible();
  await exception.getByRole('button', { name: /^Beenden/ }).click();
  await expect(exception).toHaveCount(0);

  await admin.goto('/admin/plattform/hinweise');
  await admin.getByRole('button', { name: 'Hinweis schreiben' }).click();
  await admin.getByRole('button', { name: 'Veröffentlichen' }).click();
  await expect(admin.getByText('Hier fehlt der Text.')).toHaveCount(2);
  await expectAccessible(admin);
  const text = `Wartung ${handle}`;
  await admin.getByLabel('Text auf Deutsch').fill(text);
  await admin.getByLabel('Text auf Englisch').fill(`Maintenance ${handle}`);
  await admin.getByLabel('Art').selectOption('Warnung');
  await shot(admin, 'admin-hinweis-schreiben');
  await admin.getByRole('button', { name: 'Veröffentlichen' }).click();
  const row = admin.getByRole('listitem').filter({ hasText: text });
  await expect(row.getByText('Sichtbar')).toBeVisible();
  await visitor.goto('/');
  await expect(visitor.getByRole('complementary', { name: 'Hinweise von Ovateo' })).toContainText(text);
  await expectAccessible(visitor);
  // Über einem laufenden Stream hat der Hinweis nichts verloren.
  await visitor.goto('/stream-alerts');
  await expect(visitor.locator('.system-messages')).toBeHidden();
  await page.goto('/studio');
  await expect(page.getByText(text)).toBeVisible();
  await shot(page, 'admin-hinweis-studio');
  await admin.reload();
  await shot(admin, 'admin-hinweise');
  await row.getByRole('button', { name: /^Beenden/ }).click();
  await expect(row.getByText('Beendet')).toBeVisible();
  await visitor.reload();
  await expect(visitor.getByText(text)).toHaveCount(0);

  await admin.goto('/admin/protokoll');
  await expect(admin.getByText('Hinweis beendet').first()).toBeVisible();
  await expect(admin.getByText('Mitgliedschaft, Standard: 3.5%').first()).toBeVisible();

  await admin.setViewportSize({ width: 360, height: 760 });
  await admin.getByRole('button', { name: 'Mehr' }).click();
  await admin.getByRole('dialog').getByRole('link', { name: 'Kennzahlen' }).click();
  await expect(admin.getByRole('heading', { name: 'Kennzahlen', level: 1 })).toBeVisible();
  await expect(admin.getByRole('dialog')).toHaveCount(0);
});

/** Uploads direkt über die API. */
const mediaApi = (page: Page) => async (path: string, data?: object) => {
  const csrf = (await page.context().cookies()).find((cookie) => cookie.name === 'csrf')!.value;
  const headers = { 'x-csrf-token': decodeURIComponent(csrf) };
  const response = await page.request.post(`/v1/media${path}`, { headers, data });
  expect(response.ok(), await response.text()).toBe(true);
  return response.json();
};

test('Uploads ansehen, freigeben und sperren', async ({ page, browser, baseURL }) => {
  test.setTimeout(240_000);
  await openArea(page);
  const name = `bild-${Date.now()}-${test.info().project.name}.png`;
  // Direkt über die API: Die Oberfläche zum Hochladen prüft area.spec.ts.
  const { buffer } = await portrait(page);
  const send = mediaApi(page);
  const upload = await send('', {
    kind: 'image',
    purpose: 'content',
    file_name: name,
    mime_type: 'image/png',
    size_bytes: buffer.length,
  });
  await page.request.put(upload.upload_url, { headers: upload.headers, data: buffer });
  await send(`/${upload.media_id}/complete`);
  const movie = readFileSync(film('film.mp4', 4));
  const filmName = name.replace('bild', 'film').replace('png', 'mp4');
  const video = await send('', {
    kind: 'video',
    purpose: 'content',
    file_name: filmName,
    mime_type: 'video/mp4',
    size_bytes: movie.length,
  });
  await page.request.put(video.upload_url, { headers: video.headers, data: movie });
  await send(`/${video.media_id}/complete`);
  const admin = await openVisitor(browser, baseURL);
  await openAdmin(admin);
  // Andere Tests laden zur selben Zeit hoch; gesucht wird darum über alle Seiten.
  const find = async (file: string) => {
    const card = admin.getByRole('listitem').filter({ hasText: file });
    await expect(async () => {
      await admin.goto('/admin/uploads');
      while (!(await card.count()) && (await admin.getByRole('link', { name: 'Weitere' }).count())) {
        const url = admin.url();
        await admin.getByRole('link', { name: 'Weitere' }).click();
        await expect(admin).not.toHaveURL(url);
      }
      await expect(card).toBeVisible({ timeout: 1000 });
    }).toPass({ timeout: 90_000, intervals: [2000] });
    return card;
  };
  // Die erfundene IP-Adresse gilt nur der API. Beim Bucket löste sie eine Rückfrage des Browsers (CORS) aus.
  await admin.route('**/videos/**', (route) => {
    const { 'x-forwarded-for': _, ...headers } = route.request().headers();
    return route.continue({ headers });
  });
  const movieCard = await find(filmName);
  const play = movieCard.getByRole('button', { name: /^Abspielen/ });
  await clickUntil(play, () =>
    expect
      .poll(() => movieCard.locator('video').evaluate((v: HTMLVideoElement) => v.currentTime), {
        timeout: 3000,
      })
      .toBeGreaterThan(0.5),
  );
  await expect(movieCard.getByRole('button', { name: 'Vollbild' })).toBeInViewport({ ratio: 1 });
  await shot(admin, 'admin-uploads-video');
  await movieCard.getByRole('button', { name: /^In Ordnung/ }).click();
  await expect(movieCard).toHaveCount(0);

  const card = await find(name);
  await card.scrollIntoViewIfNeeded();
  await expect(card.getByRole('img')).toHaveJSProperty('complete', true);
  await expect(card.getByText('Kein Virus')).toBeVisible();
  await expect(card.getByText('Nicht als verboten bekannt')).toBeVisible();
  await expectAccessible(admin);
  await shot(admin, 'admin-uploads');
  await card.getByRole('button', { name: /^Sperren/ }).click();
  await admin.getByRole('dialog').getByRole('button', { name: 'Sperren' }).click();
  await expect(admin.getByText('Schreib eine Begründung.')).toBeVisible();
  await expectAccessible(admin);
  await admin.getByLabel('Begründung').fill('Verletzt ein Urheberrecht');
  await shot(admin, 'admin-upload-sperren');
  await admin.getByRole('dialog').getByRole('button', { name: 'Sperren' }).click();
  await expect(admin.getByRole('dialog')).toHaveCount(0);
  await expect(card).toHaveCount(0);
  await admin.goto('/admin/uploads?stand=gesperrt');
  await expect(card.getByText('Nicht mehr sichtbar')).toBeVisible();
});

test('Rückbuchung sehen und eine Zahlung erstatten', async ({ page, browser, baseURL }) => {
  test.setTimeout(120_000);
  const handle = await openArea(page);
  await publishPage(page);
  const fan = `Lea ${handle}`;
  await chargeback(await payingFan(handle, fan, { months: 1 }));
  await payPlan(handle, 'business');
  const admin = await openVisitor(browser, baseURL);
  await openAdmin(admin);
  await admin.goto('/admin/zahlungen');
  const row = admin.getByRole('listitem').filter({ hasText: fan });
  await expect(row).toHaveCount(1);
  await expect(row).toContainText('Rückbuchung, Antwort nötig');
  await expect(row).toContainText('Antworten bis');
  await expect(row.getByRole('link', { name: /^Bei Stripe antworten/ })).toHaveAttribute(
    'href',
    /^https:\/\/dashboard\.stripe\.com\//,
  );
  await expect(row.getByRole('button')).toHaveCount(0);
  await expectAccessible(admin);
  await shot(admin, 'admin-zahlungen');
  await admin.getByRole('link', { name: 'Verdacht' }).click();
  await expect(row.getByText('Hohes Risiko')).toBeVisible();

  await admin.getByRole('link', { name: 'Alle', exact: true }).click();
  await expect(row).toHaveCount(2);
  // Den Tarif bezahlt der Creator selbst. Er steht dabei, ist gekennzeichnet und lässt sich nur bei Stripe erstatten.
  const plan = admin.getByRole('listitem').filter({ hasText: 'Tarif Business' }).first();
  await expect(plan).toContainText('149');
  await expect(plan).toContainText('an aera');
  await expect(plan.getByRole('button')).toHaveCount(0);
  await expectAccessible(admin);
  await shot(admin, 'admin-zahlungen-alle');
  await row.getByRole('button', { name: /^Erstatten/ }).click();
  const dialog = admin.getByRole('dialog', { name: 'Zahlung erstatten' });
  await dialog.getByLabel('Betrag').fill('3');
  await dialog.getByLabel('Grund').selectOption('Doppelt bezahlt');
  await expectAccessible(admin);
  await shot(admin, 'admin-erstatten');
  await dialog.getByRole('button', { name: /3 erstatten$/ }).click();
  await expect(admin.getByText(/^Erstattung ausgelöst/)).toBeVisible();
  await expect(row.filter({ hasText: 'Erstattung läuft' })).toHaveCount(1);
  await admin.goto('/admin/protokoll');
  await expect(admin.getByText('Zahlung erstattet').first()).toBeVisible();
});

test('Automatische Prüfung sperrt Viren und verbotene Bilder', async ({ page, browser, baseURL }) => {
  test.setTimeout(120_000);
  await openArea(page);
  const send = mediaApi(page);
  const suffix = `${Date.now()}-${test.info().project.name}`;
  const { buffer } = await portrait(page);
  const cases = [
    { kind: 'file', name: `virus-${suffix}.zip`, type: 'application/zip', body: Buffer.from('EICAR') },
    {
      kind: 'image',
      name: `bild-${suffix}.png`,
      type: 'image/png',
      body: Buffer.concat([buffer, Buffer.from('SHIELD')]),
    },
  ];
  for (const { kind, name: file_name, type: mime_type, body } of cases) {
    const input = { kind, purpose: 'content', file_name, mime_type, size_bytes: body.length };
    const upload = await send('', input);
    await page.request.put(upload.upload_url, { headers: upload.headers, data: body });
    expect(await send(`/${upload.media_id}/complete`)).toMatchObject({ status: 'processing' });
    await expect
      .poll(async () => (await (await page.request.get(`/v1/media/${upload.media_id}`)).json()).status)
      .toBe('blocked');
  }
  const admin = await openVisitor(browser, baseURL);
  await openAdmin(admin);
  await admin.goto('/admin/uploads?stand=gesperrt');
  const card = (item: (typeof cases)[number]) => admin.getByRole('listitem').filter({ hasText: item.name });
  await expect(card(cases[0]!).getByText('Virus gefunden')).toBeVisible();
  await expect(card(cases[1]!).getByText('Verbotener Inhalt erkannt')).toBeVisible();
  await expect(card(cases[1]!).getByRole('img')).toHaveCount(0);
  await expectAccessible(admin);
  await shot(admin, 'admin-uploads-treffer');
  await admin.goto('/admin/massnahmen');
  await expect(admin.getByText(cases[0]!.name).first()).toBeVisible();
  await admin.goto('/admin/protokoll');
  await expect(admin.getByText('Automatisch gesperrt').first()).toBeVisible();
});

test('Zustand des Servers ansehen', async ({ page }) => {
  await openAdmin(page);
  const ago = (hours: number) => new Date(Date.now() - hours * 3600_000).toISOString();
  const service = {
    running: true,
    healthy: null,
    restarts: 0,
    started_at: ago(5),
    cpu_percent: 2,
    memory: 310e6,
  };
  const report: ServerReport = {
    version: 1,
    at: ago(0),
    host: {
      started_at: ago(24 * 40),
      cpus: 8,
      cpu_percent: 12.4,
      memory_total: 16.4e9,
      memory_used: 5.1e9,
      disk_total: 250e9,
      disk_used: 147e9,
      disk_free: 103e9,
    },
    usage: [
      { name: 'images', bytes: 61e9 },
      { name: 'backups', bytes: 22.4e9 },
      { name: 'media', bytes: 1.9e9 },
      { name: 'database', bytes: 64e6 },
    ],
    services: [
      { ...service, name: 'api', healthy: true },
      { ...service, name: 'worker', restarts: 2 },
      { ...service, name: 'web', running: false, started_at: null, cpu_percent: null, memory: null },
    ],
    backup: { at: ago(9), ok: true, media: true },
    cron: { at: ago(8), ok: true },
    release: { at: ago(5), commit: 'ba9deb5' },
    certificate_expires_at: ago(-24 * 60),
    errors: [
      {
        at: ago(2),
        service: 'worker',
        text: 'email MailError: Auftrag gescheitert: ‹E-Mail› abgelehnt',
        count: 3,
      },
    ],
    history: Array.from({ length: 24 }, (_, i) => ({
      at: ago(23 - i),
      cpu_percent: 8 + ((i * 7) % 30),
      memory_percent: 31,
      disk_percent: 58,
    })),
  };
  // Beide Browser schreiben dieselbe Datei; erst fertig bekommt sie ihren Namen.
  const draft = `${REPORT_FILE}-${randomUUID()}`;
  await writeFile(draft, JSON.stringify(report));
  await rename(draft, REPORT_FILE);
  await page.goto('/admin/server');
  await expect(page.getByRole('heading', { name: 'Server', level: 1 })).toBeVisible();
  await expect(page.getByText('Mindestens ein Dienst läuft nicht')).toBeVisible();
  // Der Worker der Tests läuft wirklich.
  await expect(page.getByText('Der Worker läuft nicht')).toBeHidden();
  await expect(page.getByText('von 250 GB')).toBeVisible();
  await expect(page.getByRole('listitem').filter({ hasText: 'Website' })).toContainText('Läuft nicht');
  await expect(page.getByRole('row', { name: /^Bilder/ })).toBeVisible();
  await page.getByRole('button', { name: 'Platte' }).click();
  await expect(page.getByRole('group', { name: 'Platte je Stunde' })).toBeVisible();
  await expectAccessible(page);
  await shot(page, 'admin-server');
});

test('Konten verwalten: anlegen, ändern, Rechte, sperren und löschen', async ({ page, browser, baseURL }) => {
  test.setTimeout(180_000);
  const handle = await openArea(page);
  await page.getByTestId('avatar-file').setInputFiles(await portrait(page));
  await page
    .getByRole('dialog', { name: 'Profilbild anpassen' })
    .getByRole('button', { name: 'Speichern' })
    .click({ timeout: 30_000 });
  await expect(page.getByRole('button', { name: 'Profilbild ändern' })).toBeVisible({ timeout: 30_000 });
  await publishPage(page);
  const owner = await (await page.request.get('/v1/me')).json();
  const staff = await openVisitor(browser, baseURL);
  await openAdmin(staff);
  const status = staff.getByRole('main').getByRole('status');
  const dialog = staff.getByRole('dialog');

  await staff.goto('/admin/konten');
  await expect(staff.getByText(/^\d+ Konten$/)).toBeVisible();
  await expectAccessible(staff);
  await shot(staff, 'admin-konten');

  // Anlegen. Die Person meldet sich mit ihrer Adresse an.
  const email = newEmail();
  await clickUntil(staff.getByRole('button', { name: 'Konto anlegen' }), () =>
    expect(dialog).toBeVisible({ timeout: 2000 }),
  );
  await dialog.getByRole('button', { name: 'Anlegen' }).click();
  await expect(dialog.getByText('Diese E-Mail-Adresse stimmt noch nicht.')).toBeVisible();
  await dialog.getByLabel('E-Mail', { exact: true }).fill(email);
  await dialog.getByLabel('Name').fill('Nora Test');
  await expectAccessible(staff);
  await shot(staff, 'admin-konto-anlegen');
  await dialog.getByRole('button', { name: 'Anlegen' }).click();
  await expect(staff.getByRole('heading', { name: 'Nora Test', level: 1 })).toBeVisible();
  await expect(staff.getByText('Rechte gibt es erst')).toBeVisible();
  const address = staff.url();
  expect(await linkFor(email)).toContain('/anmelden');
  const nora = await openVisitor(browser, baseURL);
  await signIn(nora, email, 2);
  await expect(nora).toHaveURL('/uebersicht');

  // Rechte vergeben, ändern und wieder nehmen.
  await staff.goto(address);
  const rights = staff.getByRole('group', { name: 'Rechte' });
  await rights.getByLabel('Moderation').check();
  await staff.setViewportSize(page.viewportSize()!);
  const [details, permissions] = await staff
    .locator('.account-detail > .case')
    .evaluateAll((columns) => columns.map((column) => column.getBoundingClientRect().toJSON()));
  if (staff.viewportSize()!.width > 1120) {
    expect(permissions.left - details.right).toBeGreaterThanOrEqual(20);
  } else {
    expect(permissions.top - details.bottom).toBeGreaterThanOrEqual(20);
  }
  await expectAccessible(staff);
  await shot(staff, 'admin-konto', true);
  await staff.getByRole('button', { name: 'Rechte speichern' }).click();
  await expect(status).toHaveText('Dieses Konto gehört jetzt zur Moderation.');
  await expect(staff.getByText('Zum Sperren oder Löschen musst du zuerst')).toBeVisible();
  expect(await linkFor(email, 3)).toContain('/admin');
  await nora.goto('/admin');
  await expect(nora.getByRole('heading', { name: 'Zuerst ein zweiter Faktor' })).toBeVisible();
  await rights.getByLabel('Keine').check();
  await staff.getByRole('button', { name: 'Rechte speichern' }).click();
  await expect(status).toHaveText('Dieses Konto hat keine Rechte mehr.');
  expect((await nora.goto('/admin'))!.status()).toBe(404);

  // Ändern
  await staff.getByLabel('Name').fill('Nora Vale');
  await staff.getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(status).toHaveText('Gespeichert');
  await shot(staff, 'admin-konto-gespeichert');
  await expect(staff.getByRole('heading', { name: 'Nora Vale', level: 1 })).toBeVisible();

  // Löschen planen und zurücknehmen. Die Person kann das nicht selbst.
  await staff.getByRole('button', { name: 'Konto löschen …' }).click();
  await dialog.getByLabel('In der nächsten Nacht').check();
  await dialog.getByLabel('Begründung').fill('Wunsch per Post');
  await expectAccessible(staff);
  await shot(staff, 'admin-konto-loeschen');
  await dialog.getByRole('button', { name: 'Löschung planen' }).click();
  await expect(status).toHaveText('Löschung geplant');
  await expect(status).toBeInViewport();
  await expect(staff.getByText('Wird gelöscht')).toBeVisible();
  await expectAccessible(staff);
  await shot(staff, 'admin-konto-geplant');
  await nora.goto('/konto/datenschutz');
  await expect(nora.getByText('Das Team von Ovateo hat die Löschung veranlasst.')).toBeVisible();
  await expect(nora.getByRole('button', { name: 'Konto behalten' })).toHaveCount(0);
  await expectAccessible(nora);
  await staff.getByRole('button', { name: 'Löschung zurücknehmen' }).click();
  await expect(status).toHaveText('Das Konto bleibt');

  // Einen Creator suchen und samt Seite sperren.
  await staff.goto('/admin/konten');
  await staff.getByRole('searchbox').fill(handle);
  await staff.getByRole('searchbox').press('Enter');
  await expect(staff.getByText('Ein Konto', { exact: true })).toBeVisible();
  await expectRound(staff, 1);
  await shot(staff, 'admin-konten-avatar');
  await staff.getByRole('link', { name: new RegExp(owner.email) }).click();
  await expectRound(staff, 1);
  await clickUntil(staff.getByRole('button', { name: 'Sperren', exact: true }), () =>
    expect(dialog).toBeVisible({ timeout: 2000 }),
  );
  await dialog.getByRole('button', { name: 'Sperren' }).click();
  await expect(dialog.getByText('Schreib eine Begründung.')).toBeVisible();
  await dialog.getByLabel('Begründung').fill('Betrug mit Karten');
  await dialog.getByRole('button', { name: 'Sperren' }).click();
  await expect(status).toHaveText('Konto gesperrt');
  // Die Meldung kommt vor dem neuen Stand. Erst mit ihm wechselt der Knopf die Farbe.
  await expect(staff.getByRole('button', { name: 'Freischalten', exact: true })).toBeVisible();
  await expectAccessible(staff);
  await shot(staff, 'admin-konto-gesperrt', true);
  const visitor = await openVisitor(browser, baseURL);
  expect((await visitor.goto(`/c/${handle}`))!.status()).toBe(404);
  await page.goto('/studio');
  await expect(page).toHaveURL(/anmelden/);

  await staff.getByRole('button', { name: 'Freischalten', exact: true }).click();
  await expect(dialog.getByRole('switch')).toBeChecked();
  await dialog.getByLabel('Begründung').fill('War ein Irrtum');
  await expectAccessible(staff);
  await dialog.getByRole('button', { name: 'Freischalten', exact: true }).click();
  await expect(status).toHaveText('Konto freigeschaltet');
  expect((await visitor.goto(`/c/${handle}`))!.status()).toBe(200);

  await staff.goto('/admin/protokoll');
  await expect(staff.getByText('Rechte vergeben').first()).toBeVisible();
  await expectAccessible(staff);
  await shot(staff, 'admin-konten-protokoll');
});

test('begleitet einen freiwillig angemeldeten Creator und löscht beim Widerruf auch die Notizen', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(120_000);
  const { handle, home, slug } = await openShop(page);
  await page.goto('/studio');
  await page.getByRole('link', { name: 'Teilnahme ansehen' }).click();
  await expect(page).toHaveURL('/studio/pilot');
  await expect(page.getByText(/Übung mit Testkonto/)).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('checkbox', { name: /Ich möchte teilnehmen/ }).check();
  await page.getByRole('button', { name: 'Freiwillig anmelden' }).click();
  await expect(page.getByText(/Deine Anmeldung liegt uns vor/)).toBeVisible();
  const staff = await openVisitor(browser, baseURL);
  await staff.setViewportSize(page.viewportSize()!);
  try {
    await openAdmin(staff);
    await staff.goto('/admin/pilot');
    const applicant = staff.getByRole('listitem').filter({ hasText: '@' + handle });
    await applicant.getByRole('link', { name: 'Anmeldung prüfen' }).click();
    await staff.getByRole('checkbox', { name: /Ich habe die Einwilligung/ }).check();
    await staff.getByRole('checkbox', { name: /Ich habe geprüft/ }).check();
    await staff.getByRole('button', { name: 'Aufnehmen', exact: true }).click();
    const item = staff.getByRole('article').filter({ hasText: '@' + handle });
    await expect(item).toBeVisible();
    await expectAccessible(staff);
    await item.getByRole('button', { name: 'Gespräch erfassen' }).click();
    const modal = staff.getByRole('dialog');
    await modal.getByLabel('Gesprächsnotiz').fill('Seite gemeinsam angesehen.');
    await modal.getByLabel('Hindernis').fill('Erster Kauf noch offen');
    await expect(modal.getByLabel('Bestätigter Eingang der Auszahlung')).toHaveCount(0);
    await expectAccessible(staff);
    await modal.getByRole('button', { name: 'Speichern' }).click();
    await expect(item.getByText(/Erster Kauf noch offen/)).toBeVisible();
    await item.getByText(/Details und Gespräche/).click();
    await expect(item.getByText('Seite gemeinsam angesehen.')).toBeVisible();

    // Ein Testkauf schaltet den Beitrag frei. Den Geldeingang bestätigt die Person separat.
    const fan = await visitor(page);
    try {
      await fan.page.goto(home + '/beitrag/' + slug);
      const checkout = await openCheckout(fan.page, 'Freischalten');
      await checkout.getByLabel('E-Mail').fill(newEmail());
      await checkout.getByLabel('Ich bin mindestens 16 Jahre alt.').check();
      await checkout.getByLabel(/Ich möchte sofort Zugang/).check();
      await checkout.getByRole('button', { name: 'Weiter zur Zahlung' }).click();
      await checkout.getByRole('button', { name: 'CHF 4.50 bezahlen' }).click();
      await expect(checkout.getByRole('heading', { name: 'Freigeschaltet' })).toBeVisible({ timeout: 5000 });
    } finally {
      await fan.context.close();
    }
    await staff.reload();
    const stages = item.locator('.pilot-stages > div');
    await expect(stages.nth(0)).toHaveAttribute('data-achieved', 'true');
    await expect(stages.nth(1)).toHaveAttribute('data-achieved', 'true');
    await expect(stages.nth(2)).toHaveAttribute('data-achieved', 'false');
    await item.getByRole('button', { name: 'Gespräch erfassen' }).click();
    await modal.getByLabel('Gesprächsnotiz').fill('Gutschrift im Testgespräch bestätigt.');
    await modal.getByLabel('Hindernis').fill('');
    const receipt = modal.getByLabel('Bestätigter Eingang der Auszahlung');
    await expect(receipt).toHaveValue('');
    await receipt.fill((await receipt.getAttribute('max'))!);
    await modal.getByRole('button', { name: 'Speichern' }).click();
    await expect(stages.nth(2)).toHaveAttribute('data-achieved', 'true');
    await expect(item.getByText(/Details und Gespräche · 2/)).toBeVisible();
    await page.reload();
    await expect(page.getByText(/Du bist in der Gruppe/)).toBeVisible();
    await page.getByRole('button', { name: 'Einwilligung widerrufen' }).click();
    await page.getByRole('button', { name: 'Widerrufen und löschen' }).click();
    await expect(page.getByRole('button', { name: 'Freiwillig anmelden' })).toBeVisible();
    await staff.goto('/admin/pilot');
    await expect(staff.getByRole('heading', { name: /Belegte Plätze/ })).toBeVisible();
    await expect(item).toHaveCount(0);
  } finally {
    await staff.context().close();
  }
});
