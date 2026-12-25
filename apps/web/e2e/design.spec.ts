import type { Page } from '@playwright/test';
import { expect, expectAccessible, openArea, PHOTO, shot, test } from './helpers';

const look = (page: Page, selector = '.cpage') =>
  page
    .locator(selector)
    .first()
    .evaluate((element) => {
      const { backgroundColor, color, colorScheme } = getComputedStyle(element);
      const name = getComputedStyle(element.querySelector('.cp-name')!);
      return {
        backgroundColor,
        color,
        colorScheme,
        font: name.fontFamily.split(',')[0]!.replace(/["']/g, ''),
      };
    });

test('gestaltet die Seite mit Farben, Schrift und Logo', async ({ page }) => {
  test.setTimeout(120_000);
  await openArea(page);
  await page.goto('/studio/einstellungen');
  await page.getByRole('link', { name: 'Zum Design' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Design' })).toBeVisible();
  const status = page.locator('.save-note');
  // Eine Änderung ist gesichert, sobald die Antwort da ist, nicht schon beim Warten darauf.
  const save = async (change: () => Promise<unknown>) => {
    const done = page.waitForResponse((r) => r.url().endsWith('/theme') && r.request().method() === 'PATCH');
    await change();
    expect((await done).status()).toBe(200);
    await expect(status).toHaveText('Gespeichert');
  };
  await expectAccessible(page);
  await shot(page, '90-design', true);

  // Fest dunkel: Die Vorschau löst alle Farben neu auf, das Studio darum herum bleibt hell.
  await save(() => page.getByRole('radio', { name: 'Immer dunkel' }).check());
  expect(await look(page)).toMatchObject({ backgroundColor: 'rgb(23, 25, 29)', colorScheme: 'dark' });
  await expectAccessible(page);

  await save(() => page.getByRole('switch', { name: /Eigener Hintergrund/ }).check());
  await save(() => page.getByRole('button', { name: 'Nachtblau' }).click());
  expect(await look(page)).toMatchObject({
    backgroundColor: 'rgb(16, 27, 51)',
    color: 'rgb(255, 255, 255)',
    colorScheme: 'dark',
  });
  await save(() => page.getByRole('radio', { name: 'Fraunces' }).check());
  await save(() => page.getByRole('radio', { name: 'Breites Titelbild' }).check());

  // Unlesbare Schrift wird gemeldet und nicht gesichert.
  await save(() => page.getByRole('switch', { name: /Eigene Schriftfarbe/ }).check());
  await page.getByRole('button', { name: 'Dunkelbraun' }).click();
  await expect(page.getByText('hebt sich zu wenig vom Hintergrund ab')).toBeVisible();
  await save(() => page.getByRole('switch', { name: /Eigene Schriftfarbe/ }).uncheck());

  await save(() => page.getByTestId('logo-file').setInputFiles(PHOTO));
  await expect(page.getByRole('img', { name: 'Logo' })).toBeVisible();
  await expectAccessible(page);
  await shot(page, '91-design-eigen', true);

  for (const [path, name] of [
    ['/seite', '92-seite-eigen'],
    ['/seite/ansicht', '93-ansicht-eigen'],
  ] as const) {
    await page.goto(path);
    expect(await look(page)).toMatchObject({ backgroundColor: 'rgb(16, 27, 51)' });
    await expect(page.locator('.cp-identity > .cp-logo + .cp-name')).toBeVisible();
    await expect(page.locator('.cp-tools .cp-logo')).toHaveCount(0);
    await expect(page.locator('.cp-logo')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expectAccessible(page);
    await shot(page, name, true);
  }
  expect((await look(page)).font).toBe('Fraunces Variable');
  await expect(page.getByText('Erstellt mit Ovateo')).toBeVisible();
});

test('zeigt jede Schrift lesbar in der Vorschau', async ({ page }) => {
  await openArea(page);
  await page.goto('/studio/design');
  for (const name of ['Newsreader', 'Space Grotesk', 'Nunito', 'Archivo', 'Ovateo']) {
    await page.getByRole('radio', { name: new RegExp(`^${name}`) }).check();
    await expect
      .poll(async () => (await look(page)).font)
      .toContain(name === 'Ovateo' ? 'Instrument Serif' : name);
    await expectAccessible(page);
    await shot(page, `94-schrift-${name}`);
  }
});

test('färbt ein SVG-Logo vor dem Seitennamen und stellt die Originalfarben wieder her', async ({ page }) => {
  test.setTimeout(90_000);
  await openArea(page);
  await page.goto('/studio/design');
  const file = page.getByTestId('logo-file');
  const svg = (content: string) => ({
    name: 'logo.svg',
    mimeType: 'image/svg+xml',
    buffer: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 60">${content}</svg>`),
  });
  await file.setInputFiles(svg('<script>throw Error()</script>'));
  await expect(page.getByText(/Dieses SVG lässt sich nicht laden/)).toBeVisible();
  await file.setInputFiles(
    svg('<circle cx="30" cy="30" r="30" fill="gold"/><circle cx="58" cy="30" r="22" fill="tomato"/>'),
  );
  const group = page.getByRole('group', { name: 'Logofarbe anpassen' });
  const toggle = group.getByRole('switch');
  await expect(toggle).toBeVisible({ timeout: 30_000 });
  const logo = page.locator('.cp-identity > .cp-logo');
  await expect(logo).toBeVisible();
  await expect(logo).toHaveJSProperty('naturalWidth', 1600);
  await expect(logo).toHaveJSProperty('naturalHeight', 1200);
  await toggle.check();
  await group.locator('input[type=color]').fill('#34abcd');
  await expect(logo.locator('span')).toHaveCSS('background-color', 'rgb(52, 171, 205)');
  await expect(page.locator('.save-note')).toHaveText('Gespeichert');
  await page.reload();
  await expect(toggle).toBeChecked();
  await expect(logo.locator('span')).toHaveCSS('background-color', 'rgb(52, 171, 205)');
  await expectAccessible(page);
  await shot(page, 'logo-svg', true);
  await page.goto('/seite/ansicht');
  await expect(logo.locator('span')).toHaveCSS('mask-image', /url\(.*display/);
  await expect(page.locator('.cp-logo + .cp-name')).toBeVisible();
  await shot(page, 'logo-ansicht');
  await page.goto('/studio/design');
  await toggle.uncheck();
  await expect(page.locator('.save-note')).toHaveText('Gespeichert');
  await page.reload();
  await expect(toggle).not.toBeChecked();
  await expect(page.locator('.cp-identity img.cp-logo')).toBeVisible();
  await file.setInputFiles(PHOTO);
  await expect(group).toHaveCount(0, { timeout: 30_000 });
  await page.getByRole('button', { name: 'Logo entfernen' }).click();
  await expect(logo).toHaveCount(0);
});
