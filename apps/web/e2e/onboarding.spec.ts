import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import {
  addAuthenticator,
  expect,
  expectAccessible,
  linkFor,
  newEmail,
  requestLink,
  signIn,
  test,
} from './helpers';

const PHOTO = join(import.meta.dirname, '../public/mira.jpg');
const newHandle = () => `e2e-${randomBytes(5).toString('hex')}`;
const next = (page: Page) => page.getByRole('button', { name: 'Weiter', exact: true }).click();
const title = (page: Page, text: string) =>
  expect(page.getByRole('heading', { level: 1, name: text })).toBeFocused();

/** Bilder der Schritte für die Sichtprüfung: SHOTS=ordner pnpm test:e2e */
async function shot(page: Page, name: string) {
  const dir = process.env.SHOTS;
  if (dir) await page.screenshot({ path: join(dir, `${test.info().project.name}-${name}.png`) });
}

async function fillAddress(page: Page, handle: string, birth = ['14', '03', '1996']) {
  await page.getByLabel('Name der Seite').fill('Mira Vale');
  await page.getByLabel('Adresse', { exact: true }).fill(handle);
  await page.getByLabel('Tag', { exact: true }).fill(birth[0]!);
  await page.getByLabel('Monat', { exact: true }).fill(birth[1]!);
  await page.getByLabel('Jahr', { exact: true }).fill(birth[2]!);
}

