import { expect, expectAccessible, newEmail, openArea, send, shot, signIn, test } from './helpers';

test('markiert Beta im Seitentitel, beim Vereinsheft und im Studio-Menü', async ({ page, isMobile }) => {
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

  if (isMobile) await page.locator('.fan > .dock').getByRole('button', { name: 'Mehr' }).click();
  const fanMenu = page.locator(isMobile ? '.fan-more-body' : '.side-nav');
  await expect(fanMenu.getByRole('link', { name: 'Video-Calls' })).toHaveAttribute('aria-current', 'page');
  await expect(fanMenu.getByRole('link', { name: 'Video-Calls' }).locator('.beta-badge')).toHaveCount(0);
  await page.goto('/mein-heft');
  if (isMobile) await page.locator('.fan > .dock').getByRole('button', { name: 'Mehr' }).click();
  const badge = fanMenu.getByRole('link', { name: 'Mein Vereinsheft' }).locator('.beta-badge');
  await expect(badge).toBeVisible();
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(badge).toHaveCSS('color', 'rgb(255, 255, 255)');
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(badge).toHaveCSS('color', 'rgb(0, 0, 0)');

  await page.goto('/studio');
  await expect(status).toHaveCount(0);
  if (isMobile) await page.getByRole('button', { name: 'Mehr', exact: true }).click();
  const nav = page.locator(isMobile ? '.more-list' : '.side-nav');
  await nav.getByRole('button', { name: 'Inhalte' }).click();
  await expect(nav.locator('a[href="/studio/vereinsheft"] .beta-badge')).toBeVisible();
  await nav.getByRole('button', { name: 'Meine Seite' }).click();
  for (const href of studio.slice(1))
    await expect(nav.locator(`a[href="${href}"] .beta-badge`)).toBeVisible();
  await expect(nav.locator('.beta-badge')).toHaveCount(2);
});

