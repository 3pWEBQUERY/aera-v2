import type { Page } from '@playwright/test';
import { expect, expectAccessible, newEmail, openArea, PHOTO, shot, signIn, test } from './helpers';

const background = (page: Page) =>
  page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);
const LIGHT = 'rgb(244, 245, 247)';
const DARK = 'rgb(16, 17, 20)';
const saved = (page: Page) => expect(page.locator('.toast')).toHaveText('Gespeichert');

/** Lage und Rand des Profilbilds und Lage des Namens, gemessen ab der Ecke des Titelbilds. */
async function faceAndName(page: Page) {
  await expect(page.locator('.cover-frame > img')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  return page.locator('.cp-hero').evaluate((hero) => {
    const from = hero.getBoundingClientRect();
    const face = hero.querySelector('.cp-ava')!;
    const box = (element: Element) => {
      const { x, y, height } = element.getBoundingClientRect();
      return [x - from.x, y - from.y, height].map(Math.round);
    };
    return {
      face: box(face),
      border: getComputedStyle(face).boxShadow,
      name: box(hero.querySelector('.cp-name')!),
    };
  });
}

test('stellt die Farben für das ganze Konto um', async ({ page }) => {
  await signIn(page, newEmail());
  await expect(page).toHaveURL('/uebersicht');
  await page.goto('/konto/darstellung');
  await expect(page.getByRole('radio', { name: 'System' })).toBeChecked();
  // Ohne eigene Seite gibt es nichts zu gestalten, und der Weg hinaus führt in den Mitgliederbereich.
  await expect(page.getByRole('radio')).toHaveCount(3);
  await expect(page.getByRole('link', { name: 'Zu deinem Bereich' })).toHaveAttribute('href', '/uebersicht');
  expect(await background(page)).toBe(LIGHT);

  await page.getByRole('radio', { name: 'Dunkel' }).check();
  await saved(page);
  expect(await background(page)).toBe(DARK);
  await expectAccessible(page);
  await page.reload();
  await expect(page.getByRole('radio', { name: 'Dunkel' })).toBeChecked();
  expect(await background(page)).toBe(DARK);

  // Hell bleibt hell, auch wenn das Gerät dunkel eingestellt ist; System folgt ihm.
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.getByRole('radio', { name: 'Hell' }).check();
  await saved(page);
  expect(await background(page)).toBe(LIGHT);
  await page.goto('/konto/profil');
  expect(await background(page)).toBe(LIGHT);
  await page.goto('/konto/darstellung');
  await page.getByRole('radio', { name: 'System' }).check();
  await saved(page);
  expect(await background(page)).toBe(DARK);

  // Scheitert das Speichern, gilt wieder die alte Wahl.
  await page.route('**/v1/me', (route) => route.abort());
  await page.getByRole('radio', { name: 'Hell' }).click();
  await expect(page.locator('.err').filter({ hasText: /./ })).toBeVisible();
  await expect(page.getByRole('radio', { name: 'System' })).toBeChecked();
  expect(await background(page)).toBe(DARK);
});

test('zeigt die eigene Seite mit breitem Titelbild und Reitern', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await openArea(page);
  await expect(page.getByRole('navigation', { name: 'Abschnitte' })).toHaveCount(0);
  await page
    .getByRole('textbox', { name: 'Kurzbeschreibung' })
    .fill('Licht, Farbe und der Weg zum Heimstudio');
  await page.getByRole('button', { name: 'Text schreiben' }).click();
  await page.getByRole('textbox', { name: 'Text zu «Über mich»' }).fill('Ich bin Mira.\n'.repeat(12));
  await page.keyboard.press('Tab');
  await expect(page.locator('.save-note')).toHaveText('Gespeichert');
  for (const kind of ['Erster Beitrag', 'Zweiter Beitrag']) {
    await page.goto('/seite?aufgabe=first_post');
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Titel').fill(kind);
    await dialog.getByLabel('Text', { exact: true }).fill('Hallo zusammen');
    await dialog.getByRole('button', { name: 'Veröffentlichen' }).click();
    await expect(dialog).toBeHidden();
    await expect(page.locator('.editing .cp-main')).toContainText(kind);
  }

  await page.goto('/konto/darstellung');
  await page.getByRole('radio', { name: 'Breites Titelbild' }).check();
  await saved(page);
  await expectAccessible(page);
  await shot(page, '80-darstellung');
  await page.getByRole('link', { name: 'Zu deiner Seite' }).click();
  await expect(page).toHaveURL('/seite');
  const tabs = page.getByRole('navigation', { name: 'Abschnitte' });
  await expect(tabs.getByRole('link')).toHaveText(['Start', 'Über mich', 'Angebote', 'Beiträge']);
  await expect(tabs.getByRole('link', { name: 'Start' })).toHaveAttribute('aria-current', 'true');
  await expectAccessible(page);
  await shot(page, '81-ohne-bild', true);
  await page.getByTestId('cover-file').setInputFiles(PHOTO);
  const cropDialog = page.getByRole('dialog', { name: 'Titelbild anpassen' });
  await expect(cropDialog).toBeVisible({ timeout: 30_000 });
  await cropDialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByRole('button', { name: 'Titelbild ändern' })).toBeVisible({ timeout: 30_000 });
  await page.getByTestId('avatar-file').setInputFiles(PHOTO);
  await page
    .getByRole('dialog', { name: 'Profilbild anpassen' })
    .getByRole('button', { name: 'Speichern' })
    .click({ timeout: 30_000 });
  await expect(page.getByRole('button', { name: 'Profilbild ändern' })).toBeVisible({ timeout: 30_000 });
  await expectAccessible(page);
  await shot(page, '82-bearbeiten', true);

  const tools = page.locator('.cp-hero .image-tool');
  const hint = page.locator('.cp-hero .tooltip');
  await expect(tools).toHaveCount(7);
  await expect(tools).toHaveText(Array(7).fill(''));
  await expect(page.locator('.cp-hero button[title]')).toHaveCount(0);
  await tools.first().focus();
  // Auf dem Mac überspringt WebKit mit Tab allein die Schaltflächen.
  await page.keyboard.press(browserName === 'webkit' && process.platform === 'darwin' ? 'Alt+Tab' : 'Tab');
  await expect(tools.nth(1)).toBeFocused();
  await expect(hint).toHaveText('Titelbild anpassen');
  await expect(hint).toBeInViewport({ ratio: 1 });
  await shot(page, '82-werkzeuge');
  await page.keyboard.press('Escape');
  await expect(hint).toHaveCount(0);
  for (const tool of await tools.all()) {
    await tool.hover();
    await expect(hint).toHaveText((await tool.getAttribute('aria-label'))!);
    await expect(hint).toBeInViewport({ ratio: 1 });
  }
  await page.mouse.move(0, 0);
  await expect(hint).toHaveCount(0);

  // Mit einem eigenen «content» zeichnet Safari das Bild nicht.
  await expect(page.locator('.cover-frame > img')).toHaveCSS('content', 'normal');

  // Der Name steht unter dem Bild, nicht darauf.
  const picture = (await page.locator('.cover-frame > img').boundingBox())!;
  const name = (await page.getByRole('textbox', { name: 'Name der Seite' }).boundingBox())!;
  expect(name.y).toBeGreaterThanOrEqual(picture.y + picture.height);
  expect(picture.width / picture.height).toBeGreaterThan(1.8);

  // Ein Reiter springt zum Abschnitt, und dessen Titel liegt nicht unter dem Kopf.
  await tabs.getByRole('link', { name: 'Angebote' }).click();
  await expect(tabs.getByRole('link', { name: 'Angebote' })).toHaveAttribute('aria-current', 'true');
  await expect(tabs).toBeInViewport({ ratio: 1 });
  const bar = (await tabs.boundingBox())!;
  const title = (await page.getByRole('textbox', { name: /Abschnitts: Angebote/ }).boundingBox())!;
  expect(title.y).toBeGreaterThanOrEqual(bar.y + bar.height);
  const head = (await page.locator('.area-head').boundingBox())!;
  expect(bar.y).toBeGreaterThanOrEqual(head.y + head.height - 1);
  await shot(page, '83-reiter');

  // Profilbild und Name stehen beim Bearbeiten genau dort, wo Fans sie sehen.
  const screen = page.viewportSize()!;
  for (const [width, name] of [
    [screen.width, ''],
    [390, '-schmal'],
  ] as const) {
    await page.setViewportSize({ width, height: screen.height });
    await page.goto('/seite');
    const own = await faceAndName(page);
    await shot(page, `82-kopf${name}`);
    await page.goto('/seite/ansicht');
    expect(own).toEqual(await faceAndName(page));
    await shot(page, `84-kopf${name}`);
  }
  await page.setViewportSize(screen);

  await page.goto('/seite/ansicht');
  await expect(page.getByRole('heading', { level: 1, name: 'Mira Vale' })).toBeVisible();
  await expectAccessible(page);
  await shot(page, '84-fan', true);
  await page.goto('/seite/ansicht?breite=handy');
  await expectAccessible(page);
  await shot(page, '85-fan-schmal', true);
  await page.getByRole('link', { name: /Erster Beitrag/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Erster Beitrag' })).toBeVisible();
  await expectAccessible(page);

  await page.goto('/konto/darstellung');
  await page.getByRole('radio', { name: 'Dunkel' }).check();
  await saved(page);
  await shot(page, '86-darstellung-dunkel');
  for (const [path, name] of [
    ['/seite', '87-bearbeiten-dunkel'],
    ['/seite/ansicht', '88-fan-dunkel'],
  ] as const) {
    await page.goto(path);
    await expect(page.getByRole('navigation', { name: 'Abschnitte' })).toBeVisible();
    await expectAccessible(page);
    await shot(page, name, true);
  }
});

test('zeigt den Fokusrahmen nur bei Bedienung mit der Tastatur', async ({ page }) => {
  await openArea(page);
  await page.getByRole('link', { name: 'Studio', exact: true }).click();
  await expect(page).toHaveURL('/studio');
  await expect(page.getByRole('heading', { level: 1, name: 'Start' })).toBeVisible();
  await page.getByRole('button', { name: 'Erstellen', exact: true }).click();
  await page.getByRole('button', { name: /^Beitrag Text, Bilder/ }).click();
  const editor = page.getByRole('dialog');
  await editor.getByLabel('Titel').fill('Test');
  await shot(page, '89-feld');
  await page.keyboard.press('Escape');

  // Der Browser hält den Rahmen nach jedem Tastendruck für nötig, wir erst nach der Tabulatortaste.
  const stay = page.getByRole('button', { name: 'Weiter bearbeiten' });
  await expect(stay).toBeFocused();
  expect(await stay.evaluate((button) => button.matches(':focus-visible'))).toBe(true);
  await expect(stay).toHaveCSS('outline-color', 'rgba(0, 0, 0, 0)');
  await shot(page, '89-klick');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Shift+Tab');
  await expect(stay).toBeFocused();
  await expect(stay).not.toHaveCSS('outline-color', 'rgba(0, 0, 0, 0)');
  await shot(page, '89-tastatur');
});
