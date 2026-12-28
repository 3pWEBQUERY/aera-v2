import {
  clickUntil,
  expect,
  expectAccessible,
  isolateRequests,
  newEmail,
  openArea,
  openSection,
  publishPage,
  shot,
  signIn,
  sound,
  test,
} from './helpers';

test('lässt Fans reagieren, kommentieren und antworten', async ({ page, browser }) => {
  test.setTimeout(120_000);
  const handle = await openArea(page);
  await publishPage(page);
  const post = `/c/${handle}/beitrag/hallo`;

  const fan = await (
    await browser.newContext({
      locale: 'de-CH',
      baseURL: 'http://localhost:3100',
      viewport: page.viewportSize(),
    })
  ).newPage();
  await isolateRequests(fan.context(), new URL(page.url()).origin);
  await fan.goto(post);
  await expect(fan.getByRole('link', { name: 'Melde dich an,' })).toHaveAttribute('href', /anmelden/);
  await signIn(fan, newEmail());
  await expect(fan).toHaveURL('/uebersicht');
  await fan.goto(`${post}?ansicht=persoenlich`);
  const actions = fan.getByRole('group', { name: 'Reaktionen' }).first();
  const like = actions.getByRole('button', { name: 'Gefällt mir' });
  await expect(async () => {
    if ((await like.getAttribute('aria-pressed')) === 'false') await like.click();
    await expect(like).toHaveAttribute('aria-pressed', 'true', { timeout: 500 });
  }).toPass();
  await expect(like).toContainText('1');
  await expect(like).toHaveAttribute('aria-disabled', 'false');
  await fan.getByRole('button', { name: 'Reaktionen', exact: true }).click();
  const applause = fan.getByRole('button', { name: 'Applaus' });
  await applause.click();
  await expect(like).toContainText('2');
  await expect(like).toHaveAttribute('aria-pressed', 'true');
  const recommend = actions.getByRole('button', { name: 'Beitrag weiterempfehlen' });
  await recommend.click();
  const share = fan.getByRole('dialog', { name: 'Beitrag weiterempfehlen' });
  const link = await share.getByRole('link', { name: 'X', exact: true }).getAttribute('href');
  const publicPost = new URL('/beitrag/hallo', fan.url());
  publicPost.hostname = `${handle}.${publicPost.hostname}`;
  expect(new URL(link!).searchParams.get('url')).toBe(publicPost.href);
  await fan.keyboard.press('Escape');
  await expect(recommend).toBeFocused();
  await actions.getByRole('link', { name: 'Kommentare' }).click();
  await expect(fan.getByRole('heading', { name: 'Kommentare', exact: true })).toBeFocused();

  await fan.getByLabel('Schreib einen Kommentar').fill('Der Einstieg gefällt mir.\nMehr davon!');
  await fan.getByRole('button', { name: 'Kommentieren' }).click();
  await expect(fan.getByText('Zum Kommentieren braucht es einen Namen.')).toBeVisible();
  await fan.getByLabel('Dein Name').fill('Lea Brunner');
  await fan.getByRole('button', { name: 'Kommentieren' }).click();
  await expect(fan.getByRole('heading', { name: 'Ein Kommentar' })).toBeVisible();
  await expect(actions.getByRole('link', { name: 'Ein Kommentar' })).toContainText('1');
  await expect(fan.getByLabel('Dein Name')).toBeHidden();
  await fan.getByLabel('Schreib einen Kommentar').fill('Wann kommt der nächste?');
  await fan.getByRole('button', { name: 'Kommentieren' }).click();
  await expect(fan.getByRole('heading', { name: '2 Kommentare' })).toBeVisible();

  // Der Creator antwortet, pinnt an und verbirgt.
  await page.goto(post);
  await page.getByRole('button', { name: 'Lea Brunner antworten' }).last().click();
  await page.getByRole('textbox', { name: 'Lea Brunner antworten' }).fill('Danke dir, bald!');
  await page.getByRole('button', { name: 'Antworten', exact: true }).click();
  await expect(page.getByText('Danke dir, bald!')).toBeVisible();
  const more = page.getByRole('button', { name: 'Mehr zum Kommentar von Lea Brunner' });
  await more.first().click();
  await page.locator('.comments').getByRole('link', { name: 'Melden' }).first().click();
  await expect(page.getByText('Kommentar zu «', { exact: false })).toBeVisible();
  await page.goBack();
  const pin = page.getByRole('button', { name: 'Anpinnen' });
  await clickUntil(more.last(), () => expect(pin).toBeVisible({ timeout: 2000 }));
  await pin.click();
  await expect(page.getByText('Angepinnt')).toBeVisible();
  await expectAccessible(page);
  await more.last().click();
  await page.getByRole('button', { name: 'Verbergen' }).click();
  await expect(page.getByText('Verborgen. Nur der Creator')).toBeVisible();
  await expect(page.getByRole('heading', { name: '2 Kommentare' })).toBeVisible();

  await fan.reload();
  await expect(fan.getByRole('listitem').first()).toContainText('Der Einstieg gefällt mir.');
  await expect(fan.getByText('Danke dir, bald!')).toBeVisible();
  await shot(fan, '90-kommentare', true);
  await fan.emulateMedia({ colorScheme: 'dark' });
  await expectAccessible(fan);
  await shot(fan, '91-kommentare-dunkel', true);

  await fan.getByRole('button', { name: 'Mehr zum Kommentar von Lea Brunner' }).first().click();
  await fan.getByRole('button', { name: 'Bearbeiten' }).click();
  await fan.getByLabel('Bearbeiten').fill('Der Schluss gefällt mir.');
  await fan.getByRole('button', { name: 'Speichern' }).click();
  await expect(fan.getByText('Der Schluss gefällt mir.')).toBeVisible();
  await expect(fan.getByText('bearbeitet')).toBeVisible();
  await fan.getByRole('button', { name: 'Mehr zum Kommentar von Lea Brunner' }).first().click();
  await fan.getByRole('button', { name: 'Löschen' }).click();
  await fan.getByRole('dialog').getByRole('button', { name: 'Löschen' }).click();
  await expect(fan.getByText('Der Schluss gefällt mir.')).toBeHidden();
  await expect(fan.getByRole('heading', { name: 'Kommentare', exact: true })).toBeFocused();

  // Der Creator schaltet die Kommentare zu diesem Beitrag aus.
  await page.goto('/studio/beitraege');
  const dialog = page.getByRole('dialog');
  await expect(async () => {
    await page
      .getByRole('button', { name: /^Hallo/ })
      .first()
      .click({ timeout: 1000 });
    await expect(dialog).toBeVisible({ timeout: 1000 });
  }).toPass();
  const allowed = dialog.getByLabel('Kommentare erlauben');
  await expect(allowed).toBeChecked();
  await allowed.uncheck();
  await expectAccessible(page);
  await shot(page, '92-kommentare-aus');
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(dialog).toBeHidden();
  await fan.goto(post);
  await expect(fan.getByRole('heading', { name: 'Hallo' })).toBeVisible();
  await expect(fan.getByLabel('Schreib einen Kommentar')).toBeHidden();
  await expect(actions.getByRole('link', { name: /Kommentar/ })).toHaveCount(0);
});

