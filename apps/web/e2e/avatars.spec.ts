import {
  expect,
  expectAccessible,
  expectRound,
  newEmail,
  openArea,
  openFan,
  publishPage,
  send,
  shot,
  signIn,
  test,
} from './helpers';

test('gibt Mitgliedern ohne Profilbild einen Avatar aus dem gewählten Paket', async ({ page, browser }) => {
  test.setTimeout(120_000);
  const handle = await openArea(page);
  await publishPage(page);
  const post = `/c/${handle}/beitrag/hallo`;
  const lea = await openFan(browser, page, '10.71.0.1');
  await signIn(lea, newEmail());
  await expect(lea).toHaveURL('/uebersicht');
  await send(lea, 'PATCH', '/me', { display_name: 'Lea Brunner' });
  await lea.goto(post);
  await lea.getByLabel('Schreib einen Kommentar').fill('Endlich!');
  await lea.getByRole('button', { name: 'Kommentieren' }).click();
  const face = lea.locator('.comment .face').first();
  await expect(face).toHaveText('LB');

  await page.goto('/studio/avatare');
  await expect(page.getByRole('radio', { name: /Kein Paket/ })).toBeChecked();
  const choose = async (name: RegExp) => {
    const saved = page.waitForResponse(
      (r) => r.url().endsWith('/creators/me') && r.request().method() === 'PATCH',
    );
    await page.getByRole('radio', { name }).check();
    expect((await saved).status()).toBe(200);
    await expect(page.locator('.save-note')).toHaveText('Gespeichert');
  };
  await choose(/Leuchtwesen/);
  await expect(page.locator('.pack', { hasText: 'Leuchtwesen' }).getByText('Aktiv')).toBeVisible();
  // Bilder laden erst, wenn sie ins Blickfeld kommen.
  for (const pack of await page.locator('.pack').all()) await pack.scrollIntoViewIfNeeded();
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => scrollTo(0, 0));
  await expectAccessible(page);
  await shot(page, '140-avatare', true);

  await lea.reload();
  const image = face.locator('img');
  await expect(image).toHaveAttribute('src', /^\/avatare\/glow\/\d\d\.webp$/);
  await expect
    .poll(() => image.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth))
    .toBe(256);
  await expectRound(lea, 1);
  await shot(lea, '141-avatar-kommentar');
  const source = await image.getAttribute('src');
  await page.goto('/studio/kommentare');
  await expect(page.locator('.comment .face img')).toHaveAttribute('src', source!);

  // Die Wahl bleibt, und ohne Paket stehen wieder die Anfangsbuchstaben da.
  await page.goto('/studio/avatare');
  await expect(page.getByRole('radio', { name: /Leuchtwesen/ })).toBeChecked();
  await choose(/Kein Paket/);
  await lea.reload();
  await expect(face).toHaveText('LB');
});
