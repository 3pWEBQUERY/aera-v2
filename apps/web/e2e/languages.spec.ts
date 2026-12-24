import { expect, expectAccessible, openArea, openVisitor, publishPage, send, shot, test } from './helpers';

test('zeigt die Seite in zwei Sprachen', async ({ page, browser, baseURL }) => {
  test.setTimeout(90_000);
  const handle = await openArea(page);
  await publishPage(page);
  await send(page, 'PATCH', '/creators/me', { bio: 'Musik aus Bern' });
  await page.goto('/studio/sprachen');
  await expect(page.getByRole('combobox', { name: 'Sprache deiner Seite' })).toHaveValue('de');
  const bio = page.getByLabel('Musik aus Bern', { exact: true });
  await bio.fill('Music from Bern');
  await expect(page.getByText(/^1 von \d+ Texten übersetzt$/)).toBeVisible();
  const saved = page.waitForResponse(
    (r) => r.url().endsWith('/creators/me/translation') && r.request().method() === 'PUT',
  );
  await page.getByRole('switch', { name: /^Seite auch auf Englisch zeigen/ }).click();
  expect((await saved).status()).toBe(200);
  await expect(page.getByText('Gespeichert')).toBeVisible();
  await expectAccessible(page);
  await shot(page, '100-sprachen', true);
  await page.reload();
  await expect(bio).toHaveValue('Music from Bern');
  await page.getByRole('link', { name: 'Vorschau' }).click();
  await expect(page.getByText('Music from Bern')).toBeVisible();

  // Besucher bekommen die Sprache ihres Browsers und können wechseln.
  const visitor = await openVisitor(browser, baseURL);
  const site = `http://${handle}.${new URL(baseURL!).host}/`;
  await visitor.goto(site);
  const shown = visitor.locator('main');
  if (await shown.getByText('Music from Bern').isVisible())
    await visitor.getByRole('link', { name: 'Deutsch' }).first().click();
  await expect(shown.getByText('Musik aus Bern')).toBeVisible();
  await expect(visitor.locator('html')).toHaveAttribute('lang', 'de-CH');
  await visitor.getByRole('link', { name: 'English' }).first().click();
  await expect(shown.getByText('Music from Bern')).toBeVisible();
  await expect(visitor.locator('html')).toHaveAttribute('lang', 'en');
  await expect(visitor.locator('link[rel=canonical]')).toHaveAttribute('href', /\?sprache=en$/);
  await expect(visitor.locator('link[hreflang=de]')).toHaveAttribute('href', /\?sprache=de$/);
  await expectAccessible(visitor);
  await shot(visitor, '101-seite-englisch');
  // Die Wahl bleibt auch ohne den Zusatz in der Adresse.
  await visitor.goto(site);
  await expect(shown.getByText('Music from Bern')).toBeVisible();
  await visitor.context().close();
});
