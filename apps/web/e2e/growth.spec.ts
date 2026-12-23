import { expect, expectAccessible, openArea, publishPage, shot, test } from './helpers';

test('legt einen Kurzlink an und zählt, wer darüber kommt', async ({ page, browser, baseURL }) => {
  test.setTimeout(120_000);
  const handle = await openArea(page);
  await publishPage(page);
  const site = `http://${handle}.localhost:${new URL(baseURL!).port}`;

  await page.goto('/studio/kurzlinks');
  await page.getByRole('button', { name: 'Kurzlink anlegen' }).click();
  await page.getByRole('button', { name: 'Anlegen und kopieren' }).click();
  await expect(page.getByText('Gib dem Kurzlink einen Namen.')).toBeVisible();
  await page.getByLabel('Name', { exact: true }).fill('Instagram-Profil');
  await page.getByLabel('Führt zu').selectOption({ label: 'Link-Seite' });
  await page.getByText('Angaben für Auswertungen (UTM)').click();
  await page.getByLabel('Kanal').fill('Instagram');
  await expectAccessible(page);
  await shot(page, '98-kurzlink-neu', true);
  const added = page.waitForResponse((r) => r.url().endsWith('/tracking-links') && r.status() === 201);
  await page.getByRole('button', { name: 'Anlegen und kopieren' }).click();
  const { url, code } = await (await added).json();
  await expect(page.getByText('0 Klicks')).toBeVisible();

  const visitor = await (await browser.newContext()).newPage();
  const visits = () =>
    visitor.waitForResponse((r) => r.url().endsWith('/v1/visits') && r.request().method() === 'POST');
  let [counted] = await Promise.all([visits(), visitor.goto(url)]);
  expect(counted.status()).toBe(204);
  expect(visitor.url()).toBe(`${site}/links?utm_source=instagram&l=${code}`);
  // Die Herkunft geht mit auf die nächste Seite, damit sie bis zum Kauf erhalten bleibt.
  [counted] = await Promise.all([visits(), visitor.getByRole('link', { name: 'Hallo' }).click()]);
  expect(counted.request().postDataJSON()).toMatchObject({
    handle,
    tracking_code: code,
    utm: { utm_source: 'instagram' },
    referrer: expect.stringContaining(site),
  });
  await expect(visitor.getByRole('heading', { name: 'Hallo' })).toBeVisible();
  expect(await visitor.evaluate(() => [localStorage.length, sessionStorage.length])).toEqual([0, 0]);

  const missing = await visitor.goto('/l/gibtesnicht');
  expect(missing!.status()).toBe(404);
  await visitor.context().close();

  await page.reload();
  await expect(page.getByText('1 Klick', { exact: true })).toBeVisible();
  await expectAccessible(page);
  await shot(page, '98-kurzlinks', true);
  await page.getByRole('button', { name: 'Kurzlink «Instagram-Profil» archivieren' }).click();
  await page.getByRole('button', { name: 'Archivieren', exact: true }).click();
  await expect(page.getByText('Dann siehst du, woher deine Fans kommen.')).toBeVisible();
  // Die Auswertungen zeigen dieselben Besuche nach Herkunft.
  await page.goto('/studio/auswertungen');
  await expect(page.getByText('Besuche nach Herkunft')).toBeVisible();
  await expect(page.getByText('instagram', { exact: false }).first()).toBeVisible();
});
