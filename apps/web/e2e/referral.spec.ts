import {
  expect,
  expectAccessible,
  fillAddress,
  newEmail,
  newHandle,
  openArea,
  shot,
  linkFor,
  requestLink,
  test,
} from './helpers';

test('lädt einen anderen Creator ein', async ({ page, browser }) => {
  test.setTimeout(120_000);
  await openArea(page);
  await page.goto('/studio/werben');
  await expect(page.getByText('Noch niemand hat über deinen Link eine Seite eröffnet.')).toBeVisible();
  const link = `http://${await page.locator('.panel strong.wrap').textContent()}`;

  // Der Code überlebt den Weg über die Anmeldung per E-Mail.
  const other = await (await browser.newContext({ locale: 'de-CH' })).newPage();
  await other.goto(link);
  const email = newEmail();
  await requestLink(other, email);
  await other.goto(await linkFor(email));
  await expect(other.getByLabel('Name der Seite')).toBeVisible();
  expect(new URL(other.url()).searchParams.get('werber')).toBe(link.split('/').at(-1));
  await fillAddress(other, newHandle());
  await other.getByRole('button', { name: 'Weiter', exact: true }).click();
  await expect(other.getByRole('heading', { level: 1, name: 'Was machst du?' })).toBeFocused();
  await other.context().close();

  await page.reload();
  await expect(page.getByText('Seite noch nicht veröffentlicht')).toBeVisible();
  await expectAccessible(page);
  await shot(page, '99b-werben', true);
});
