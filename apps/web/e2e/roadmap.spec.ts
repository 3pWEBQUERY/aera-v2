import { expect, expectAccessible, test } from './helpers';

test('verlinkt die Roadmap in der Navigation und im Fuss und führt zur Startseite zurück', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const footer = page.getByRole('contentinfo');
  await expect(footer.getByRole('link', { name: 'Roadmap' })).toHaveAttribute('href', '/roadmap');
  const menu = page.getByRole('button', { name: 'Menü öffnen' });
  if (await menu.isVisible()) {
    await expect(
      page.locator('[aria-labelledby="hero-title"]').getByRole('button', { name: /^Filme/ }),
    ).toBeEnabled();
    await menu.click();
  }
  await page
    .getByRole('navigation', { name: 'Hauptnavigation' })
    .getByRole('link', { name: 'Roadmap' })
    .click();
  await expect(page).toHaveURL('/roadmap');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Was kommt als Nächstes?');
  await expectAccessible(page);
  await page.getByRole('link', { name: 'Zur Roadmap' }).click();
  await expect(page).toHaveURL('/roadmap#roadmap');
  const projects = page.locator('#roadmap h3');
  await expect(projects).toHaveCount(6);
  for (const [name, titles] of [
    ['Geplant', ['Android-App', 'Livestreams']],
    ['In Entwicklung', ['iOS-App', 'Mac-App', 'Windows-App']],
    ['Verfügbar', ['Web-App']],
  ] as const) {
    const button = page.getByRole('button', { name, exact: true });
    await button.click();
    await expect(button).toHaveAttribute('aria-pressed', 'true');
    await expect(projects).toHaveText([...titles]);
  }
  await page.getByRole('button', { name: 'Alle', exact: true }).click();
  await expect(projects).toHaveCount(6);
  await footer.getByRole('link', { name: 'Preise' }).click();
  await expect(page).toHaveURL('/#preise');
  await expect(page.locator('#preise')).toBeInViewport();
});

test('liefert die Roadmap mit lokalisierten Hauptadressen und Sitemap aus', async ({ page, baseURL }) => {
  const url = baseURL + '/roadmap';
  const sitemap = await (await page.request.get('/sitemap.xml')).text();
  expect(sitemap).toContain(`<loc>${url}</loc>`);
  expect(sitemap).toContain(`<loc>${url}?sprache=en</loc>`);
  await page.goto('/roadmap?sprache=en');
  await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href', url + '?sprache=en');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('What’s next?');
  await expect(page.getByRole('heading', { name: 'Android app' })).toBeVisible();
});
