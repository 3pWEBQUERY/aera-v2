import { Client } from 'pg';
import { DATABASE_URL } from '../playwright.config';
import {
  expect,
  expectAccessible,
  expectFullScreen,
  newEmail,
  openArea,
  openCheckout,
  publishPage,
  send,
  shot,
  signIn,
  test,
} from './helpers';
import { openShop, visitor } from './shop';

test('belohnt Fans für Empfehlungen und löst Guthaben in der Kasse ein', async ({ page }) => {
  test.setTimeout(120_000);
  const shop = await openShop(page);
  await page.goto('/studio/empfehlungen');
  await expect(async () => {
    await page.getByRole('switch', { name: /Empfehlungen belohnen/ }).check();
    await expect(page.getByRole('radio', { name: /Ein Freimonat/ })).toBeVisible({ timeout: 1000 });
  }).toPass();
  await page.getByRole('radio', { name: /Guthaben/ }).check();
  await page.getByLabel('Betrag in CHF').fill('0.50');
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByText('Gib einen Betrag in diesem Rahmen ein.')).toBeVisible();
  await page.getByLabel('Betrag in CHF').fill('3');
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByText('Gespeichert', { exact: true })).toBeVisible();
  await expectAccessible(page);
  await shot(page, '110-empfehlungen-studio', true);

  const lea = await visitor(page);
  const email = newEmail();
  await signIn(lea.page, email);
  await expect(lea.page).toHaveURL('/uebersicht');
  await lea.page.goto('/empfehlen');
  await expect(lea.page.getByRole('heading', { name: 'Noch gibt es nichts zu verdienen' })).toBeVisible();
  await send(lea.page, 'POST', `/creators/${shop.handle}/follow`, { email_opt_in: false });
  await lea.page.reload();
  await expect(lea.page.getByText('CHF 3 Guthaben für jeden ersten Kauf')).toBeVisible();
  const [{ url }] = await lea.page.evaluate(
    async () => (await (await fetch('/v1/me/fan-referrals')).json()).items as [{ url: string }],
  );

  // Die geworbene Person kauft. Der Code überlebt den Weg von der Startseite zum Beitrag.
  const tom = await visitor(page);
  await tom.page.goto(url);
  await expect(tom.page).toHaveURL(/von=/);
  await tom.page.getByRole('link', { name: /Hinter den Kulissen/ }).click();
  await expect(tom.page).toHaveURL(/beitrag.*von=/);
  const dialog = await openCheckout(tom.page, 'Freischalten');
  await dialog.getByLabel('E-Mail').fill(newEmail());
  await dialog.getByLabel('Ich bin mindestens 16 Jahre alt.').check();
  await dialog.getByLabel(/Ich möchte sofort Zugang/).check();
  await dialog.getByRole('button', { name: 'Weiter zur Zahlung' }).click();
  await dialog.getByRole('button', { name: 'CHF 4.50 bezahlen' }).click();
  await expect(dialog.getByRole('heading', { name: 'Freigeschaltet' })).toBeVisible();
  await lea.page.reload();
  await expect(lea.page.getByText('Eine Belohnung ist unterwegs')).toBeVisible();

  // Die Wartezeit lässt sich hier nicht abwarten, darum kommt das Guthaben direkt in die Datenbank.
  const db = new Client({ connectionString: DATABASE_URL });
  await db.connect();
  await db.query(
    `insert into credits (creator_id, user_id, currency, amount_minor, reason)
      select c.id, u.id, 'CHF', 500, 'referral' from creators c, users u where c.handle = $1 and u.email = $2`,
    [shop.handle, email],
  );
  await db.end();
  await lea.page.reload();
  await expect(lea.page.getByText('Guthaben: CHF 5')).toBeVisible();
  await expectAccessible(lea.page);
  await shot(lea.page, '111-empfehlen-fan', true);
  await lea.page.goto(`/c/${shop.handle}/beitrag/${shop.slug}`);
  const own = await openCheckout(lea.page, 'Freischalten');
  await expect(own.getByText('Dein Guthaben: CHF 4.50 abgezogen')).toBeVisible();
  await own.getByLabel(/Ich möchte sofort Zugang/).check();
  const age = own.getByLabel('Ich bin mindestens 16 Jahre alt.');
  if (await age.isVisible()) await age.check();
  await expectAccessible(lea.page);
  await shot(lea.page, '112-kasse-guthaben');
  await own.getByRole('button', { name: 'Mit Guthaben freischalten' }).click();
  await expect(own.getByRole('heading', { name: 'Freigeschaltet' })).toBeVisible();
  expect(lea.stripe.secrets).toEqual([]);
  await own.getByRole('button', { name: 'Beitrag ansehen' }).click();
  await expect(lea.page.getByText('So ist das Lied entstanden.')).toBeVisible();
});

test('zeigt zwei Creator gegenseitig auf ihren Seiten', async ({ page, browser }) => {
  test.setTimeout(120_000);
  const mira = await openArea(page);
  await publishPage(page);
  const other = await (
    await browser.newContext({ locale: 'de-CH', viewport: page.viewportSize() })
  ).newPage();
  const jon = await openArea(other);
  await publishPage(other);

  await page.goto('/studio/empfehlungen');
  const dialog = page.getByRole('dialog');
  await expect(async () => {
    await page.getByRole('button', { name: 'Creator anfragen' }).click({ timeout: 1000 });
    await expect(dialog).toBeVisible({ timeout: 1000 });
  }).toPass();
  await expectFullScreen(dialog);
  await dialog.getByLabel('Adresse der Seite').fill(mira);
  await dialog.getByRole('button', { name: 'Anfrage schicken' }).click();
  await expect(dialog.getByText('Das ist deine eigene Seite.')).toBeVisible();
  await dialog.getByLabel('Adresse der Seite').fill(`http://${jon}.localhost:3100`);
  await dialog.getByLabel(/Warum empfiehlst du/).fill('Macht grossartige Beats.');
  await expectAccessible(page);
  await shot(page, '113-creator-anfragen');
  await dialog.getByRole('button', { name: 'Anfrage schicken' }).click();
  await expect(page.getByText('Wartet auf Antwort')).toBeVisible();

  await other.goto('/studio/empfehlungen');
  await expect(other.getByText('Über dich: «Macht grossartige Beats.»')).toBeVisible();
  const accept = other.getByRole('dialog');
  await expect(async () => {
    await other.getByRole('button', { name: /^Annehmen/ }).click({ timeout: 1000 });
    await expect(accept).toBeVisible({ timeout: 1000 });
  }).toPass();
  await accept.getByRole('button', { name: 'Annehmen' }).click();
  await expect(other.getByText('Ihr empfehlt euch gegenseitig')).toBeVisible();
  await expectAccessible(other);
  await shot(other, '113-creator-empfehlen', true);

  await other.goto(`/c/${mira}`);
  const link = other.getByRole('link', { name: /Macht grossartige Beats/ });
  await expect(link).toHaveAttribute('href', `http://${jon}.localhost:3100/?utm_source=empfehlung`);
  await expectAccessible(other);
  await shot(other, '114-seite-empfehlungen', true);

  await page.reload();
  await expect(async () => {
    await page.getByRole('button', { name: /^Beenden/ }).click({ timeout: 1000 });
    await expect(dialog).toBeVisible({ timeout: 1000 });
  }).toPass();
  await dialog.getByRole('button', { name: 'Beenden' }).click();
  await expect(page.getByText('Noch empfiehlst du niemanden.')).toBeVisible();
  await other.reload();
  await expect(link).toHaveCount(0);
});