test('sammelt in der Bibliothek, wem ein Fan folgt, und setzt Angefangenes fort', async ({
  page,
  browser,
}) => {
  test.setTimeout(120_000);
  const handle = await openArea(page);
  await publishPage(page);
  const dialog = page.getByRole('dialog');
  await page.goto('/studio');
  await page.getByRole('button', { name: 'Erstellen', exact: true }).click();
  await page.getByRole('button', { name: /^Beitrag Text, Bilder/ }).click();
  await dialog.getByRole('textbox', { name: 'Titel' }).fill('Nachtfahrt');
  await dialog.getByTestId('post-audio-file').setInputFiles(sound('demo.wav', 20));
  await expect(dialog.getByText(/0:20 · /)).toBeVisible();
  await dialog.getByText('Follower, kostenlos').click();
  await dialog.getByRole('button', { name: 'Veröffentlichen' }).click();
  await expect(dialog).toBeHidden();

  const fan = await (
    await browser.newContext({
      locale: 'de-CH',
      baseURL: 'http://localhost:3100',
      viewport: page.viewportSize(),
    })
  ).newPage();
  await isolateRequests(fan.context(), new URL(page.url()).origin);
  await signIn(fan, newEmail());
  await expect(fan).toHaveURL('/uebersicht');
  await fan.goto('/bibliothek');
  await expect(fan.getByText('Hier sammelt sich, was dir gehört')).toBeVisible();
  await expectAccessible(fan);
  await fan.goto(`/folgen/${handle}`);
  await fan.getByRole('button', { name: 'Kostenlos folgen' }).click();
  await expect(fan.getByRole('button', { name: 'Nicht mehr folgen' })).toBeVisible();

  await fan.goto('/bibliothek');
  await expect(fan.getByRole('heading', { name: 'Neu für dich' })).toBeVisible();
  await expect(fan.getByRole('link', { name: /Hallo/ })).toBeVisible();
  await expect(fan.getByRole('heading', { name: 'Weitermachen' })).toBeHidden();
  await fan.getByRole('link', { name: /Nachtfahrt/ }).click();
  await expect(fan).toHaveURL(/\/beitrag\/nachtfahrt$/);
  await fan.goto(`/c/${handle}/beitrag/nachtfahrt`);
  const player = fan.getByRole('region', { name: /^Audio/ });
  const saved = fan.waitForResponse((r) => r.url().includes('/library/progress/') && r.ok());
  await player.getByRole('button', { name: /^Abspielen/ }).click();
  const audio = fan.locator('audio');
  await expect.poll(() => audio.evaluate((a: HTMLAudioElement) => a.currentTime)).toBeGreaterThan(0);
  await player.getByRole('slider', { name: 'Stelle im Audio' }).fill('12');
  await player.getByRole('button', { name: /^Pause/ }).click();
  await saved;
  await fan.reload();
  await expect(player.getByText(/^0:1[1-4] \/ 0:20$/)).toBeVisible();
  await player.getByRole('button', { name: /^Abspielen/ }).click();
  await expect.poll(() => audio.evaluate((a: HTMLAudioElement) => a.currentTime)).toBeGreaterThan(11);
  await player.getByRole('button', { name: /^Pause/ }).click();

  await fan.goto('/bibliothek');
  await expect(fan.getByRole('heading', { name: 'Weitermachen' })).toBeVisible();
  await expect(fan.getByText(/noch 0:0\d/)).toBeVisible();
  await expectAccessible(fan);
  await shot(fan, '92-bibliothek', true);
  await fan.getByRole('navigation', { name: 'Creator' }).getByRole('link', { name: 'Mira Vale' }).click();
  await expect(fan.getByRole('heading', { name: 'Von Mira Vale' })).toBeVisible();
  await expect(fan.getByRole('link', { name: 'Zur Seite' })).toBeVisible();
  await fan.getByRole('searchbox', { name: 'Bibliothek durchsuchen' }).fill('hallo');
  await fan.keyboard.press('Enter');
  await expect(fan.getByRole('heading', { name: 'Suche nach «hallo»' })).toBeVisible();
  await expect(fan.getByRole('link', { name: /Nachtfahrt/ })).toBeHidden();
  await fan.emulateMedia({ colorScheme: 'dark' });
  await expectAccessible(fan);
  await shot(fan, '93-bibliothek-creator-dunkel', true);
});

