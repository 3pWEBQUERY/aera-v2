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
    await expect(page.locator('.cp-logo')).toBeVisible();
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
