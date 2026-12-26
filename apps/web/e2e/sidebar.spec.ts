import { expect, expectAccessible, openArea, shot, test } from './helpers';

test('markiert die fünf Beta-Bereiche in Navigation und Seitentitel', async ({ page, isMobile }) => {
  test.setTimeout(90_000);
  await openArea(page);
  const heading = page.getByRole('heading', { level: 1 });
  const status = heading.getByRole('img', { name: 'Beta' });
  const studio = ['/studio/vereinsheft', '/studio/links', '/studio/domain'];
  const fan = ['/mein-heft', '/calls'];
  for (const path of [...studio, ...fan]) {
    await page.goto(path);
    await expect(status).toBeVisible();
    await expect(status).toHaveCSS('width', '54px');
    await expect(status).toHaveCSS('height', '20px');
    await shot(page, 'beta-' + path.split('/').pop());
  }

  const fanMenu = page.locator(isMobile ? '.owned' : '.side-nav');
  for (const href of fan) await expect(fanMenu.locator(`a[href="${href}"] .beta-badge`)).toBeVisible();
  await expect(fanMenu.locator('.beta-badge')).toHaveCount(fan.length);

  await page.goto('/studio');
  await expect(status).toHaveCount(0);
  if (isMobile) await page.getByRole('button', { name: 'Mehr', exact: true }).click();
  const nav = page.locator(isMobile ? '.more-list' : '.side-nav');
  await nav.getByRole('button', { name: 'Deine Seite' }).click();
  for (const href of studio) await expect(nav.locator(`a[href="${href}"] .beta-badge`)).toBeVisible();
  await expect(nav.locator('.beta-badge')).toHaveCount(studio.length);
});

test('klappt die Seitenleiste und ihre Kategorien ein und merkt es sich', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Auf dem Handy gibt es unten eine Leiste.');
  test.setTimeout(90_000);
  const problems: string[] = [];
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
  page.on('pageerror', (error) => problems.push(error.message));
  await openArea(page);
  await page.goto('/studio');
  const nav = page.getByRole('navigation', { name: 'Studio' }).filter({ visible: true });
  const side = page.locator('.side');
  const main = page.locator('main');

  // Zu Beginn sind nur die Inhalte offen.
  const group = (name: string) => nav.getByRole('button', { name });
  await expect(group('Inhalte')).toHaveAttribute('aria-expanded', 'true');
  await expect(group('Deine Seite')).toHaveAttribute('aria-expanded', 'false');
  await expect(nav.getByRole('link', { name: 'Design' })).toHaveCount(0);
  await expectAccessible(page);
  await shot(page, '220-seitenleiste');
  await group('Deine Seite').click();
  await group('Inhalte').click();
  await nav.getByRole('link', { name: 'Design' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Design' })).toBeVisible();
  await expect(group('Inhalte')).toHaveAttribute('aria-expanded', 'false');

  // Zugeklappt bleibt die offene Seite stehen, auch nach dem Neuladen.
  await group('Deine Seite').click();
  await page.reload();
  await expect(group('Deine Seite')).toHaveAttribute('aria-expanded', 'false');
  await expect(nav.getByRole('link', { name: 'Design' })).toHaveAttribute('aria-current', 'page');
  await expect(nav.getByRole('link', { name: 'Link-Seite' })).toHaveCount(0);

  // Eingeklappt bleiben die Symbole, und der Inhalt bekommt den Platz.
  const before = (await main.boundingBox())!;
  await page.getByRole('button', { name: 'Seitenleiste einklappen' }).click();
  await expect(side).toHaveCSS('width', '68px');
  const after = (await main.boundingBox())!;
  expect(after.x).toBe(68);
  expect(after.width).toBeGreaterThan(before.width);
  await expectAccessible(page);

  // Schon die Antwort des Servers ist eingeklappt, darum springt beim Laden nichts.
  expect(await (await page.request.get('/studio/design')).text()).toContain('data-rail="true"');
  await page.reload();
  await expect(side).toHaveCSS('width', '68px');

  // Der Name erscheint beim Darüberfahren und mit der Tabulatortaste.
  const tip = page.locator('.side-tip');
  await expect(async () => {
    await page.mouse.move(600, 400);
    await nav.getByRole('link', { name: 'Start' }).hover({ timeout: 1000 });
    await expect(tip).toHaveText('Start', { timeout: 1000 });
  }).toPass();
  await page.keyboard.press('Escape');
  await expect(tip).toHaveCount(0);
  await nav.getByRole('link', { name: 'Start' }).focus();
  await page.keyboard.press('Tab');
  await expect(tip).toHaveText('Inhalte');
  await group('Deine Seite').click();
  await expect(nav.locator('a[href="/studio/links"] .beta-badge')).toBeVisible();
  await page.keyboard.press('Escape');

  // Eine Kategorie öffnet ihre Punkte daneben, die unterste ganz im Fenster.
  await page.setViewportSize({ width: 1280, height: 620 });
  await group('Verwaltung').click();
  const last = nav.getByRole('link', { name: 'Creator einladen' });
  await expect(last).toBeInViewport({ ratio: 1 });
  await expectAccessible(page);
  await shot(page, '221-seitenleiste-eingeklappt');
  await page.keyboard.press('Escape');
  await expect(last).toBeHidden();
  await expect(group('Verwaltung')).toBeFocused();
  await group('Verwaltung').click();
  await nav.getByRole('link', { name: 'Einstellungen' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Einstellungen' })).toBeVisible();
  await side.getByRole('button', { name: 'Ansicht' }).click();
  await expect(side.getByRole('link', { name: 'Seite', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'Seitenleiste ausklappen' }).click();
  await expect(side).toHaveCSS('width', '240px');
  expect(problems).toEqual([]);
});

test('ordnet auch unter «Mehr» nach Kategorien', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'Am Computer steht alles in der Seitenleiste.');
  await openArea(page);
  await page.goto('/studio');
  const dialog = page.getByRole('dialog');
  await page.getByRole('button', { name: 'Mehr', exact: true }).click();
  await dialog.getByRole('button', { name: 'Wachstum' }).click();
  await expect(dialog.getByRole('link', { name: 'Auswertungen' })).toBeVisible();
  await expectAccessible(page);
  await shot(page, '222-mehr');
  await dialog.getByRole('link', { name: 'Auswertungen' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Auswertungen' })).toBeVisible();
  await expect(dialog).toHaveCount(0);
});
