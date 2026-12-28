import { TOTP } from 'otpauth';
import type { Page } from '@playwright/test';
import {
  addAuthenticator,
  clickUntil,
  expect,
  expectAccessible,
  linkFor,
  newEmail,
  openSection,
  requestLink,
  shot,
  signIn,
  test,
} from './helpers';

test('meldet per E-Mail-Link an und führt zum gewünschten Ziel', async ({ page }) => {
  const email = newEmail();
  const problems: string[] = [];
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
  page.on('pageerror', (e) => problems.push(e.message));

  await page.goto('/konto');
  await expect(page).toHaveURL('/anmelden?weiter=%2Fkonto');
  await expectAccessible(page);
  await requestLink(page, email);
  await expectAccessible(page);
  const link = await linkFor(email);

  await page.goto(link);
  await expect(page).toHaveURL('/konto');
  await openSection(page, 'Profil');
  await expect(page.getByText(email)).toBeVisible();
  await expectAccessible(page);
  expect(problems).toEqual([]);
});

test('verliert die Adresse nicht, wenn jemand schneller ist als die Skripte', async ({ page }) => {
  await page.route('**/_next/static/**/*.js', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.continue();
  });
  await page.goto('/anmelden?weiter=/konto/sicherheit', { waitUntil: 'commit' });
  const email = newEmail();
  await page.getByLabel('E-Mail').fill(email);
  await page.getByRole('button', { name: 'Link schicken' }).click();
  await expect(page.getByRole('heading', { name: 'Schau in dein Postfach' })).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.getByText(email)).toBeVisible();
  expect(new URL(await linkFor(email)).searchParams.get('weiter')).toBe('/konto/sicherheit');
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test('verlangt auf fremden Geräten einen Klick und nimmt den Link nur einmal', async ({ page, browser }) => {
  const email = newEmail();
  await page.goto('/registrieren');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('In fünf Minuten steht deine Seite');
  await requestLink(page, email);
  const link = await linkFor(email);

  const other = await (await browser.newContext({ locale: 'de-CH' })).newPage();
  await other.goto(link);
  await expect(other).toHaveURL(/^[^#]*$/);
  await expectAccessible(other);
  await other.getByRole('button', { name: 'Jetzt anmelden' }).click();
  await expect(other).toHaveURL('/start');

  await page.goto(link);
  await expect(page.getByRole('heading', { name: 'Dieser Link geht nicht mehr' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Neuen Link anfordern' })).toBeVisible();
});

test('meldet mit einem Passkey an und entfernt ihn wieder', async ({ page }) => {
  await addAuthenticator(page);
  const email = newEmail();
  await signIn(page, email);
  await expect(page).toHaveURL('/uebersicht');
  await openSection(page, 'Zweiter Faktor');
  await page.getByRole('button', { name: 'Passkey hinzufügen' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Passkey hinzugefügt' })).toBeVisible();
  await expect(page.getByText('Dein Konto ist mit einem zweiten Faktor geschützt.')).toBeVisible();

  await page.getByRole('button', { name: 'Abmelden', exact: true }).first().click();
  await expect(page).toHaveURL('/anmelden');
  await clickUntil(page.getByRole('button', { name: 'Mit Passkey anmelden' }), () =>
    expect(page).toHaveURL('/uebersicht', { timeout: 2000 }),
  );
  await openSection(page, 'Profil');
  await expect(page.getByText(email)).toBeVisible();

  await openSection(page, 'Zweiter Faktor');
  await page.getByRole('button', { name: /entfernen$/ }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Abbrechen' })).toBeFocused();
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Entfernen', exact: true }).last().click();
  await expect(page.getByText('Du hast noch keinen Passkey.')).toBeVisible();
});

test('richtet die Authenticator-App ein und fragt danach bei jeder Anmeldung', async ({ page }) => {
  const email = newEmail();
  const signOut = () =>
    clickUntil(page.getByRole('button', { name: 'Abmelden', exact: true }).first(), () =>
      expect(page).toHaveURL('/anmelden', { timeout: 2000 }),
    );
  await signIn(page, email);
  await openSection(page, 'Zweiter Faktor');
  await clickUntil(page.getByRole('button', { name: 'App einrichten' }), () =>
    expect(page.getByRole('img', { name: 'QR-Code' })).toBeVisible({ timeout: 2000 }),
  );
  await expectAccessible(page);
  const secret = (await page.locator('.key').innerText()).replaceAll(' ', '');
  const recovery = await page.locator('.codes li').allInnerTexts();
  expect(recovery).toHaveLength(10);
  // Der Code des nächsten Zeitfensters bleibt für die Anmeldung übrig, weil jeder nur einmal zählt.
  const code = (offset: number) => new TOTP({ secret }).generate({ timestamp: Date.now() + offset * 30_000 });
  await page.getByLabel('Code aus der App').fill('000000');
  await page.getByRole('button', { name: 'App aktivieren' }).click();
  await expect(page.getByText('Der Code stimmt nicht.')).toBeVisible();
  await page.getByLabel('Code aus der App').fill(code(0));
  await page.getByRole('button', { name: 'App aktivieren' }).click();
  await expect(page.getByRole('button', { name: 'Auf neues Gerät umziehen' })).toBeVisible();

  await signOut();
  await signIn(page, email, 2);
  await expect(page.getByRole('heading', { name: 'Bist du es wirklich?' })).toBeVisible();
  await expectAccessible(page);
  await page.goto('/konto');
  await expect(page).toHaveURL(/\/anmelden\/bestaetigen/);
  await page.getByLabel('Code').fill(code(1));
  await page.getByRole('button', { name: 'Bestätigen', exact: true }).click();
  await expect(page).toHaveURL('/konto');

  await signOut();
  await signIn(page, email, 3);
  const field = page.getByLabel('Wiederherstellungscode');
  await clickUntil(page.getByRole('button', { name: 'Wiederherstellungscode verwenden' }), () =>
    expect(field).toBeVisible({ timeout: 2000 }),
  );
  await field.fill(recovery[0]!);
  await page.getByRole('button', { name: 'Bestätigen', exact: true }).click();
  await expect(page).toHaveURL('/uebersicht');
});

test('speichert das Profil und wechselt die Sprache', async ({ page }) => {
  await signIn(page, newEmail());
  await openSection(page, 'Profil');
  await page.getByLabel('Name').fill('Mira Vale');
  await page.getByLabel('Sprache').selectOption('en');
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Your account');
  await page.reload();
  await expect(page.getByLabel('Name')).toHaveValue('Mira Vale');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
});

test('zeigt im Konto immer nur den gewählten Bereich', async ({ page, isMobile }) => {
  await page.goto('/konto/geraete');
  await expect(page).toHaveURL('/anmelden?weiter=%2Fkonto%2Fgeraete');
  await signIn(page, newEmail());
  await expect(page).toHaveURL('/uebersicht');
  await page.goto('/konto');
  const heading = (name: string) => page.getByRole('heading', { level: 2, name });
  const list = page.getByRole('navigation', { name: 'Dein Konto' });
  await expect(heading('Profil')).toBeVisible({ visible: !isMobile });
  await expect(page.getByRole('link', { name: 'Dein Konto', exact: true })).toBeHidden();
  await expectAccessible(page);
  await shot(page, '70-konto');

  await openSection(page, 'Profil');
  await expect(page).toHaveURL('/konto/profil');
  await page.getByLabel('Name').fill('Noch nicht gespeichert');
  const height = (label: string) => page.getByLabel(label).evaluate((el: HTMLElement) => el.offsetHeight);
  expect(await height('Sprache')).toBe(await height('Name'));
  await shot(page, '71-profil');

  for (const [name, path] of [
    ['Darstellung', 'darstellung'],
    ['Zweiter Faktor', 'sicherheit'],
    ['Angemeldete Geräte', 'geraete'],
    ['Zahlungsarten', 'zahlungsarten'],
    ['Datenschutz', 'datenschutz'],
    ['Deine Seite', 'seite'],
  ] as const) {
    await openSection(page, name);
    await expect(page).toHaveURL(`/konto/${path}`);
    await expect(page.getByRole('heading', { level: 2 })).toHaveCount(1);
    if (isMobile) await expect(heading(name)).toBeFocused();
    else await expect(list.getByRole('link', { name })).toHaveAttribute('aria-current', 'page');
    await expectAccessible(page);
    await shot(page, `72-${path}`);
  }

  // Zurück im Browser führt zum vorigen Bereich, und Eingaben bleiben beim Wechsel stehen.
  await page.goBack();
  if (isMobile) await expect(list.getByRole('link', { name: 'Deine Seite' })).toBeFocused();
  else await expect(heading('Datenschutz')).toBeVisible();
  await openSection(page, 'Profil');
  await expect(page.getByLabel('Name')).toHaveValue('Noch nicht gespeichert');

  expect((await page.goto('/konto/gibt-es-nicht'))?.status()).toBe(404);
});

test('meldet ein anderes Gerät ab', async ({ page, browser }) => {
  const email = newEmail();
  await signIn(page, email);
  await expect(page).toHaveURL('/uebersicht');
  const other = await (await browser.newContext({ locale: 'de-CH' })).newPage();
  await signIn(other, email, 2);
  await expect(other).toHaveURL('/uebersicht');
  await openSection(other, 'Angemeldete Geräte');
  const logos = other.locator('.session-icon .session-browser');
  await expect(logos).toHaveCount(2);
  for (const logo of await logos.all()) {
    await expect(logo).toHaveAttribute('src', '/devices/chrome.png');
    await logo.evaluate((img: HTMLImageElement) => img.decode());
  }
  await other.getByRole('button', { name: /^Chrome.* abmelden$/ }).click();
  await expect(other.getByRole('status').filter({ hasText: 'Gerät abgemeldet' })).toBeVisible();
  await page.goto('/konto');
  await expect(page).toHaveURL(/\/anmelden/);
});

test('erklärt Fehler verständlich', async ({ page }) => {
  await page.goto('/anmelden?fehler=abgebrochen');
  await expect(page.getByText('Du hast die Anmeldung abgebrochen.')).toBeVisible();
  await page.getByLabel('E-Mail').fill('kein-at');
  await page.getByRole('button', { name: 'Link schicken' }).click();
  await expect(page.getByText('Gib eine gültige E-Mail-Adresse ein.')).toBeVisible();
  await expect(page.getByLabel('E-Mail')).toBeFocused();
  await expectAccessible(page);
  const response = await page.goto('/gibt-es-nicht');
  expect(response?.status()).toBe(404);
});

test.describe('im dunklen Modus', () => {
  test.use({ colorScheme: 'dark' });
  test('bleiben alle Kontraste lesbar', async ({ page }) => {
    await page.goto('/anmelden?fehler=anbieter');
    await expectAccessible(page);
    await signIn(page, newEmail());
    await expect(page).toHaveURL('/uebersicht');
    await expectAccessible(page);
  });
});

/** Zeigt statt der Weiterleitung zum Anbieter eine eigene Seite: Wer dort abbricht, kommt so zurück. */
async function fakeProvider(page: Page, name: string, host: string) {
  await page.context().route('**/v1/auth/oauth/*/start?**', async (route) => {
    const response = await route.fetch({ maxRedirects: 0 });
    const target = new URL(response.headers().location!);
    expect(target.host).toBe(host);
    const back = new URL(target.searchParams.get('redirect_uri')!);
    back.searchParams.set('state', target.searchParams.get('state')!);
    back.searchParams.set('error', 'access_denied');
    await route.fulfill({
      status: 200,
      headers: { 'set-cookie': response.headers()['set-cookie']!, 'content-type': 'text/html' },
      body: `<h1>${name}</h1><a href="${back.href.replace('&', '&amp;')}">Abbrechen</a>`,
    });
  });
}

for (const [name, host] of [
  ['Apple', 'appleid.apple.com'],
  ['Google', 'accounts.google.com'],
] as const) {
  test(`öffnet ${name} am Computer in einem Popup und geht im ersten Fenster weiter`, async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, 'Auf dem Handy läuft die Anmeldung im ganzen Fenster');
    await page.goto('/anmelden?weiter=/konto', { waitUntil: 'networkidle' });
    await fakeProvider(page, name, host);
    const [popup] = await Promise.all([
      page.waitForEvent('popup'),
      page.getByRole('link', { name: `Mit ${name}` }).click(),
    ]);
    await expect(popup.getByRole('heading', { name })).toBeVisible();
    await expect(page).toHaveURL('/anmelden?weiter=/konto');
    await Promise.all([popup.waitForEvent('close'), popup.getByRole('link', { name: 'Abbrechen' }).click()]);
    await expect(page).toHaveURL('/anmelden?fehler=abgebrochen');
    await expect(page.getByRole('alert').filter({ hasText: /\S/ })).toBeVisible();
  });

  test(`bleibt für ${name} im ganzen Fenster, wenn kein Popup aufgeht`, async ({ page, isMobile }) => {
    // Auf dem Handy versucht es die Seite gar nicht erst.
    if (!isMobile) await page.addInitScript(() => (window.open = () => null));
    await page.goto('/anmelden', { waitUntil: 'networkidle' });
    await fakeProvider(page, name, host);
    await page.getByRole('link', { name: `Mit ${name}` }).click();
    await expect(page.getByRole('heading', { name })).toBeVisible();
    expect(page.context().pages()).toHaveLength(1);
    await page.getByRole('link', { name: 'Abbrechen' }).click();
    await expect(page).toHaveURL('/anmelden?fehler=abgebrochen');
  });
}

test('geht im Popup weiter, wenn das erste Fenster zu ist', async ({ page }) => {
  await page.goto('/anmelden/fertig?weiter=/datenschutz');
  await expect(page).toHaveURL('/datenschutz');
  // Ohne Skripte bleibt die Seite stehen. Ein fremdes Ziel nimmt sie nicht an.
  await page.route('**/_next/static/**/*.js', (route) => route.abort());
  await page.goto('/anmelden/fertig?weiter=//fremd.example');
  await expect(page.getByRole('link', { name: 'Hier weitermachen' })).toHaveAttribute('href', '/uebersicht');
  await expectAccessible(page);
});