test('führt von der Registrierung bis zum fertigen Entwurf', async ({ page }) => {
  test.setTimeout(90_000);
  const problems: string[] = [];
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
  page.on('pageerror', (e) => problems.push(e.message));
  const handle = newHandle();
  const email = newEmail();

  await page.goto('/registrieren');
  const measure = page.getByRole('checkbox', { name: /Hilf uns/ });
  await expect(measure).not.toBeChecked();
  await measure.check();
  await expectAccessible(page);
  await shot(page, '00-registrieren');
  await requestLink(page, email);
  await page.goto(await linkFor(email));
  await expect(page).toHaveURL('/start');

  await next(page);
  await expect(page.getByText('Gib einen Namen für deine Seite ein.')).toBeVisible();
  await expect(page.getByLabel('Name der Seite')).toBeFocused();
  await page.getByLabel('Name der Seite').fill('Mira Vale');
  await expect(page.getByLabel('Adresse', { exact: true })).toHaveValue('miravale');
  await page.getByLabel('Adresse', { exact: true }).fill('admin');
  await expect(page.getByText('admin ist schon vergeben.')).toBeVisible();
  await expect(
    page.getByRole('group', { name: 'Freie Vorschläge' }).getByRole('button').first(),
  ).toBeVisible();
  await expectAccessible(page);
  await shot(page, '01-vergeben');
  await fillAddress(page, handle, ['14', '03', '2020']);
  await expect(page.getByText(/ist frei$/)).toBeVisible();
  await next(page);
  await expect(page.getByText('Du kannst ab 16 Jahren eine Seite eröffnen.')).toBeVisible();
  await page.getByLabel('Jahr', { exact: true }).fill('1996');
  await shot(page, '01-adresse');
  await next(page);

  await title(page, 'Was machst du?');
  await page.getByRole('button', { name: 'Musik' }).click();
  await expect(page.getByRole('button', { name: 'Musik' })).toHaveAttribute('aria-pressed', 'true');
  await expectAccessible(page);
  await shot(page, '02-taetigkeit');
  await next(page);

  await title(page, 'Was soll deine Seite können?');
  await expect(page.getByText('Vorgeschlagen für Musik.')).toBeVisible();
  await expect(page.getByRole('switch', { name: /Shop/ })).toBeChecked();
  await expect(page.getByRole('switch', { name: /Mitgliedschaft/ })).not.toBeChecked();
  await expect(page.getByRole('switch', { name: /Kurse|Forum/ })).toHaveCount(0);
  await page.getByRole('switch', { name: /Postfach/ }).check();
  await expectAccessible(page);
  await shot(page, '03-funktionen');
  await next(page);

  await title(page, 'Wie soll sie aussehen?');
  await page.getByTestId('cover-file').setInputFiles({
    name: 'notiz.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('kein Bild'),
  });
  await expect(page.getByText('Wähle ein Bild als JPG, PNG oder WebP.')).toBeVisible();
  for (const [kind, label] of [
    ['cover', 'Titelbild'],
    ['avatar', 'Profilbild'],
  ]) {
    await page.getByTestId(`${kind}-file`).setInputFiles(PHOTO);
    await expect(page.getByRole('button', { name: `${label}: Entfernen` })).toBeVisible({ timeout: 30_000 });
  }
  await page.getByRole('button', { name: 'Tannengrün' }).click();
  await expect(page.locator('.save-state')).toContainText('Gespeichert');
  await expectAccessible(page);
  await shot(page, '04-aussehen');
  await page.reload();
  await expect(page.getByRole('button', { name: 'Titelbild: Entfernen' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Tannengrün' })).toHaveAttribute('aria-pressed', 'true');
  const stored = page.locator('.picker.cover img');
  await expect(stored).toHaveAttribute('src', /\/v1\/images\//);
  await expect.poll(() => stored.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  await next(page);

  await title(page, 'Womit startest du?');
  // Für Musik sind Trinkgeld und Shop vorbelegt, darum beginnt der Schritt mit Trinkgeld.
  await expect(page.getByRole('button', { name: /Trinkgeld/ })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: /Mitgliedschaft/ }).click();
  await page.getByLabel('Preis im Monat').fill('0');
  await page.getByRole('button', { name: 'Fertig' }).click();
  await expect(page.getByText('Gib einen Preis zwischen CHF 1 und CHF 1000 ein.')).toBeVisible();
  await page.getByLabel('Preis im Monat').fill('10');
  await expect(page.getByText('CHF 9.50 im Monat')).toBeVisible();
  await expectAccessible(page);
  await shot(page, '05-angebot');
  await page.getByRole('button', { name: 'Fertig' }).click();

  await expect(page).toHaveURL('/seite');
  await expect(page.getByRole('heading', { name: 'Dein Entwurf steht' })).toBeVisible();
  await expect(page.getByText('Entwurf, noch nicht öffentlich')).toBeVisible();
  await expect(page.locator('.cp-name')).toHaveText('Mira Vale');
  await expect(page.locator('.price-line')).toContainText('10');
  await expectAccessible(page);
  await shot(page, '06-seite');
  await page.goto('/start');
  await expect(page).toHaveURL('/seite');

  await page.goto('/konto');
  await expect(page.getByRole('checkbox', { name: /Hilf uns/ })).toBeChecked();
  await expect(page.getByRole('link', { name: 'Seite öffnen' })).toBeVisible();
  await shot(page, '07-konto');
  // 422 für das zu junge Alter und den Preis meldet der Browser selbst in der Konsole.
  expect(problems.filter((p) => !p.includes('422'))).toEqual([]);
});

test('geht auf einem anderen Gerät dort weiter, wo man aufgehört hat', async ({ page, browser }) => {
  const email = newEmail();
  await signIn(page, email);
  await page.getByRole('link', { name: 'Seite erstellen' }).click();
  await fillAddress(page, newHandle());
  await next(page);
  await title(page, 'Was machst du?');
  await page.getByRole('button', { name: 'Streamer' }).click();
  await page.getByRole('button', { name: 'Später weiter' }).click();
  await title(page, 'Dein Stand ist gesichert');
  await expectAccessible(page);
  await shot(page, '08-pause');

  const other = await (await browser.newContext({ locale: 'de-CH' })).newPage();
  await signIn(other, email, 2);
  await expect(other).toHaveURL('/konto');
  await other.goto('/start');
  await expect(other.getByRole('heading', { level: 1 })).toHaveText('Was machst du?');
  await expect(other.getByRole('button', { name: 'Streamer' })).toHaveAttribute('aria-pressed', 'true');

  // Zurück über die Schaltfläche und den Browser.
  await other.getByRole('button', { name: 'Zurück' }).click();
  await title(other, 'Wie heisst deine Seite?');
  await expect(other.getByLabel('Name der Seite')).toHaveValue('Mira Vale');
  await other.goBack();
  await title(other, 'Was machst du?');

  // Eine geänderte Tätigkeit wirkt auch dann auf Schritt 3, wenn man über die Anzeige hin und her springt.
  await next(other);
  await title(other, 'Was soll deine Seite können?');
  await expect(other.getByRole('switch', { name: /Stream/ })).toBeChecked();
  await other.getByRole('button', { name: /^Schritt 2/ }).click();
  await other.getByRole('button', { name: 'Streamer' }).click();
  await other.getByRole('button', { name: /^Schritt 3/ }).click();
  await title(other, 'Was soll deine Seite können?');
  await expect(other.getByRole('switch', { name: /Stream/ })).not.toBeChecked();
});

test('holt unter 18 Jahren die Zustimmung der gesetzlichen Vertretung ein', async ({ page, browser }) => {
  const email = newEmail();
  const guardian = newEmail();
  await signIn(page, email);
  await expect(page).toHaveURL('/konto');
  await page.goto('/start');
  await fillAddress(page, newHandle(), ['01', '01', String(new Date().getFullYear() - 17)]);
  await next(page);
  await title(page, 'Wer ist deine gesetzliche Vertretung?');
  await expectAccessible(page);
  await page.getByLabel('Vor- und Nachname').fill('Lena Vale');
  await page.getByLabel('E-Mail').fill(email);
  await page.getByRole('button', { name: 'Anfrage senden' }).click();
  await expect(page.getByText('Das ist deine eigene Adresse.')).toBeVisible();
  await shot(page, '09-einwilligung');
  await page.getByLabel('E-Mail').fill(guardian);
  await page.getByRole('button', { name: 'Anfrage senden' }).click();
  await title(page, 'Was machst du?');

  const link = await linkFor(guardian);
  const parent = await (await browser.newContext({ locale: 'de-CH' })).newPage();
  await parent.goto(link);
  await expect(parent.getByRole('heading', { level: 1 })).toHaveText('Mira Vale braucht deine Zustimmung');
  await expectAccessible(parent);
  await shot(parent, '10-vertretung');
  // Ohne Stripe-Schlüssel gibt es hier keine Ausweisprüfung; der Link bleibt gültig.
  await parent.getByRole('button', { name: 'Zustimmen und ausweisen' }).click();
  await expect(parent.getByText('Die Ausweisprüfung ist gerade nicht möglich.')).toBeVisible();
  await parent.getByRole('button', { name: 'Ablehnen' }).click();
  await expect(parent.getByRole('heading', { name: 'Du hast abgelehnt' })).toBeFocused();
  await parent.goto('about:blank');
  await parent.goto(link);
  await expect(parent.getByRole('heading', { name: 'Dieser Link geht nicht mehr' })).toBeVisible();

  await page.goto('/start?schritt=2');
  for (const heading of ['Was soll deine Seite können?', 'Wie soll sie aussehen?', 'Womit startest du?']) {
    await next(page);
    await title(page, heading);
  }
  await page.getByRole('button', { name: 'Überspringen' }).click();
  await expect(page).toHaveURL('/seite');
  await expect(page.getByText('Die Person hat abgelehnt.')).toBeVisible();
  await page.getByRole('button', { name: 'Anfragen' }).click();
  await expect(page.getByRole('dialog').getByLabel('Vor- und Nachname')).toHaveValue('Lena Vale');
  await expectAccessible(page);
  await shot(page, '11-nochmals');
  await page.getByRole('dialog').getByRole('button', { name: 'Anfrage senden' }).click();
  await expect(page.getByText('Die Anfrage ist verschickt.')).toBeVisible();
  await linkFor(guardian, 2);
});

test('verlangt den vorhandenen zweiten Faktor vor dem Erstellen der Seite', async ({ page }) => {
  await addAuthenticator(page);
  const email = newEmail();
  await signIn(page, email);
  await page.getByRole('button', { name: 'Passkey hinzufügen' }).click();
  await expect(page.getByText('Dein Konto ist mit einem zweiten Faktor geschützt.')).toBeVisible();
  await page.getByRole('button', { name: 'Abmelden', exact: true }).first().click();
  await expect(page).toHaveURL('/anmelden');
  await signIn(page, email, 2);
  await expect(page).toHaveURL('/konto');

  await page.goto('/start');
  await expect(page).toHaveURL(/\/anmelden\/bestaetigen/);
  await page.getByRole('button', { name: /Passkey/ }).click();
  await expect(page).toHaveURL('/start');
  await fillAddress(page, newHandle());
  await next(page);
  await title(page, 'Was machst du?');
});

test.describe('im dunklen Modus auf einem schmalen Bildschirm', () => {
  test.use({ colorScheme: 'dark', viewport: { width: 320, height: 640 } });
  test('bleibt jeder Schritt lesbar', async ({ page }) => {
    await signIn(page, newEmail());
    await expect(page).toHaveURL('/konto');
    await page.goto('/start');
    await fillAddress(page, newHandle());
    await expect(page.getByText(/ist frei$/)).toBeVisible();
    await expectAccessible(page);
    for (const [step, heading] of [
      'Was machst du?',
      'Was soll deine Seite können?',
      'Wie soll sie aussehen?',
      'Womit startest du?',
    ].entries()) {
      await next(page);
      await title(page, heading);
      await expectAccessible(page);
      await shot(page, `2${step}-dunkel`);
    }
    await page.getByRole('button', { name: 'Vorschau' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await expectAccessible(page);
    await shot(page, '24-dunkel');
    await page.getByRole('button', { name: 'Schliessen' }).click();
    await page.getByRole('button', { name: 'Fertig' }).click();
    await expect(page).toHaveURL('/seite');
    await expectAccessible(page);
    await shot(page, '25-dunkel');
  });
});