test('stellt E-Mails und Mitteilungen je Creator und Art ein', async ({ page, browser }) => {
  test.setTimeout(120_000);
  const handle = await openArea(page);
  await publishPage(page);
  const fan = await (
    await browser.newContext({
      locale: 'de-CH',
      baseURL: 'http://localhost:3100',
      viewport: page.viewportSize(),
    })
  ).newPage();
  await isolateRequests(fan.context(), new URL(page.url()).origin);
  await signIn(fan, newEmail());
  await expect(fan).toHaveURL('/uebersicht');
  await openSection(fan, 'Benachrichtigungen');
  await expect(fan.getByText('Sobald du jemandem folgst')).toBeVisible();
  await fan.goto(`/folgen/${handle}`);
  await fan.getByRole('button', { name: 'Kostenlos folgen' }).click();
  await expect(fan.getByRole('button', { name: 'Nicht mehr folgen' })).toBeVisible();

  await fan.goto('/konto/benachrichtigungen');
  const group = fan.getByRole('group', { name: 'Mira Vale' });
  const posts = group.getByRole('checkbox', { name: 'Neue Beiträge: E-Mail' });
  await expect(posts).not.toBeChecked();
  await expect(async () => {
    // Ein Klick vor dem Laden der Skripte ändert nur das Häkchen.
    if (await posts.isChecked()) await posts.uncheck({ timeout: 500 });
    await posts.check({ timeout: 500 });
    await expect(fan.getByText('Gespeichert', { exact: true })).toBeVisible({ timeout: 1000 });
  }).toPass();
  const push = group.getByRole('checkbox', { name: 'Neue Beiträge: Mitteilung' });
  // Die E-Mail-Änderung schlägt erst fehl, nachdem die Mitteilung gespeichert wurde.
  const endpoint = '**/v1/me/notification-prefs';
  const saved = fan.waitForResponse((r) => r.url().endsWith('/me/notification-prefs') && r.ok());
  await fan.route(
    endpoint,
    async (route) => {
      await saved;
      await route.fulfill({ status: 500, json: { code: 'internal_error' } });
    },
    { times: 1 },
  );
  await posts.uncheck();
  await expect(posts).toBeDisabled();
  await push.uncheck();
  await saved;
  await expect(group.getByRole('alert')).toBeVisible();
  await expect(posts).toBeChecked();
  await expect(push).not.toBeChecked();
  await fan.reload();
  await expect(posts).toBeChecked();
  await expect(push).not.toBeChecked();
  await expect(group.getByRole('checkbox', { name: 'Antworten auf deine Kommentare: E-Mail' })).toBeChecked();
  await expectAccessible(fan);
  await shot(fan, '94-benachrichtigungen');
});

