import {
  addAuthenticator,
  expect,
  expectAccessible,
  fillAddress,
  linkFor,
  mailsTo,
  newEmail,
  newHandle,
  shot,
  signIn,
  test,
} from './helpers';

test('zahlt unter 18 an die gesetzliche Vertretung aus', async ({ page, browser }) => {
  const guardian = newEmail();
  await signIn(page, newEmail());
  await expect(page).toHaveURL('/uebersicht');
  await page.goto('/start');
  await fillAddress(page, newHandle(), ['01', '01', String(new Date().getFullYear() - 17)]);
  await page.getByRole('button', { name: 'Weiter', exact: true }).click();
  await page.getByLabel('Vor- und Nachname').fill('Lena Vale');
  await page.getByLabel('E-Mail').fill(guardian);
  await page.getByRole('button', { name: 'Anfrage senden' }).click();
  for (const heading of [
    'Was machst du?',
    'Was soll deine Seite können?',
    'Wie soll sie aussehen?',
    'Womit startest du?',
  ]) {
    await expect(page.getByRole('heading', { level: 1, name: heading })).toBeFocused();
    if (heading !== 'Womit startest du?')
      await page.getByRole('button', { name: 'Weiter', exact: true }).click();
  }
  await page.getByRole('button', { name: 'Überspringen' }).click();
  await expect(page).toHaveURL('/seite');
  await addAuthenticator(page);
  await page.goto('/konto/sicherheit');
  await page.getByRole('button', { name: 'Passkey hinzufügen' }).click();
  await expect(page.getByText('Dein Konto ist mit einem zweiten Faktor geschützt.')).toBeVisible();

  const dialog = page.getByRole('dialog');
  await page.goto('/seite?aufgabe=payout_account');
  await expect(dialog.getByText(/Zuerst muss sie deiner Seite zustimmen/)).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Link schicken' })).toBeHidden();
  await expectAccessible(page);

  const parent = await (
    await browser.newContext({ locale: 'de-CH', viewport: page.viewportSize() })
  ).newPage();
  await parent.goto(await linkFor(guardian));
  await parent.getByRole('button', { name: 'Zustimmen und ausweisen' }).click();
  await expect(parent.getByRole('heading', { name: 'Danke' })).toBeVisible();

  await expect(async () => {
    await page.goto('/seite?aufgabe=payout_account');
    await expect(dialog.getByRole('button', { name: 'Link schicken' })).toBeVisible({ timeout: 1000 });
  }).toPass();
  await expectAccessible(page);
  await shot(page, '70-auszahlung-unter-18');
  await dialog.getByRole('button', { name: 'Link schicken' }).click();
  await expect(dialog.getByRole('heading', { name: 'Link ist unterwegs' })).toBeVisible();
  await expect(dialog.getByText(guardian)).toBeVisible();
  await expectAccessible(page);

  const link = await linkFor(guardian, 2);
  expect((await mailsTo(guardian)).at(-1)!.subject).toBe('Auszahlung einrichten');
  await parent.goto(link);
  await expect(parent.getByRole('heading', { name: 'Auszahlung für Mira Vale' })).toBeFocused();
  await expectAccessible(parent);
  await shot(parent, '71-auszahlung-vertretung');
  await parent.getByRole('button', { name: 'Weiter zu Stripe' }).click();
  await expect(parent.getByRole('heading', { name: 'Die Auszahlung ist bestätigt' })).toBeVisible();
  expect(new URL(parent.url()).hash).toBe('');
  await expectAccessible(parent);

  await page.goto('/seite?aufgabe=payout_account');
  await expect(dialog.getByRole('heading', { name: 'Deine Auszahlung ist bestätigt' })).toBeVisible();
});
