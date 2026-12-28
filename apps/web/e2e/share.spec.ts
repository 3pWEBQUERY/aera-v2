import { expect, expectAccessible, openArea, PHOTO, publishPage, shot, test } from './helpers';

test('zeigt Link-Seite, Suchergebnis und Vorschaubild', async ({ page, baseURL }) => {
  test.setTimeout(120_000);
  const handle = await openArea(page);
  await page.goto('/studio/suche');
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
  await expect(page.locator('.result strong')).toHaveText('Mira Vale');
  await expect(page.getByRole('link', { name: 'Sitemap' })).toHaveCount(0);
  await expect(page.getByText('Nur öffentliche Seiten können in der Suche erscheinen.')).toBeVisible();
  await publishPage(page);
  const site = `http://${handle}.localhost:${new URL(baseURL!).port}`;
  /** Node kennt name.localhost nicht, darum mit Kopffeld an die Hauptadresse. */
  const get = (url: string) => {
    const { host, pathname, search } = new URL(url);
    return page.request.get(baseURL + pathname + search, { headers: { host } });
  };
  const saved = (path: string, change: () => Promise<unknown>) =>
    Promise.all([
      page.waitForResponse(
        (r) => new URL(r.url()).pathname.endsWith(path) && r.request().method() === 'PATCH' && r.ok(),
      ),
      change(),
    ]);

  await page.goto('/studio/links');
  await expect(page.getByRole('heading', { level: 1, name: 'Link-Seite' })).toBeVisible();
  await page.getByRole('button', { name: 'Baustein hinzufügen' }).click();
  await page.getByLabel('Adresse einfügen').fill('video.example/neu');
  await page.keyboard.press('Enter');
  await saved('/pages/links', () => page.getByLabel('Titel', { exact: true }).fill('Neues Video'));
  await saved('/pages/links', () => page.getByRole('switch', { name: 'Neuste Beiträge anzeigen' }).uncheck());

  await page.goto('/studio/suche');
  await expect(page.getByRole('link', { name: 'Sitemap' })).toHaveAttribute('href', site + '/sitemap.xml');
  await page.getByLabel('Titel', { exact: true }).fill('Songs aus Zürich');
  await expect(page.getByText(/Ergänze im Titel/)).toBeVisible();
  await page.getByLabel('Titel', { exact: true }).fill('Mira Vale, Musik aus Zürich');
  await expect(page.getByText('Dein Name oder Nutzername steht im Titel.')).toBeVisible();
  await saved('/pages/home', () =>
    page.getByLabel('Beschreibung', { exact: true }).fill('Demos und <b>Lieder</b> von Mira.'),
  );
  await expectAccessible(page);
  await saved('/pages/home', () => page.getByTestId('share-file').setInputFiles(PHOTO));
  await expect(page.getByRole('img', { name: 'Bild zum Teilen' })).toBeVisible();
  await shot(page, '96-suche', true);

  await page.goto(`${site}/links`);
  await expect(page).toHaveTitle('Mira Vale · Links');
  await expect(page.getByRole('link', { name: /Neues Video/ })).toHaveAttribute(
    'href',
    'https://video.example/neu',
  );
  await expect(page.getByRole('link', { name: 'Hallo' })).toHaveCount(0);
  await expectAccessible(page);
  const report = await page.getByRole('link', { name: 'Melden', exact: true }).getAttribute('href');
  await page.goto(report!);
  await expect(page.getByText('Mira Vale')).toBeVisible();
  await page.goto(`${site}/links`);
  await page.getByRole('link', { name: 'Zur ganzen Seite' }).click();
  await expect(page).toHaveTitle('Mira Vale, Musik aus Zürich');

  const meta = (name: string) => page.locator(`meta[property="${name}"]`).getAttribute('content');
  expect(await meta('og:description')).toBe('Demos und <b>Lieder</b> von Mira.');
  const image = await get((await meta('og:image'))!);
  expect(image.headers()['content-type']).toBe('image/jpeg');
  const data = JSON.parse((await page.locator('script[type="application/ld+json"]').textContent())!);
  expect(data).toMatchObject({
    '@type': 'ProfilePage',
    description: 'Demos und <b>Lieder</b> von Mira.',
    mainEntity: { name: 'Mira Vale', alternateName: '@' + handle, url: site },
  });
  await expect(page.locator('meta[name=robots]')).toHaveAttribute('content', /max-image-preview:large/);

  // Ein Beitrag ohne Bild teilt das Bild der Seite, und seine Angaben stimmen mit dem Inhalt überein.
  await page.getByRole('link', { name: 'Hallo' }).click();
  await expect(page).toHaveTitle('Hallo · Mira Vale');
  expect(await meta('og:description')).toBe('Hallo zusammen');
  const article = JSON.parse((await page.locator('script[type="application/ld+json"]').textContent())!);
  expect(article).toMatchObject({ '@type': 'BlogPosting', description: 'Hallo zusammen' });
  expect(await page.locator('link[rel="canonical"]').getAttribute('href')).toBe(`${site}/beitrag/hallo`);

  const read = async (url: string) => (await get(url)).text();
  expect(await read(`${site}/robots.txt`)).toContain(`Sitemap: ${site}/sitemap.xml`);
  const sitemap = await read(`${site}/sitemap.xml`);
  for (const path of ['', '/links', '/beitrag/hallo']) expect(sitemap).toContain(`<loc>${site}${path}</loc>`);
  expect(await read(`${baseURL}/robots.txt`)).toContain(`Sitemap: ${baseURL}/sitemap.xml`);
  expect(await read(`${baseURL}/sitemap.xml`)).toContain(`<loc>${baseURL}/registrieren</loc>`);
  const card = await get(`${site}/vorschaubild?beitrag=hallo`);
  expect(card.headers()['content-type']).toBe('image/png');
  if (process.env.SHOTS)
    await (await import('node:fs/promises')).writeFile(`${process.env.SHOTS}/karte.png`, await card.body());
});
