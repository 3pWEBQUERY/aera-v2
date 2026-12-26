import {
  expect,
  expectAccessible,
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

test('Ein Fan bezahlt für eine Nachricht, der Creator antwortet innert Frist', async ({ page, browser }) => {
  test.setTimeout(150_000);
  const phone = page.viewportSize()!.width < 860;
  const dialog = page.getByRole('dialog');
  const handle = await openArea(page);
  await publishPage(page);
  await setUpPayouts(page);
  await send(page, 'PATCH', '/creators/me/features/inbox', { enabled: true });

  // Preis und Frist festlegen. Ohne gültigen Preis geht es nicht weiter.
  await page.goto('/studio/postfach');
  await page.getByRole('button', { name: 'Regeln' }).click();
  await dialog.getByText('Niemand', { exact: true }).click();
  await dialog.getByLabel('Bezahlte Nachrichten annehmen').check();
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(dialog.getByLabel('Preis je Nachricht')).toBeFocused();
  await dialog.getByLabel('Preis je Nachricht').fill('15');
  await dialog.getByLabel('Du antwortest innert').selectOption({ label: '3 Tagen' });
  await expectAccessible(page);
  await shot(page, '80-regeln-bezahlt');
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByText('Schreiben kann dir nur, wer dafür bezahlt.')).toBeVisible();

  const fan = await openFan(browser, page, '10.77.2.2');
  const stripe = await withStripe(fan.context());
  const email = newEmail();
  await signIn(fan, email);
  await expect(fan).toHaveURL('/uebersicht');
  await fan.goto(`/nachricht/${handle}`);
  const checkoutRequests: string[] = [];
  fan.on('request', (req) => {
    if (req.url().includes('/v1/checkout') && req.postData()) checkoutRequests.push(req.postData()!);
  });
  await fan.getByLabel('Dein Name').fill('Noah Frei');
  await fan.getByLabel('Nachricht', { exact: true }).fill('Hörst du dir mein Demo an?');
  await expect(fan.getByText('Eine Nachricht kostet CHF 15.')).toBeVisible();
  await expectAccessible(fan);
  await shot(fan, '81-erste-bezahlte');
  let checkout = await openCheckout(fan, 'Weiter zur Zahlung');
  await expect(checkout.getByRole('heading', { name: 'Nachricht an Mira Vale' })).toBeVisible();
  await expect(checkout.getByText('Antwortet Mira Vale nicht innert 3 Tagen')).toBeVisible();
  await checkout.getByLabel(/Die Nachricht soll sofort zugestellt werden/).check();
  await expectAccessible(fan);
  await shot(fan, '82-kasse-nachricht');
  await checkout.getByRole('button', { name: 'Weiter zur Zahlung' }).click();
  await checkout.getByRole('button', { name: 'CHF 15 bezahlen' }).click();
  await expect(checkout.getByRole('heading', { name: 'Nachricht gesendet' })).toBeVisible();
  await shot(fan, '83-kasse-gesendet');
  await checkout.getByRole('button', { name: 'Schliessen' }).click();
  await expect(fan).toHaveURL(/\/postfach\/[0-9a-f-]{36}$/);
  await expect(fan.getByRole('log')).toContainText('Hörst du dir mein Demo an?');
  expect(checkoutRequests.join(' ')).toContain('seal');
  expect(checkoutRequests.join(' ')).not.toContain('mein Demo');
  await expect(fan.getByRole('log')).toContainText(/CHF.15 · Antwort bis/);
  await expect
    .poll(async () => (await mailsTo(email)).map((mail) => mail.subject))
    .toContain('Deine Nachricht an Mira Vale ist angekommen');

  // Der Creator sieht die Frist in der Übersicht, in der Liste und im Gespräch.
  await page.goto('/studio');
  await openTasks(page);
  await expect(page.getByText('Eine bezahlte Nachricht beantworten')).toBeVisible();
  await shot(page, '84-aufgabe');
  await page.getByRole('link', { name: /Eine bezahlte Nachricht beantworten/ }).click();
  await expect(page.getByRole('link', { name: 'Bezahlt', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await expectAccessible(page);
  await shot(page, '85-liste-bezahlt');
  await page.getByRole('link', { name: /Noah Frei/ }).click();
  const log = page.getByRole('log');
  await expect(log).toContainText(/CHF.15 · Antwort bis/);
  await page.getByRole('textbox', { name: 'Nachricht' }).fill('Gern, schick es mir!');
  await page.getByRole('button', { name: 'Senden' }).click();
  await expect(log).toContainText(/CHF.15 · Beantwortet/);
  await expect(fan.getByRole('log')).toContainText(/CHF.15 · Beantwortet/);
  await expect(fan.getByRole('log')).toContainText('Gern, schick es mir!');
  await shot(page, '86-beantwortet');
  if (phone) await page.getByRole('link', { name: 'Zurück zum Postfach' }).click();
  await page.getByRole('link', { name: 'Frist läuft ab' }).click();
  await expect(page.getByText('In den nächsten zwei Tagen läuft keine Frist ab.')).toBeVisible();

  // Scheitert die Zahlung, bleibt der Text stehen. Nach dem Kauf ist das Feld leer.
  const field = fan.getByRole('textbox', { name: 'Nachricht' });
  await field.fill('Hier ist es.');
  await expectAccessible(fan);
  await shot(fan, '87-weitere-nachricht');
  checkout = await openCheckout(fan, 'Weiter zur Zahlung');
  await checkout.getByLabel(/Die Nachricht soll sofort zugestellt werden/).check();
  await checkout.getByRole('button', { name: 'Weiter zur Zahlung' }).click();
  stripe.decline = true;
  await checkout.getByRole('button', { name: 'CHF 15 bezahlen' }).click();
  await expect(checkout.getByText('Deine Karte wurde abgelehnt.')).toBeVisible();
  await fan.reload();
  await expect(field).toHaveValue('Hier ist es.');
  stripe.decline = false;
  checkout = await openCheckout(fan, 'Weiter zur Zahlung');
  await checkout.getByLabel(/Die Nachricht soll sofort zugestellt werden/).check();
  await checkout.getByRole('button', { name: 'Weiter zur Zahlung' }).click();
  await checkout.getByRole('button', { name: 'CHF 15 bezahlen' }).click();
  await expect(checkout.getByRole('heading', { name: 'Nachricht gesendet' })).toBeVisible();
  await checkout.getByRole('button', { name: 'Schliessen' }).click();
  await expect(field).toHaveValue('');
  await expect(fan.getByRole('log')).toContainText('Hier ist es.');
});