test('gibt die eigenen Daten heraus und plant die Löschung des Kontos', async ({ page }) => {
  await signIn(page, newEmail());
  await expect(page).toHaveURL('/uebersicht');
  await page.goto('/konto/datenschutz');
  const start = page.getByRole('button', { name: 'Datei anfordern' });
  await expect(async () => {
    if (await start.isVisible()) await start.click();
    await expect(page.getByText(/Wir stellen deine Datei|Bereit bis/)).toBeVisible({ timeout: 1000 });
  }).toPass();
  await expect(page.getByText(/^Bereit bis/)).toBeVisible({ timeout: 15_000 });
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Herunterladen' }).click();
  expect((await download).suggestedFilename()).toMatch(/^ovateo-daten-.*\.json$/);

  await page.getByRole('button', { name: 'Konto löschen …' }).click();
  await expectAccessible(page);
  await shot(page, '95-konto-loeschen');
  await page.getByRole('button', { name: 'Löschung beantragen' }).click();
  await expect(page.getByRole('heading', { name: /^Dein Konto wird am .* gelöscht$/ })).toBeFocused();
  await page.reload();
  await shot(page, '96-datenschutz', true);
  await page.getByRole('button', { name: 'Konto behalten' }).click();
  await expect(page.getByRole('heading', { name: 'Konto löschen' })).toBeFocused();
});

test('zeigt bei leeren Mitteilungen die Wege zu Creatorn und Einstellungen', async ({ page, isMobile }) => {
  await signIn(page, newEmail());
  await expect(page).toHaveURL('/uebersicht');
  await page.goto('/mitteilungen');
  const empty = page.getByRole('region', { name: 'Noch keine Mitteilungen' });
  await expect(empty).toBeVisible();
  await empty.locator('img').evaluate((img: HTMLImageElement) => img.decode());
  await expect(page.getByRole('button', { name: 'Alle als gelesen markieren' })).toHaveCount(0);
  await expect(empty.getByRole('link', { name: 'Creator entdecken' })).toHaveAttribute('href', '/entdecken');
  await expectAccessible(page);
  await shot(page, 'fan-notices-empty');

  if (isMobile) await page.setViewportSize({ width: 320, height: 667 });
  await page.emulateMedia({ colorScheme: 'dark' });
  await expectAccessible(page);
  await shot(page, 'fan-notices-empty-dark');
  const settings = empty.getByRole('link', { name: 'Mitteilungen anpassen' });
  if (isMobile) {
    const bottom = await settings.evaluate((link) => link.getBoundingClientRect().bottom);
    const dock = await page.locator('.dock').evaluate((nav) => nav.getBoundingClientRect().top);
    expect(bottom).toBeLessThanOrEqual(dock);
  }
  await settings.click();
  await expect(page).toHaveURL('/konto/benachrichtigungen');
  await expect(page.getByRole('heading', { name: 'Benachrichtigungen' })).toBeVisible();
});

test('zeigt alle sechs Fan-Übersichten mit Titelbild auch auf schmalen Bildschirmen', async ({
  page,
  isMobile,
}) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: isMobile ? 320 : 962, height: 825 });
  await page.emulateMedia({ colorScheme: isMobile ? 'dark' : 'light' });
  await signIn(page, newEmail());
  await expect(page).toHaveURL('/uebersicht');
  for (const path of ['entdecken', 'bibliothek', 'mitgliedschaften', 'kaeufe', 'anfragen', 'calls']) {
    await page.goto('/' + path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const art = page.locator('.fan-hero > img');
    await expect(art).toBeVisible();
    await art.evaluate((img: HTMLImageElement) => img.decode());
    await expectAccessible(page);
    await shot(page, 'fan-' + path);
    if (path === 'entdecken') {
      const bell = page.locator('.notice-bell');
      await bell.click();
      const menu = page.getByRole('dialog', { name: 'Mitteilungen' });
      await expect(menu.getByText('Noch keine Mitteilungen')).toBeVisible();
      await expectAccessible(page);
      const box = await menu.boundingBox();
      const anchor = await bell.boundingBox();
      expect(box!.y).toBeGreaterThan(anchor!.y + anchor!.height);
      expect(box!.x + box!.width).toBeLessThanOrEqual(page.viewportSize()!.width);
      await menu.getByRole('button', { name: 'Schliessen' }).click();
      await expect(menu).toBeHidden();
    }
  }
});
