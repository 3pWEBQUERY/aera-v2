import {
  expect,
  expectAccessible,
  expectFullScreen,
  linkFor,
  newEmail,
  openCheckout,
  openFan,
  shot,
  signIn,
  test,
} from './helpers';
import { openShop, visitor } from './shop';

test('teilt den Umsatz eines Beitrags und zeigt beiden Seiten, was ankommt', async ({ page, browser }) => {
  test.setTimeout(150_000);
  const mira = await openShop(page);
  const other = await openFan(browser, page, '10.9.0.7');
  const jon = await openShop(other);

  await page.goto('/studio/kooperationen');
  const start = page.getByRole('heading', { name: 'Gemeinsam verdienen.' });
  await expect(start).toBeVisible();
  await expect(page.getByRole('link', { name: 'Zu den Angeboten' })).toHaveAttribute(
    'href',
    '/studio/angebote',
  );
  await expect(page.getByRole('button', { name: 'Gast einladen' })).toBeVisible();
  await expectAccessible(page);
  await shot(page, '179-kooperationen-start', true);
  const dialog = page.getByRole('dialog');
  await expect(async () => {
    await page.getByRole('button', { name: 'Umsatz teilen' }).click({ timeout: 1000 });
    await expect(dialog).toBeVisible({ timeout: 1000 });
  }).toPass();
  await expectFullScreen(dialog);
  const invite = dialog.getByRole('button', { name: 'Einladung senden' });
  await invite.click();
  await expect(dialog.getByText('Gib eine E-Mail-Adresse oder die Adresse einer Seite ein.')).toBeVisible();
  await dialog.getByLabel('Mit wem?').fill(mira.handle);
  await dialog.getByLabel('Beitrag', { exact: true }).selectOption({ label: 'Hinter den Kulissen' });
  await dialog.getByLabel('Anteil in Prozent').fill('95');
  await invite.click();
  await expect(dialog.getByText('Gib eine Zahl von 1 bis 90 ein.')).toBeVisible();
  await dialog.getByLabel('Anteil in Prozent').fill('25');
  await expect(dialog.getByText('gehen davon CHF 2.50 weiter')).toBeVisible();
  await invite.click();
  await expect(dialog.getByText('Das bist du selbst.')).toBeVisible();
  await dialog.getByLabel('Mit wem?').fill(jon.home);
  await dialog.getByLabel('Wofür? (freiwillig)').fill('Schnitt');
  await expectAccessible(page);
  await shot(page, '180-umsatz-teilen');
  await invite.click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText(/Schnitt · Wartet auf Antwort/)).toBeVisible();

  await expect(start).toBeHidden();
  await expect(page.getByRole('region', { name: 'Vergebene Anteile' })).toContainText('25 %');
  await expect(page.getByRole('button', { name: 'Gast einladen' })).toBeVisible();

  // Ein fester Anteil an der ganzen Seite, für jemanden ohne eigene Seite.
  const email = newEmail();
  await page.getByRole('button', { name: 'Umsatz teilen' }).click();
  await dialog.getByLabel('Mit wem?').fill(email);
  await dialog.getByLabel('An der ganzen Seite').check();
  await dialog.getByLabel('Trinkgeld').uncheck();
  await dialog.getByLabel('Anteil in Prozent').fill('10');
  await shot(page, '181-umsatz-teilen-seite');
  await invite.click();
  await expect(page.getByText(email)).toBeVisible();

  const guest = await visitor(page);
  // Zuerst die Einladung abwarten, sonst gilt ihr Link als jener zur Anmeldung.
  await linkFor(email);
  await signIn(guest.page, email, 2);
  await expect(guest.page).toHaveURL('/uebersicht');
  await guest.page.goto('/beteiligungen');
  await expect(guest.page.getByText(/Du bekommst 10 % von Mitgliedschaften, Beiträgen/)).toBeVisible();
  await expect(guest.page.getByRole('link', { name: 'Seite einrichten' })).toBeVisible();
  await expectAccessible(guest.page);
  await shot(guest.page, '182-beteiligungen', true);
  await expect(async () => {
    await guest.page.getByRole('button', { name: /^Ablehnen/ }).click({ timeout: 1000 });
    await expect(guest.page.getByText('Dir hat noch niemand einen Anteil angeboten.')).toBeVisible();
  }).toPass();

  await other.goto('/studio/kooperationen');
  const reply = other.getByText('Deine Antwort ist gefragt');
  await expect(reply).toBeVisible();
  await expectAccessible(other);
  await shot(other, '182-kooperationen-einladung', true);
  await expect(async () => {
    await other.getByRole('button', { name: /^Annehmen/ }).click({ timeout: 1000 });
    await expect(other.getByText(/Ab jetzt bekommst du deinen Anteil/)).toBeVisible();
  }).toPass();

  await expect(reply).toBeHidden();
  const fan = await visitor(page);
  await fan.page.goto(`/c/${mira.handle}/beitrag/${mira.slug}`);
  const checkout = await openCheckout(fan.page, 'Freischalten');
  await checkout.getByLabel('E-Mail').fill(newEmail());
  await checkout.getByLabel('Ich bin mindestens 16 Jahre alt.').check();
  await checkout.getByLabel(/Ich möchte sofort Zugang/).check();
  await checkout.getByRole('button', { name: 'Weiter zur Zahlung' }).click();
  await checkout.getByRole('button', { name: 'CHF 4.50 bezahlen' }).click();
  await expect(checkout.getByRole('heading', { name: 'Freigeschaltet' })).toBeVisible();

  await expect(async () => {
    await other.reload();
    await expect(other.getByRole('region', { name: 'Erhaltene Anteile' })).toContainText(
      'Hinter den Kulissen',
      {
        timeout: 1000,
      },
    );
  }).toPass();
  await expectAccessible(other);
  await shot(other, '183-kooperationen', true);

  await page.goto('/studio/einnahmen');
  await expect(async () => {
    await page.getByRole('button', { name: /Hinter den Kulissen/ }).click({ timeout: 1000 });
    await expect(dialog.getByText('An andere weitergegeben')).toBeVisible({ timeout: 1000 });
  }).toPass();
  await expectAccessible(page);
  await shot(page, '184-zahlung-geteilt');

  await page.goto('/studio/kooperationen');
  await expect(async () => {
    await page.getByRole('button', { name: /^Beenden/ }).click({ timeout: 1000 });
    await expect(dialog).toBeVisible({ timeout: 1000 });
  }).toPass();
  await dialog.getByRole('button', { name: 'Beenden' }).click();
  await expect(page.getByText('Anteil beendet')).toBeVisible();
});