test('klappt die Seitenleiste und ihre Kategorien ein und merkt es sich', async ({
  page,
  isMobile,
  browserName,
}) => {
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

  // Auf der Startseite ist zunächst alles kompakt.
  const group = (name: string) => nav.getByRole('button', { name, exact: true });
  await expect(nav.locator('.nav-group')).toHaveText([
    'Inhalte',
    'Community & Live',
    'Verkauf',
    'Wachstum',
    'Meine Seite',
    'Verwaltung',
  ]);
  await expect(group('Inhalte')).toHaveAttribute('aria-expanded', 'false');
  await expect(group('Meine Seite')).toHaveAttribute('aria-expanded', 'false');
  await expect(nav.getByRole('link', { name: 'Design' })).toHaveCount(0);
  await expectAccessible(page);
  await shot(page, '220-seitenleiste');
  await group('Inhalte').click();
  await expect(nav.getByRole('link', { name: 'Kalender' })).toBeVisible();
  await group('Meine Seite').click();
  await expect(nav.locator('.nav-group[aria-expanded="true"]')).toHaveText('Meine Seite');
  await expect(nav.getByRole('link', { name: 'Kalender' })).toHaveCount(0);
  await nav.getByRole('link', { name: 'Design' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Design' })).toBeVisible();
  await expect(group('Inhalte')).toHaveAttribute('aria-expanded', 'false');

  // Zugeklappt bleibt die offene Seite stehen, auch nach dem Neuladen.
  await group('Meine Seite').click();
  await page.reload();
  await expect(group('Meine Seite')).toHaveAttribute('aria-expanded', 'false');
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
  for (const name of ['Beiträge', 'Angebote', 'Favoriten bearbeiten']) {
    await page.keyboard.press(browserName === 'webkit' && process.platform === 'darwin' ? 'Alt+Tab' : 'Tab');
    await expect(tip).toHaveText(name);
  }
  await group('Meine Seite').click();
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

test('wählt bis zu drei Studio-Favoriten und berücksichtigt abgeschaltete Funktionen', async ({
  page,
  isMobile,
}) => {
  test.setTimeout(75_000);
  await openArea(page);
  await send(page, 'PATCH', '/creators/me/features/inbox', { enabled: true });
  await send(page, 'PATCH', '/creators/me/features/stream_tools', { enabled: true });
  const nav = page.locator(isMobile ? '.more-list' : '.side-nav');
  const favorites = nav.locator('.studio-favorites');
  const edit = favorites.getByRole('button', { name: 'Favoriten bearbeiten' });
  const picker = page.getByRole('dialog', { name: 'Favoriten bearbeiten' });
  const open = async () => {
    await page.goto('/studio');
    if (isMobile) await page.locator('.dock').getByRole('button', { name: 'Mehr', exact: true }).click();
    await expect(edit).toBeVisible();
  };
  await open();
  await expect(
    page.locator(isMobile ? '.dock' : '.studio-quick').getByRole('link', { name: 'Postfach' }),
  ).toBeVisible();
  await nav.getByRole('button', { name: 'Community & Live' }).click();
  await expect(nav.getByRole('link', { name: 'Kanäle' })).toBeVisible();
  await expect(nav.getByRole('link', { name: 'Stream-Alerts' })).toBeVisible();
  await edit.click();
  await expect(picker).toBeVisible();
  const choice = (name: string) => picker.getByRole('checkbox', { name, exact: true });
  await expect(choice('Start')).toHaveCount(0);
  await expect(choice('Postfach')).toHaveCount(0);
  await choice('Kalender').check();
  await choice('Sammlungen').check();
  await picker.getByRole('searchbox').fill('kanale');
  await choice('Kanäle').check();
  await picker.getByRole('searchbox').fill('');
  await expect(choice('Beiträge')).toBeDisabled();
  await expectAccessible(page);
  await shot(page, 'studio-favoriten-auswahl');
  await picker.getByRole('button', { name: 'Speichern' }).click();
  await expect(favorites.getByRole('link')).toHaveText(['Kalender', 'Sammlungen', 'Kanäle']);
  await open();
  await expect(favorites.getByRole('link')).toHaveText(['Kalender', 'Sammlungen', 'Kanäle']);
  await nav.getByRole('button', { name: 'Inhalte' }).click();
  await expect(nav.getByRole('link', { name: 'Kalender' })).toHaveCount(1);
  await page.emulateMedia({ colorScheme: 'dark' });
  await expectAccessible(page);
  await shot(page, 'studio-favoriten-dunkel');
  await edit.click();
  await picker.getByRole('button', { name: 'Kalender entfernen' }).click();
  await picker.getByRole('button', { name: 'Abbrechen' }).click();
  await expect(favorites.getByRole('link')).toHaveCount(3);
  await edit.click();
  await choice('Sammlungen').uncheck();
  await picker.getByRole('button', { name: 'Speichern' }).click();
  await expect(nav.locator('.studio-sections').getByRole('link', { name: 'Sammlungen' })).toBeVisible();
  await send(page, 'PATCH', '/creators/me/features/stream_tools', { enabled: false });
  await open();
  await expect(favorites.getByRole('link')).toHaveText(['Kalender']);
  await expect(nav.getByRole('link', { name: 'Kanäle' })).toHaveCount(0);
  if (!isMobile) {
    await page.getByRole('button', { name: 'Seitenleiste einklappen' }).click();
    await favorites.getByRole('button', { name: 'Favoriten', exact: true }).click();
    await expect(favorites.getByRole('link', { name: 'Kalender' })).toBeInViewport({ ratio: 1 });
  }
  await favorites.getByRole('link', { name: 'Kalender' }).click();
  await expect(page).toHaveURL('/studio/kalender');
});

test('hält die Verwaltung beim Blättern durch lange Studio-Kategorien unten', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Die Verwaltung liegt auf dem Handy unter Mehr.');
  await openArea(page);
  await page.setViewportSize({ width: 1280, height: 670 });
  await page.goto('/studio');
  const nav = page.locator('.side-nav');
  const management = nav.getByRole('button', { name: 'Verwaltung' });
  const position = await management.boundingBox();
  await nav.getByRole('button', { name: 'Verkauf', exact: true }).click();
  await nav.getByRole('link', { name: 'Kooperationen' }).scrollIntoViewIfNeeded();
  await expect(management).toBeInViewport({ ratio: 1 });
  expect((await management.boundingBox())!.y).toBeCloseTo(position!.y, 0);
  await management.click();
  await expect(nav.locator('.nav-group[aria-expanded="true"]')).toHaveText('Verwaltung');
  await expect(nav.getByRole('link', { name: 'Kooperationen' })).toHaveCount(0);
  await expect(nav.getByRole('link', { name: 'Einstellungen' })).toBeInViewport({ ratio: 1 });
  // Ein Direktlink soll die richtige Kategorie zeigen, auch wenn zuvor eine andere offen war.
  await page.goto('/studio/kalender');
  await expect(nav.locator('.nav-group[aria-expanded="true"]')).toHaveText('Inhalte');
  await expect(nav.getByRole('link', { name: 'Kalender' })).toHaveAttribute('aria-current', 'page');
  await management.click();
  await expect(nav.locator('.nav-group[aria-expanded="true"]')).toHaveText('Verwaltung');
  await expect(nav.getByRole('button', { name: 'Inhalte' })).toHaveClass(/\bhere\b/);
});

test('Mitgliedermenü mit vier Hauptzielen, Belegen und Kontomenü', async ({ page, isMobile }) => {
  await openArea(page);
  await page.goto('/uebersicht');
  const side = page.locator('.fan .side-nav');
  const dock = page.locator('.fan > .dock');
  const primary = isMobile ? dock : side;
  const more = dock.getByRole('button', { name: 'Mehr' });
  const sheet = page.getByRole('dialog', { name: 'Mehr', exact: true });
  const profile = page.getByRole('button', { name: /Konto & Sprache/ });
  await expect(primary.locator(':scope > a')).toHaveText(['Start', 'Entdecken', 'Bibliothek', 'Postfach']);
  await expect(primary.getByRole('link', { name: 'Start', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await expect(page.getByRole('banner').getByRole('link', { name: 'Deine Seite' })).toHaveAttribute(
    'href',
    '/seite',
  );
  await expectAccessible(page);
  await shot(page, 'mitgliedermenue');
  if (isMobile) {
    await more.click();
    await expect(sheet).toBeVisible();
    await expect(sheet.getByRole('link', { name: 'Kooperationen' })).toHaveAttribute(
      'href',
      '/kooperationen',
    );
    await expectAccessible(page);
    await shot(page, 'mitgliedermenue-mehr');
    await page.keyboard.press('Escape');
    await expect(more).toBeFocused();
    await more.click();
  } else {
    const personal = side.getByRole('button', { name: 'Mein Bereich' });
    const creators = side.getByRole('button', { name: 'Mit Creatorn' });
    await expect(personal).toHaveAttribute('aria-expanded', 'true');
    await expect(creators).toHaveAttribute('aria-expanded', 'false');
    await creators.click();
    await expect(personal).toHaveAttribute('aria-expanded', 'false');
    await expect(side.getByRole('link', { name: 'Kooperationen' })).toHaveAttribute('href', '/kooperationen');
    await personal.click();
  }
  await (isMobile ? sheet : side).getByRole('link', { name: 'Käufe & Belege' }).click();
  await expect(page).toHaveURL('/kaeufe');
  await expect(sheet).toBeHidden();
  await expect(page.getByRole('heading', { level: 1, name: 'Käufe & Belege' })).toBeVisible();
  if (isMobile) {
    await expect(more).toHaveClass(/here/);
    await more.click();
    await expect(sheet.getByRole('link', { name: 'Käufe & Belege' })).toHaveAttribute('aria-current', 'page');
  } else {
    await side.getByRole('button', { name: 'Mit Creatorn' }).click();
    await expect(side.getByRole('link', { name: 'Käufe & Belege' })).toHaveAttribute('aria-current', 'page');
    await profile.click();
    await expectAccessible(page);
  }
  const account = isMobile ? sheet : page.locator('.fan-profile');
  await expect(account.getByRole('link', { name: 'Konto' })).toHaveAttribute('href', '/konto');
  await account.getByRole('button', { name: /Deutsch/ }).click();
  await expect(page.getByRole('searchbox')).toBeVisible();
  await page.keyboard.press('Escape');
  if (isMobile) {
    await sheet.getByRole('button', { name: 'Schliessen' }).click();
    await more.click();
  } else await profile.click();
  await account.getByRole('link', { name: 'Konto' }).click();
  await expect(page).toHaveURL('/konto');
  await expect(page.getByRole('heading', { level: 1, name: 'Dein Konto' })).toBeVisible();
});

test('meldet über das separate Symbol im Mitgliedermenü ab', async ({ page, isMobile }) => {
  await signIn(page, newEmail());
  await expect(page).toHaveURL('/uebersicht');
  if (isMobile) await page.locator('.fan > .dock').getByRole('button', { name: 'Mehr' }).click();
  const profile = page.locator(isMobile ? '.fan-account' : '.fan-profile');
  const button = profile.getByRole('button', { name: 'Abmelden', exact: true });
  await expect(button).toHaveText('');
  await expect(button.locator('svg')).toBeVisible();
  await button.click();
  await expect(page).toHaveURL('/anmelden');
  await page.goto('/konto');
  await expect(page).toHaveURL('/anmelden?weiter=%2Fkonto');
});
