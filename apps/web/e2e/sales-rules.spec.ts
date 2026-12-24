import { openArea, expect, expectAccessible, newEmail, openCheckout, shot, test } from './helpers';
import { openShop, visitor } from './shop';

test('legt Regeln im Editor fest und zeigt sie in der Ansicht', async ({ page }) => {
  test.setTimeout(90_000);
  await openArea(page);
  const dialog = page.getByRole('dialog');
  await page.goto('/studio');
  await page.getByRole('button', { name: 'Erstellen', exact: true }).click();
  await page.getByRole('button', { name: /^Beitrag Text, Bilder/ }).click();
  await dialog.getByRole('textbox', { name: 'Titel' }).fill('Werkstatt');
  await dialog.getByRole('textbox', { name: 'Text', exact: true }).fill('Geheim');
  await dialog.getByText('Wer ihn einzeln kauft').click();
  await dialog.getByLabel('Betrag').fill('10');
  await dialog.getByText('Weitere Regeln').click();
  await dialog.getByLabel('Anzahl Käufer').fill('5');
  await dialog.getByLabel('Preis für sie').fill('12');
  await expectAccessible(page);
  await dialog.getByText('Weitere Regeln').click();

  // Ein Fehler klappt die Regeln auf und nennt den Grund.
  await dialog.getByRole('button', { name: 'Veröffentlichen' }).click();
  await expect(dialog.getByLabel('Anzahl Käufer')).toBeFocused();
  await expect(dialog.getByText('Dieser Betrag muss unter dem normalen Preis liegen.')).toBeVisible();
  await dialog.getByLabel('Preis für sie').fill('6');
  await dialog.getByText('7 Tage', { exact: true }).click();
  await dialog.getByLabel('Höchstens so oft verkaufen').fill('20');
  await dialog.getByLabel('Für alle öffnen nach so vielen Tagen').fill('30');
  await expect(dialog.getByText('4 aktiv')).toBeVisible();
  await expectAccessible(page);
  await shot(page, '110-regeln', true);

  const views = dialog.getByRole('navigation', { name: 'Ansicht im Editor' });
  await views.getByRole('button', { name: 'Besucher' }).click();
  await expect(dialog.getByText('Preis für die ersten 5, noch 5 Mal')).toBeVisible();
  await expect(dialog.getByText('Zugang für 7 Tage ab der Zahlung · Noch 20 Stück')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Leihen' })).toBeVisible();
  await expectAccessible(page);
  await views.getByRole('button', { name: 'Schreiben' }).click();
  await dialog.getByRole('button', { name: 'Veröffentlichen' }).click();
  await expect(dialog).toBeHidden();

  await page.goto('/studio/beitraege');
  await page.getByRole('button', { name: /^Werkstatt/ }).click();
  await expect(dialog.getByText('4 aktiv')).toBeVisible();
  await dialog.getByText('Weitere Regeln').click();
  await expect(dialog.getByLabel('Preis für sie')).toHaveValue('6');
  await expect(dialog.getByLabel('Für alle öffnen nach so vielen Tagen')).toHaveValue('30');
});

test('leiht einen begrenzten Beitrag und verschenkt ihn', async ({ page }) => {
  test.setTimeout(120_000);
  const shop = await openShop(page, {
    access_hours: 48,
    quantity: 2,
    first_buyers: { count: 1, amount_minor: 200 },
  });
  const fan = await visitor(page);
  await fan.page.goto(`${shop.home}/beitrag/${shop.slug}`);
  await expect(fan.page.getByText('Zugang für 48 Stunden ab der Zahlung · Noch 2 Stück')).toBeVisible();
  await expectAccessible(fan.page);
  await shot(fan.page, '111-beitrag-leihen');
  const dialog = await openCheckout(fan.page, 'Leihen');
  await expect(dialog.getByText('Preis für den ersten Kauf: CHF 2.50 günstiger')).toBeVisible();
  await expect(dialog.getByText(/Zugang für 48 Stunden ab der Zahlung/)).toBeVisible();
  await dialog.getByLabel('E-Mail').fill(newEmail());
  await dialog.getByLabel('Ich bin mindestens 16 Jahre alt.').check();
  await dialog.getByLabel(/Ich möchte sofort Zugang/).check();
  await expectAccessible(fan.page);
  await dialog.getByRole('button', { name: 'Weiter zur Zahlung' }).click();
  await dialog.getByRole('button', { name: 'CHF 2 bezahlen' }).click();
  await expect(dialog.getByRole('heading', { name: 'Freigeschaltet' })).toBeVisible({ timeout: 5000 });
  await dialog.getByRole('button', { name: 'Beitrag ansehen' }).click();
  await expect(fan.page.getByText('So ist das Lied entstanden.')).toBeVisible();
  await expect(fan.page.getByText(/^Geliehen bis/)).toBeVisible();
  await expectAccessible(fan.page);
  await shot(fan.page, '112-geliehen');

  // Das letzte Stück geht als Geschenk weg.
  await openCheckout(fan.page, 'Diesen Beitrag verschenken');
  await expect(dialog.getByLabel('Dauer')).toHaveCount(0);
  await dialog.getByLabel('Von (freiwillig)').fill('Lea');
  await dialog.getByRole('button', { name: 'Weiter zur Zahlung' }).click();
  await dialog.getByRole('button', { name: 'CHF 4.50 bezahlen' }).click();
  await expect(dialog.getByRole('heading', { name: 'Dein Geschenk ist bereit' })).toBeVisible({
    timeout: 5000,
  });
  const link = await dialog.getByLabel('Link zum Geschenk').inputValue();
  const late = await visitor(page);
  await late.page.goto(`${shop.home}/beitrag/${shop.slug}`);
  await expect(late.page.getByText('Ausverkauft')).toBeVisible();
  await expect(late.page.getByRole('button', { name: 'Leihen' })).toHaveCount(0);
  await expectAccessible(late.page);
  await late.page.goto(link);
  await expect(late.page.getByRole('heading', { name: 'Ein Beitrag von Mira Vale geschenkt' })).toBeVisible();
  await expectAccessible(late.page);
  await shot(late.page, '113-beitrag-geschenk');
});
