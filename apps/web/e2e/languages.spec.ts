import { expect, expectAccessible, openArea, openVisitor, publishPage, send, shot, test } from './helpers';

test('trennt die Entwürfe je Sprache und zeigt Besuchern nur veröffentlichte Übersetzungen', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(90_000);
  const handle = await openArea(page);
  await publishPage(page);
  await send(page, 'PATCH', '/creators/me', { bio: 'Musik aus Bern' });
  await page.goto('/studio/sprachen');
  await expect(page.getByRole('combobox', { name: 'Sprache deiner Seite' })).toHaveValue('de');
  const bio = page.getByLabel('Musik aus Bern', { exact: true });
  const target = page.getByRole('combobox', { name: 'Zielsprache' });
  await expect(bio).toBeEnabled();
  const switchTo = async (locale: string) => {
    await target.selectOption(locale);
    await expect(bio).toHaveAttribute('lang', locale);
  };
  await switchTo('fr');
  await bio.fill('Musique de Berne');
  // Auch ein sofortiger Wechsel muss den Entwurf in der richtigen Sprache sichern.
  await switchTo('en');
  await expect(bio).toHaveValue('');
  await switchTo('fr');
  await expect(bio).toHaveValue('Musique de Berne');
  await switchTo('en');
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
  const choose = async (name: RegExp) => {
    await visitor
      .getByRole('banner')
      .getByRole('button', { name: /Sprache|Language/ })
      .click();
    await visitor.getByRole('dialog').getByRole('button', { name }).click();
  };
  if (await shown.getByText('Music from Bern').isVisible()) await choose(/^Deutsch/);
  await expect(shown.getByText('Musik aus Bern')).toBeVisible();
  await expect(visitor).toHaveTitle('Mira Vale');
  await expect(visitor.locator('html')).toHaveAttribute('lang', 'de-CH');
  await choose(/^English/);
  await expect(shown.getByText('Music from Bern')).toBeVisible();
  await expect(visitor.locator('html')).toHaveAttribute('lang', 'en');
  await expect(visitor.locator('link[rel=canonical]')).toHaveAttribute('href', /\?sprache=en$/);
  await expect(visitor.locator('link[hreflang=de]')).toHaveAttribute('href', /\?sprache=de$/);
  await expect(visitor.locator('meta[property="og:url"]')).toHaveAttribute('content', site + '?sprache=en');
  const map = await page.request.get(baseURL + '/sitemap.xml', { headers: { host: new URL(site).host } });
  const xml = await map.text();
  for (const language of ['de', 'en']) {
    expect(xml).toContain(`<loc>${site}?sprache=${language}</loc>`);
    expect(xml).toContain(`<loc>${site}links?sprache=${language}</loc>`);
  }
  expect(xml).not.toContain('sprache=fr');
  expect(xml).toContain(`<loc>${site}beitrag/hallo</loc>`);
  expect(xml).not.toContain('beitrag/hallo?');
  await expectAccessible(visitor);
  await shot(visitor, '101-seite-englisch');
  // Die Wahl bleibt auch ohne den Zusatz in der Adresse.
  await visitor.goto(site);
  await expect(shown.getByText('Music from Bern')).toBeVisible();
  await visitor.context().close();
});

test.describe('Französische Gerätesprache', () => {
  test.use({ locale: 'fr-CH' });
  test('erkennt die Sprache schon im HTML und behält die manuelle Wahl bis zur Rückkehr zur Automatik', async ({
    page,
    context,
    baseURL,
  }) => {
    const response = await page.goto('/anmelden');
    expect(await response!.text()).toContain('<html lang="fr"');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Heureux de vous revoir');
    const trigger = page.getByRole('button', { name: /Langue · Français/ });
    await trigger.click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('button', { pressed: true })).toContainText('Automatique');
    await expectAccessible(page);
    const flags = dialog.locator('button img');
    await expect(flags).toHaveCount(7);
    await expect
      .poll(() =>
        flags.evaluateAll((images) =>
          images.every((image) => {
            const style = getComputedStyle(image);
            return (
              image instanceof HTMLImageElement &&
              image.naturalWidth > 0 &&
              image.alt === '' &&
              image.width === image.height &&
              style.objectFit === 'cover' &&
              style.borderRadius === '50%'
            );
          }),
        ),
      )
      .toBe(true);
    await shot(page, 'sprachwahl');
    await page.keyboard.press('Escape');
    await expect(trigger).toBeFocused();
    await trigger.click();
    const search = dialog.getByRole('searchbox');
    await search.fill('inconnue');
    await expect(dialog.getByRole('status')).toBeVisible();
    await search.fill('espanol');
    await search.press('Enter');
    await expect(page.locator('html')).toHaveAttribute('lang', 'es');
    await page.goto('/hilfe');
    await expect(page.locator('html')).toHaveAttribute('lang', 'es');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('¿Cómo podemos');
    await page.goto('/datenschutz');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Política de privacidad');
    await page.getByRole('button', { name: /Idioma · Español/ }).click();
    await expect(dialog.getByRole('button', { pressed: true })).toContainText('Español');
    await dialog.getByRole('button', { name: /Automático/ }).click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
    expect((await context.cookies(baseURL)).some((c) => c.name === 'locale')).toBe(false);
    await page.reload();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Politique de confidentialité');
  });
});
for (const [region, headline] of [
  ['fr-CA', 'Vivez de votre travail.'],
  ['it-CH', 'Guadagna con il tuo lavoro.'],
  ['es-MX', 'Vive de tu trabajo.'],
  ['pt-BR', 'Viva do seu trabalho.'],
  ['nl-BE', 'Verdien met je werk.'],
] as const) {
  test.describe(region, () => {
    test.use({ locale: region });
    test('zeigt die Startseite in der Gerätesprache', async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto('/');
      await expect(page.locator('html')).toHaveAttribute('lang', region.slice(0, 2));
      await expect(page.locator('h1')).toContainText(headline);
      await page.evaluate(() => document.fonts.ready);
      await shot(page, 'start-' + region);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        page.viewportSize()!.width,
      );
    });
  });
}
