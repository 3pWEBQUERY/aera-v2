import { expect, test, linkFor, newEmail, requestLink, expectAccessible } from './helpers';

test.use({ actionTimeout: 10000 });

test('Schweizer Beträge führen vom Plan zur passenden Suche und zurück', async ({ page }) => {
  await page.goto('/sponsoring?sprache=de');
  await page
    .getByRole('link', { name: /Kampagnenplan/ })
    .first()
    .click();
  await page.getByRole('combobox', { name: 'Währung', exact: true }).selectOption('EUR');
  await page.getByLabel('Gesamtbudget').fill("1'500.00");
  await page.getByLabel('Weitere Platzierungen').fill('3');
  await page.getByRole('button', { name: 'Budgets im Tab speichern' }).click();
  await page.getByRole('link', { name: /Pakete bis EUR\s*500/ }).click();
  await expect(page.getByLabel('Höchstpreis')).toHaveValue('500');
  await expect(page.getByRole('combobox', { name: 'Währung', exact: true })).toHaveValue('EUR');
  await page.getByLabel('Höchstpreis').fill('1’500.50');
  await page.getByRole('button', { name: 'Pakete finden' }).click();
  await expect(page.getByLabel('Höchstpreis')).toHaveAttribute('aria-invalid', 'false');
  await page
    .getByRole('link', { name: /Kampagnenplan/ })
    .first()
    .click();
  await expect(page.getByLabel('Weitere Platzierungen')).toHaveValue('3');
  await expect(page.getByLabel('Gesamtbudget')).toHaveValue("1'500.00");
  await expect(page.getByRole('combobox', { name: 'Währung', exact: true })).toHaveValue('EUR');
});

test('Briefing bleibt bis zur Zustimmung lokal und erreicht den Entwurf nach der Anmeldung', async ({
  page,
}) => {
  test.setTimeout(90000);
  await page.goto('/sponsoring?sprache=de');
  await expect(page.getByRole('link', { name: /Kampagne ausschreiben/ })).toBeVisible();
  if (await page.getByText('Noch keine öffentlichen Media-Kits').count()) {
    await expect(page.getByRole('searchbox')).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Creator entdecken' })).toHaveCount(0);
    await expectAccessible(page);
  }
  await page.getByRole('link', { name: 'Beispiel ansehen' }).click();
  await expect(page.getByText(/Fiktives Beispiel/)).toBeVisible();
  await page.getByRole('link', { name: 'Eigenes Briefing vorbereiten' }).click();
  const transfer = page.getByRole('button', { name: /Als Kampagnenentwurf/ });
  await expect(transfer).toBeDisabled();
  await page.getByLabel('Marke oder Produkt').fill('Testmarke Helvetia');
  await page.getByLabel('Ziel der Kampagne').fill('Ein Wochenende in den Bergen.');
  await page.getByLabel('Budget mit Währung').fill('1 500 EUR');
  await page.locator('#briefing select').selectOption('gaming');
  await page.getByRole('button', { name: 'Passende Creator finden' }).click();
  await expect(page.getByRole('heading', { name: 'Passende Pakete' })).toBeVisible();
  await expect(transfer).toBeDisabled();
  await page.getByLabel(/Briefing an ovateo/).check();
  await transfer.click();
  await expect(page.getByText(/Melde dich an, um deine Kampagne/)).toBeVisible();
  expect(page.url()).not.toContain('Helvetia');
  const email = newEmail();
  await requestLink(page, email);
  await page.goto(await linkFor(email));
  await expect(page.getByLabel('Markenname')).toHaveValue('Testmarke Helvetia');
  await expect(page.getByLabel('Gesamtbudget')).toHaveValue('1500');
  await expect(page.getByRole('combobox', { name: 'Währung', exact: true })).toHaveValue('EUR');
  await expect(page.getByRole('combobox', { name: 'Branche', exact: true })).toHaveValue('gaming');
  await expectAccessible(page);
});

test('Sprachwahl, Studio-Ziel und alle Marktplatz-Branchen bleiben sichtbar', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 760 });
  await page.goto('/sponsoring?sprache=de');
  const home = page.url();
  await expect(page.getByRole('link', { name: /Anleitung zum Marktplatz/ })).toHaveAttribute(
    'href',
    /sprache=de/,
  );
  await page.context().addCookies([{ name: 'locale', value: 'it', url: 'http://help.localhost:3100' }]);
  await page.getByRole('link', { name: /Anleitung zum Marktplatz/ }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Kampagnen ausschreiben und sich bewerben',
  );
  for (const dest of ['', 'pakete', 'plan', 'kampagnen']) {
    await page.goto(new URL('/' + dest + '?sprache=de', home).href);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  await page.locator('select[name="branche"]').selectOption('gaming');
  await expect(page.locator('select[name="branche"] option:checked')).toHaveText('Gaming');
  for (const label of await page.locator('select[name="branche"] option').allTextContents())
    expect(label.trim()).toBeTruthy();
  await page.goto(home);
  await page
    .getByRole('link', { name: /Media-Kit erstellen/ })
    .first()
    .click();
  await expect(page.getByText(/Melde dich an, um dein Media-Kit/)).toBeVisible();
  expect(new URL(page.url()).searchParams.get('weiter')).toContain(
    '/studio/erweiterungen?bereich=sponsoring',
  );
});
