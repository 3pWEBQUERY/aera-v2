import { Client } from 'pg';
import { DATABASE_URL } from '../playwright.config';
import {
  expect,
  expectAccessible,
  openArea,
  openVisitor,
  publishPage,
  shot,
  test,
  withStripe,
} from './helpers';

// Der Preis aus einem früheren Lauf fehlt in der frisch gestarteten Nachbildung von Stripe.
test.beforeAll(async () => {
  const db = new Client({ connectionString: DATABASE_URL });
  await db.connect();
  await db.query('UPDATE plans SET stripe_price_id = NULL');
  await db.end();
});

test('wechselt zu Pro, blendet den Hinweis aus und kündigt', async ({ page, browser, baseURL }) => {
  test.setTimeout(120_000);
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  const stripe = await withStripe(page.context());
  const handle = await openArea(page);
  await page.goto('/studio/einstellungen');
  await page.getByRole('link', { name: 'Tarif: Öffnen' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Tarif' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Zweiten Faktor einrichten' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Business' })).toBeVisible();
  const business = page.getByRole('region', { name: 'Business', exact: true });
  for (const item of [
    'Eigene Seite, Mitgliedschaften',
    '0 % auf Trinkgeld',
    'Unbegrenztes Abspielen für zahlende Fans',
    'Team mit Rollen',
    'Hinweis «Erstellt mit Ovateo» abschaltbar',
    'Videos beim Umwandeln bevorzugt',
    'Beiträge per E-Mail in deinem Namen',
    'Highlights: kurze Clips aus 30 Stunden',
  ]) {
    await expect(business.getByText(item)).toBeVisible();
  }
  await expect(business).not.toContainText('Alles aus');
  await publishPage(page);

  await page.goto('/studio/design');
  await expect(page.getByRole('switch', { name: /Erstellt mit Ovateo/ })).toBeHidden();
  await page.getByRole('link', { name: 'Zum Tarif' }).click();
  await expect(
    page.getByText(/lohnt sich Pro ab etwa CHF.1.300 und Business ab etwa CHF.5.500 Umsatz/),
  ).toBeVisible();
  await expect(page.getByRole('region', { name: 'Pro', exact: true }).getByText('Empfohlen')).toBeVisible();
  await expectAccessible(page);
  await shot(page, '120-tarif', true);

  const dialog = page.getByRole('dialog');
  await page.getByRole('button', { name: 'Zu Pro wechseln' }).click();
  await expect(dialog.getByText('Zahlungsfelder von Stripe')).toBeVisible();
  await expectAccessible(page);
  await shot(page, '121-tarif-zahlung');
  // Abgelehnt und nochmals: Es bleibt dieselbe Zahlung.
  stripe.decline = true;
  await dialog.getByRole('button', { name: /39 bezahlen$/ }).click();
  await expect(dialog.getByText('Deine Karte wurde abgelehnt.')).toBeVisible();
  await dialog.getByRole('button', { name: 'Zurück' }).click();
  stripe.decline = false;
  await page.getByRole('button', { name: 'Zu Pro wechseln' }).click();
  await dialog.getByRole('button', { name: /39 bezahlen$/ }).click();
  await expect(page.getByText('Du bist jetzt im Pro-Tarif.')).toBeVisible({ timeout: 15_000 });
  expect(new Set(stripe.secrets).size).toBe(1);
  await expect(page.getByText('Visa •••• 4242')).toBeVisible();
  await expect(page.getByRole('link', { name: /^Rechnung vom .+ als PDF laden$/ })).toBeVisible();
  await expectAccessible(page);
  await expect(page.getByRole('region', { name: 'Pro', exact: true }).getByText('Aktiv')).toBeVisible();
  await shot(page, '122-tarif-pro', true);
  const size = page.viewportSize()!;
  await page.setViewportSize({ width: 1720, height: 1100 });
  await shot(page, '129-tarif-breit');
  await page.setViewportSize(size);

  const fan = await openVisitor(browser, baseURL);
  await fan.goto(`/c/${handle}`);
  await expect(fan.getByText('Erstellt mit Ovateo')).toBeVisible();
  await page.goto('/studio/design');
  const saved = page.waitForResponse((r) => r.url().endsWith('/theme') && r.request().method() === 'PATCH');
  await page.getByRole('switch', { name: /Erstellt mit Ovateo/ }).uncheck();
  expect((await saved).status()).toBe(200);
  await expectAccessible(page);
  await shot(page, '123-design-pro', true);
  await fan.reload();
  await expect(fan.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(fan.getByText('Erstellt mit Ovateo')).toBeHidden();

  await page.goto('/studio/tarif');
  await page.getByRole('button', { name: 'Pro kündigen' }).click();
  await expect(dialog.getByText(/^Pro gilt noch bis zum/)).toBeVisible();
  await expectAccessible(page);
  await shot(page, '124-tarif-kuendigen');
  await dialog.getByRole('button', { name: 'Pro kündigen' }).click();
  await expect(page.getByText(/^Gekündigt\. Pro gilt noch/)).toBeVisible();
  await expect(page.getByText('Pro endet')).toBeVisible();
  await page.getByRole('button', { name: 'Pro behalten' }).click();
  await expect(page.getByText('Nächste Abbuchung')).toBeVisible();

  // Nach oben sofort und gegen Aufpreis, nach unten erst mit der nächsten Abbuchung.
  await page.getByRole('button', { name: 'Zu Premium wechseln' }).click();
  await expect(dialog.getByText(/^Premium gilt sofort\..+CHF.60, danach CHF.99 im Monat\.$/)).toBeVisible();
  await expect(dialog.getByText('Die Plattformgebühr beträgt dann 1 % statt 2 %.')).toBeVisible();
  await expectAccessible(page);
  await shot(page, '125-tarif-premium');
  await dialog.getByRole('button', { name: /60 bezahlen$/ }).click();
  await expect(page.getByText('Du bist jetzt im Premium-Tarif.')).toBeVisible();
  await page.getByRole('button', { name: 'Zu Pro wechseln' }).click();
  await expect(dialog.getByText(/Bis dahin bleibt Premium\.$/)).toBeVisible();
  await dialog.getByRole('button', { name: 'Zu Pro wechseln' }).click();
  await expect(page.getByText(/^Ab \d/)).toBeVisible();
  await expectAccessible(page);
  await shot(page, '126-tarif-vorgemerkt', true);
  await page.getByRole('button', { name: 'Premium behalten' }).click();
  await expect(page.getByText(/^Ab \d/)).toBeHidden();
  expect(problems).toEqual([]);
});
