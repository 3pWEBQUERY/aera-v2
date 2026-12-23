import { expect, expectAccessible, linkFor, newEmail, openCheckout, send, shot, test } from './helpers';
import { openShop, visitor } from './shop';

test('wechselt, pausiert und kündigt eine Mitgliedschaft und zeigt die Belege', async ({ page }) => {
  test.setTimeout(120_000);
  const shop = await openShop(page);
  const price = (amount_minor: number) => ({
    currency: 'CHF',
    model: 'fixed',
    amount_minor,
    billing_interval: 'month',
  });
  await send(page, 'POST', '/tiers', {
    name: 'Kleine Runde',
    benefits: ['Alle Beiträge'],
    status: 'published',
    prices: [price(400)],
  });
  await send(page, 'POST', '/tiers', {
    name: 'Grosse Runde',
    benefits: ['Alle Beiträge'],
    status: 'published',
    prices: [price(1500)],
  });

  // Im Studio den Rabatt festlegen, den Mitglieder beim Kündigen sehen.
  await page.goto('/studio/angebote');
  const discount = page.getByRole('region', { name: 'Rabatt beim Kündigen' });
  await discount.getByLabel('Rabatt', { exact: true }).selectOption('20');
  await expect(async () => {
    await discount.getByRole('button', { name: 'Rabatt speichern' }).click({ timeout: 1000 });
    await expect(page.getByText('Rabatt gespeichert')).toBeVisible({ timeout: 2000 });
  }).toPass();
  await expectAccessible(page);
  await discount.scrollIntoViewIfNeeded();
  await shot(page, '69-rabatt-beim-kuendigen');

  const { page: fan } = await visitor(page);
  const email = newEmail();
  await fan.goto(shop.home);
  await expect(async () => {
    await fan
      .getByRole('button', { name: /Mitglied werden/ })
      .first()
      .click({ timeout: 1000 });
    await expect(fan.getByRole('dialog')).toBeVisible({ timeout: 1000 });
  }).toPass();
  const join = fan.getByRole('dialog');
  await join.getByLabel('E-Mail').fill(email);
  await join.getByLabel('Ich bin mindestens 16 Jahre alt.').check();
  await join.getByLabel(/Ich möchte sofort Zugang/).check();
  await join.getByRole('button', { name: 'Weiter zur Zahlung' }).click();
  await join.getByRole('button', { name: /bezahlen$/ }).click();
  await expect(join.getByRole('heading', { name: 'Willkommen!' })).toBeVisible({ timeout: 5000 });
  await fan.goto(await linkFor(email));
  await fan.getByRole('button', { name: 'Jetzt anmelden' }).click();
  await expect(fan).not.toHaveURL(/anmelden/);

  await fan.goto('http://localhost:3100/mitgliedschaften');
  const card = fan.getByRole('article');
  await expect(card.getByText(/^Nächste Abbuchung am/)).toBeVisible();
  await expect(card.getByRole('link', { name: /^Zahlungsart ändern/ })).toHaveAttribute(
    'href',
    '/konto/zahlungsarten?waehrung=CHF',
  );
  await expectAccessible(fan);
  await shot(fan, '70-mitgliedschaften');
  const dialog = fan.getByRole('dialog');

  // Nach oben gleich, der Unterschied steht vorher da.
  await openCheckout(fan, /^Wechseln/);
  await dialog.getByRole('radio', { name: /Grosse Runde/ }).check();
  await expect(dialog.getByText(/^Heute zahlst du/)).toBeVisible();
  await expectAccessible(fan);
  await shot(fan, '71-stufe-wechseln');
  await dialog.getByRole('button', { name: /^Für CHF .* wechseln$/ }).click();
  await expect(fan.getByText('Stufe gewechselt')).toBeVisible();
  await expect(card.getByText(/^Grosse Runde/)).toBeVisible();

  // Nach unten erst zur nächsten Abbuchung, und das lässt sich zurücknehmen.
  await card.getByRole('button', { name: /^Wechseln/ }).click();
  await dialog.getByRole('radio', { name: /Kleine Runde/ }).check();
  await dialog.getByRole('button', { name: 'Wechsel vormerken' }).click();
  await expect(card.getByText(/^Ab .*Kleine Runde/)).toBeVisible();
  await card.getByRole('button', { name: /^Wechsel zurücknehmen/ }).click();
  await expect(card.getByRole('button', { name: /^Wechseln/ })).toBeVisible();

  await card.getByRole('button', { name: /^Pausieren/ }).click();
  await dialog.getByRole('radio', { name: '2 Monate' }).check();
  await expectAccessible(fan);
  await shot(fan, '72-pausieren');
  await dialog.getByRole('button', { name: 'Pausieren' }).click();
  await expect(card.getByText(/^Pausiert, ab/)).toBeVisible();
  await card.getByRole('button', { name: /^Jetzt fortsetzen/ }).click();
  await expect(card.getByText(/^Nächste Abbuchung am/)).toBeVisible();

  // Mit Grund kommt einmal ein Angebot; ohne Grund sind es zwei Klicks.
  await card.getByRole('button', { name: /^Kündigen/ }).click();
  await dialog.getByRole('radio', { name: 'Zu teuer' }).check();
  await expectAccessible(fan);
  await shot(fan, '73-kuendigen');
  // Ohne Bewegung, sonst misst die Prüfung den Kontrast mitten im Farbübergang.
  await fan.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  await expectAccessible(fan);
  await shot(fan, '73-kuendigen-dunkel');
  await fan.emulateMedia({ colorScheme: 'light', reducedMotion: null });
  await dialog.getByRole('button', { name: 'Kündigen' }).click();
  await expect(dialog.getByRole('heading', { name: 'Lieber günstiger bleiben?' })).toBeVisible();
  await expect(dialog.getByText(/20 % Rabatt auf die nächsten 3 Zahlungen.*zahlst du CHF.12/)).toBeVisible();
  await expectAccessible(fan);
  await shot(fan, '74-angebot');
  await dialog.getByRole('button', { name: 'Rabatt annehmen' }).click();
  await expect(card.getByText(/^20 % Rabatt bis/)).toBeVisible();
  await shot(fan, '74-rabatt-laeuft');

  // Den Rabatt gibt es nur einmal, danach kommt die tiefere Stufe samt Preis.
  await card.getByRole('button', { name: /^Kündigen/ }).click();
  await dialog.getByRole('radio', { name: 'Zu teuer' }).check();
  await dialog.getByRole('button', { name: 'Kündigen' }).click();
  await expect(dialog.getByRole('heading', { name: 'Lieber eine tiefere Stufe?' })).toBeVisible();
  await expect(dialog.getByText(/Danach zahlst du CHF.8/)).toBeVisible();
  await shot(fan, '74-tiefere-stufe');
  await dialog.getByRole('button', { name: 'Trotzdem kündigen' }).click();
  await expect(card.getByText(/^Gekündigt, dein Zugang bleibt bis/)).toBeVisible();
  await card.getByRole('button', { name: /^Kündigung zurücknehmen/ }).click();
  await card.getByRole('button', { name: /^Kündigen/ }).click();
  await dialog.getByRole('button', { name: 'Kündigen' }).click();
  await expect(card.getByText(/^Gekündigt, dein Zugang bleibt bis/)).toBeVisible();

  await fan.goto('http://localhost:3100/kaeufe');
  const receipt = fan.getByRole('link', { name: /^Beleg für/ }).first();
  await expect(receipt).toBeVisible();
  await expectAccessible(fan);
  await shot(fan, '75-kaeufe');
  const file = await fan.request.get((await receipt.getAttribute('href'))!);
  expect(file.headers()['content-type']).toContain('application/pdf');
});
