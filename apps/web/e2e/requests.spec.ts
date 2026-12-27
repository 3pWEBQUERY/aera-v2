import { creatorUrl } from '@aera/core/page';
import {
  expect,
  expectAccessible,
  expectFullScreen,
  mailsTo,
  newEmail,
  openArea,
  openCheckout,
  openFan,
  openTasks,
  publishPage,
  send,
  setUpPayouts,
  shot,
  signIn,
  test,
  withStripe,
} from './helpers';

test.use({ actionTimeout: 15_000 });

test('Ein Fan bestellt ein persönliches Video, der Creator sagt zu und liefert', async ({
  page,
  browser,
}) => {
  test.setTimeout(240_000);
  const dialog = page.getByRole('dialog');
  const handle = await openArea(page);
  await publishPage(page);
  await setUpPayouts(page);
  await send(page, 'PATCH', '/creators/me/features/inbox', { enabled: true });

  // Angebot anlegen. Die Vorlage bringt passende Fragen mit.
  await page.goto('/studio/anfragen');
  await expect(page.getByText('Noch kein Angebot')).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Angebot erstellen' }).click();
  await expectFullScreen(page.getByRole('dialog'));
  await expect(page.getByLabel('Frage 1', { exact: true })).toHaveValue('Für wen ist das Video?');
  await page.getByLabel('Feedback', { exact: true }).check();
  await expect(page.getByLabel('Titel')).toHaveValue('Feedback zu deiner Arbeit');
  await expect(page.getByLabel('Frage 1', { exact: true })).toHaveValue('Link zu deiner Arbeit');
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByLabel('Preis', { exact: true })).toBeFocused();
  await page.getByLabel('Preis', { exact: true }).fill('40');
  await page.getByLabel('Beschreibung (freiwillig)').fill('Zehn Minuten Rückmeldung als Video.');
  await page.getByLabel('Du lieferst innert').selectOption({ label: '3 Tagen' });
  await expectAccessible(page);
  await shot(page, 'anfrage-angebot', true);
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(page).toHaveURL('/studio/anfragen/angebote');
  await expect(page.getByRole('link', { name: /Feedback zu deiner Arbeit/ })).toContainText('CHF 40');
  await expectAccessible(page);
  await shot(page, 'anfrage-angebote');

  const fan = await openFan(browser, page, '10.77.4.1');
  await withStripe(fan.context());
  const email = newEmail();
  await signIn(fan, email);
  await expect(fan).toHaveURL('/uebersicht');
  await fan.goto(creatorUrl(new URL(page.url()).origin, handle));
  const offer = fan.getByRole('link', { name: 'Anfragen: Feedback zu deiner Arbeit' });
  await offer.scrollIntoViewIfNeeded();
  await shot(fan, 'anfrage-seite', true);
  await offer.click();
  const order = async () => {
    await fan.getByLabel('Link zu deiner Arbeit').fill('example.com/demo');
    await fan.getByLabel(/Worauf soll ich achten/).fill('Auf den Refrain.');
    const checkout = await openCheckout(fan, 'Weiter zur Zahlung');
    await expect(checkout.getByText('kommt innert 3 Tagen nichts')).toBeVisible();
    await checkout.getByLabel(/Die Arbeit an meiner Anfrage soll sofort beginnen/).check();
    await expectAccessible(fan);
    await shot(fan, 'anfrage-kasse');
    await checkout.getByRole('button', { name: 'Weiter zur Zahlung' }).click();
    await checkout.getByRole('button', { name: 'CHF 40 bezahlen' }).click();
    await expect(checkout.getByRole('heading', { name: 'Anfrage gesendet' })).toBeVisible();
    await checkout.getByRole('button', { name: 'Schliessen' }).click();
    await expect(fan).toHaveURL('/anfragen');
  };
  // Erst wenn das Formular reagiert, behält es Eingaben.
  await expect(async () => {
    await fan.getByRole('button', { name: 'Weiter zur Zahlung' }).click();
    await expect(fan.getByText('Gib deinen Namen an.')).toBeVisible({ timeout: 1000 });
  }).toPass();
  await fan.getByLabel('Dein Name').fill('Noah Frei');
  await fan.getByLabel('Link zu deiner Arbeit').fill('kein link');
  await fan.getByRole('button', { name: 'Weiter zur Zahlung' }).click();
  await expect(fan.getByText('Das ist keine Webadresse.')).toBeVisible();
  await expect(fan.getByLabel('Link zu deiner Arbeit')).toBeFocused();
  await expectAccessible(fan);
  await shot(fan, 'anfrage-formular', true);
  await order();
  const mine = fan.getByRole('link', { name: /Feedback zu deiner Arbeit/ });
  await expect(mine).toContainText('Wartet auf Antwort');
  await expectAccessible(fan);
  await shot(fan, 'anfragen-fan');

  // Der Creator sagt zu und liefert.
  await page.goto('/studio');
  await openTasks(page);
  await page.getByRole('link', { name: /Eine Wunsch-Anfrage erledigen/ }).click();
  await expect(page).toHaveURL('/studio/anfragen');
  const row = page.getByRole('link', { name: /Feedback zu deiner Arbeit/ });
  await expect(row).toContainText('Neu');
  await expect(row).toContainText('Noah Frei · CHF 40 · Entscheid bis');
  await expectAccessible(page);
  await shot(page, 'anfragen-creator');
  await row.click();
  await expect(page.getByRole('link', { name: 'https://example.com/demo' })).toBeVisible();
  await expectAccessible(page);
  await shot(page, 'anfrage-neu', true);
  await page.getByRole('button', { name: 'Annehmen' }).click();
  await expect(page.getByRole('heading', { name: 'Lieferung' })).toBeVisible();
  await mine.click();
  await expect(fan.getByText('Mira Vale hat zugesagt')).toBeVisible();
  await expect(fan.getByRole('button', { name: 'Anfrage zurückziehen' })).toHaveCount(0);
  await expectAccessible(fan);
  await page.getByRole('button', { name: 'Lieferung senden' }).click();
  await expect(page.getByLabel('Nachricht', { exact: true })).toBeFocused();
  await page
    .getByLabel('Nachricht', { exact: true })
    .fill('Der Refrain sitzt, die Strophe darf leiser sein.');
  await expectAccessible(page);
  await shot(page, 'anfrage-liefern', true);
  await page.getByRole('button', { name: 'Lieferung senden' }).click();
  await expect(page.getByText('Die Lieferung liegt im Gespräch')).toBeVisible();
  await fan.reload();
  await expect(fan.getByText('Geliefert', { exact: true })).toBeVisible();
  await shot(fan, 'anfrage-geliefert', true);
  await fan.getByRole('link', { name: 'Zum Gespräch' }).click();
  await expect(fan.getByRole('log')).toContainText('Der Refrain sitzt');

  // Zurückziehen und Ablehnen: beide Male geht das Geld zurück.
  const again = `/anfragen/neu/${handle}/${(await listTypes(page))[0]!.id}`;
  await fan.goto(again);
  await order();
  await mine.first().click();
  await fan.getByRole('button', { name: 'Anfrage zurückziehen' }).click();
  await fan.getByRole('dialog').getByRole('button', { name: 'Anfrage zurückziehen' }).click();
  await expect(fan.getByText('Du hast die Anfrage zurückgezogen')).toBeVisible();
  await fan.goto(again);
  await order();
  await page.goto('/studio/anfragen');
  await page.getByRole('region', { name: 'Offen' }).first().getByRole('link').click();
  await page.getByRole('button', { name: 'Ablehnen' }).click();
  await dialog.getByLabel('Begründung (freiwillig)').fill('Diese Woche schaffe ich es nicht.');
  await expectAccessible(page);
  await shot(page, 'anfrage-ablehnen');
  await dialog.getByRole('button', { name: 'Ablehnen' }).click();
  await expect(page.getByText('Du hast abgelehnt.')).toBeVisible();
  await mine.first().click();
  await expect(fan.getByText('Diese Woche schaffe ich es nicht.')).toBeVisible();
  await expect
    .poll(async () => (await mailsTo(email)).map((mail) => mail.subject), { timeout: 20_000 })
    .toEqual(expect.arrayContaining([expect.stringMatching(/zugesagt|angenommen/)]));
});

const listTypes = async (page: import('@playwright/test').Page) =>
  ((await (await page.request.get('/v1/request-types')).json()) as { items: { id: string }[] }).items;
