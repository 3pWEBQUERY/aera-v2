import { Client } from 'pg';
import { env, STRIPE } from '../playwright.config';
import { expect, expectAccessible, mailsTo, newEmail, openArea, publishPage, shot, test } from './helpers';

/** Was sonst Stripe meldet, sobald die Auszahlung steht. */
async function enablePayouts(handle: string) {
  const db = new Client({ connectionString: env.DATABASE_URL });
  await db.connect();
  await db.query(
    `insert into payout_accounts (creator_id, stripe_account_id, account_type, country, payout_currency, payouts_enabled)
     select id, 'acct_' || handle, 'express', 'CH', 'CHF', true from creators where handle = $1`,
    [handle],
  );
  await db.end();
}

test('zieht mit der Mitgliederliste von Patreon um und lädt ein', async ({ page, browser }) => {
  test.setTimeout(150_000);
  const handle = await openArea(page);
  await page.goto('/studio/umzug');
  await expect(page.getByRole('heading', { name: 'Bring deine Mitglieder mit' })).toBeVisible();
  await expectAccessible(page);
  await shot(page, '99c-umzug-start', true);

  const file = (text: string) => ({
    name: 'members.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(text),
  });
  const input = page.getByTestId('patreon-file');
  await input.setInputFiles({ ...file('Test'), name: 'members.xlsx' });
  await expect(page.getByText('Das ist keine CSV-Datei.', { exact: false })).toBeVisible();
  await input.setInputFiles(file('Name\nAnna'));
  await expect(page.getByText('In der Datei fehlt die Spalte «Email».')).toBeVisible();
  const anna = newEmail();
  const rows = [
    `Anna Muster,${anna},Active patron,8.00,Backstage,CHF`,
    `Ben Beispiel,${newEmail()},Active patron,20.00,Crew,CHF`,
    `Gast,${newEmail()},Free member,0.00,Crew,CHF`,
    `Dana Weg,${newEmail()},Former patron,8.00,Backstage,CHF`,
  ];
  await input.setInputFiles(
    file(['Name,Email,Patron Status,Pledge Amount,Tier,Currency', ...rows].join('\n')),
  );
  await expect(page.getByRole('heading', { name: '2 Mitglieder' })).toBeVisible();
  // Gleiche Namen sind schon zugeordnet, für den Rest schlagen wir eine neue Stufe vor.
  await expect(page.getByLabel('Backstage').locator('option:checked')).toHaveText('Backstage');
  await expect(page.getByLabel('Crew').locator('option:checked')).toHaveText('Als neue Stufe anlegen');
  await page.getByLabel('Crew').selectOption({ label: 'Keine Stufe vorschlagen' });
  await page.getByRole('button', { name: 'Zuordnung speichern' }).click();
  await expect(page.getByText('Die Stufe «Backstage» ist noch ein Entwurf.')).toBeVisible();
  await expectAccessible(page);
  await shot(page, '99c-umzug-zuordnung', true);

  await publishPage(page);
  await page.goto('/studio/umzug');
  await expect(page.getByText('Richte zuerst die Auszahlung ein')).toBeVisible();
  await enablePayouts(handle);
  await page.reload();
  const send = page.getByRole('button', { name: 'Einladungen verschicken' });
  await expect(send).toBeDisabled();
  await page.getByLabel('Ich darf diese Leute per E-Mail anschreiben').check();
  await send.click();
  await page.getByRole('dialog').getByRole('button', { name: 'Einladungen verschicken' }).click();
  await expect(
    page
      .getByText('Wird verschickt')
      .or(page.getByText('Eingeladen', { exact: true }))
      .first(),
  ).toBeVisible();

  await expect.poll(async () => (await mailsTo(anna)).length, { timeout: 20_000 }).toBe(1);
  const link = JSON.stringify((await mailsTo(anna))[0]).match(/http[^\s"\\]*\/einladung#[\w-]+/)![0];
  const fan = await (await browser.newContext({ locale: 'de-CH' })).newPage();
  await fan.goto(link);
  await expect(fan.getByRole('heading', { level: 1, name: 'Mira Vale lädt dich ein' })).toBeVisible();
  await expect(fan.getByText('20 % weniger in den ersten 3 Monaten')).toBeVisible();
  await expect(fan.getByText('CHF 8 pro Monat')).toBeVisible();
  await expectAccessible(fan);
  await shot(fan, '99c-einladung', true);
  // «Mitglied werden» öffnet die Kasse der Creator-Seite mit dem Rabatt.
  await fan.getByRole('link', { name: 'Mitglied werden' }).click();
  const dialog = fan.getByRole('dialog');
  await expect(dialog.getByText('Rabatt: CHF 1.60 im Monat, 3 Monate lang')).toBeVisible();
  await expect(dialog.getByText('Danach CHF 8 im Monat.')).toBeVisible();
  await expect(dialog.getByText('CHF 6.40')).toBeVisible();
  await expectAccessible(fan);
  await shot(fan, '99c-einladung-kasse');
  await dialog.getByLabel('E-Mail').fill(anna);
  await dialog.getByLabel('Ich bin mindestens 16 Jahre alt.').check();
  await dialog.getByLabel(/Ich möchte sofort Zugang/).check();
  const started = fan.waitForResponse((r) => r.url().endsWith('/v1/checkout') && r.status() === 201);
  await dialog.getByRole('button', { name: 'Weiter zur Zahlung' }).click();
  const { client_secret, total } = await (await started).json();
  expect(total).toEqual({ amount_minor: 640, currency: 'CHF' });
  const paid = await fetch(`${STRIPE}/test/pay`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ secret: client_secret }),
  });
  expect(paid.ok).toBe(true);
  await fan.context().close();

  await expect(async () => {
    await page.reload();
    await expect(page.getByText('2 eingeladen, 1 hier dabei')).toBeVisible({ timeout: 1000 });
  }).toPass();
  await expect(page.getByText('Dabei', { exact: true })).toBeVisible();
  await shot(page, '99c-umzug-fertig', true);
});
