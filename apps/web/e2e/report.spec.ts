import { expect, openArea, publishPage, test } from './helpers';

test('Ein vor dem Laden der Skripte gewählter Grund kommt in der Meldung an', async ({ page }) => {
  const handle = await openArea(page);
  await publishPage(page);
  await page.goto(`/c/${handle}`);
  const href = await page.locator('a[href*="/melden"]').first().getAttribute('href');

  let release = () => {};
  const loaded = new Promise<void>((resolve) => (release = resolve));
  await page.route(/\/_next\/static\/.*\.js/, async (route) => {
    await loaded;
    await route.continue();
  });
  await page.goto(href!, { waitUntil: 'commit' });
  await page.getByText('Urheberrecht').click();
  release();

  // Die Felder zu diesem Grund erscheinen erst, wenn das Formular die Wahl kennt.
  await expect(page.getByLabel('Unterschrift')).toBeVisible();
  await page.getByText('Belästigung oder Hass').click();
  await page.getByRole('button', { name: 'Meldung senden' }).click();
  await expect(page.getByRole('heading', { name: 'Danke für deine Meldung' })).toBeFocused();
});
