import {
  addLiveChannel,
  endStreams,
  expect,
  expectAccessible,
  openArea,
  openVisitor,
  publishPage,
  setUpPayouts,
  shot,
  test,
} from './helpers';

test.use({ actionTimeout: 15_000 });

test('verknüpft Kanäle und zeigt den laufenden Stream auf der Seite', async ({ page, browser, baseURL }) => {
  test.setTimeout(120_000);
  const problems: string[] = [];
  page.on('pageerror', (e) => problems.push(e.message));
  const dialog = page.getByRole('dialog');
  const handle = await openArea(page);
  await publishPage(page);
  await setUpPayouts(page);

  await page.goto('/studio/kanaele');
  await page.getByRole('button', { name: 'Einschalten' }).click();
  await expect(page.getByText('Die Stream-Werkzeuge sind ausgeschaltet')).toBeHidden();
  await expect(page.getByRole('link', { name: 'YouTube verknüpfen' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Kick verknüpfen' })).toBeVisible();
  await expectAccessible(page);
  await shot(page, '84-kanaele-leer', true);

  // Bei Twitch bricht die Person ab und landet wieder im Studio. Das Ziel einer Weiterleitung fängt Playwright nicht
  // ab, darum steht die Seite von Twitch hier anstelle der Weiterleitung.
  await page.route('**/v1/integrations/twitch/start', async (route) => {
    const response = await route.fetch({ maxRedirects: 0 });
    const target = new URL(response.headers().location!);
    expect(target.host).toBe('id.twitch.tv');
    const asked = target.searchParams;
    expect(asked.get('client_id')).toBe('aera-e2e');
    const back = new URL(asked.get('redirect_uri')!);
    back.search = String(new URLSearchParams({ error: 'access_denied', state: asked.get('state')! }));
    await route.fulfill({
      status: 200,
      headers: { 'set-cookie': response.headers()['set-cookie']!, 'content-type': 'text/html' },
      body: `<a href="${back.href.replaceAll('&', '&amp;')}">Abbrechen</a>`,
    });
  });
  await page.getByRole('link', { name: 'Twitch verknüpfen' }).click();
  await page.getByRole('link', { name: 'Abbrechen' }).click();
  await expect(page.getByText('Du hast das Verknüpfen abgebrochen.')).toBeVisible();

  await addLiveChannel(handle, 'twitch', 'MiraTV');
  await addLiveChannel(handle, 'youtube', 'Mira Videos');
  await addLiveChannel(handle, 'kick', 'Mira Kick');
  await page.goto('/studio/kanaele');
  const twitch = page.getByRole('listitem').filter({ hasText: 'MiraTV' });
  await expect(twitch.getByText('Live', { exact: true })).toBeVisible();
  await expectAccessible(page);
  await shot(page, '84-kanaele', true);

  // Der Text der Antwort nimmt keine fremden Links an.
  await twitch.getByRole('button', { name: 'Text ändern' }).click();
  await dialog.getByLabel('Antwort').fill('Schau auf example.com vorbei');
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(dialog.getByText('Nimm die Adresse heraus.')).toBeVisible();
  await expect(dialog.getByLabel('Antwort')).toBeFocused();
  await dialog.getByLabel('Antwort').fill('Werde Mitglied:');
  await expectAccessible(page);
  await shot(page, '84-befehl');
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(dialog).toBeHidden();
  // Das Recht auf den Chat verlangt Twitch erst jetzt.
  await twitch.getByRole('switch', { name: /^Befehl im Chat/ }).click();
  await expect(dialog.getByRole('link', { name: 'Weiter zu Twitch' })).toHaveAttribute('href', /chat=1$/);
  await expectAccessible(page);
  await dialog.getByRole('button', { name: 'Abbrechen' }).click();

  const visitor = await openVisitor(browser, baseURL);
  visitor.on('pageerror', (e) => problems.push(e.message));
  const site = `http://${handle}.localhost:${new URL(baseURL!).port}`;
  await visitor
    .context()
    .route(/^https:\/\/(player\.twitch\.tv|www\.youtube-nocookie\.com)\//, (route) =>
      route.fulfill({ contentType: 'text/html', body: '<p>Player</p>' }),
    );
  await visitor.goto(site);
  const shown = visitor.getByRole('list', { name: 'Kanäle' });
  await expect(shown.getByRole('link', { name: 'MiraTV auf Twitch' })).toHaveAttribute(
    'href',
    'https://www.twitch.tv/mira',
  );
  await expect(shown.getByRole('link')).toHaveCount(3);
  await expect(shown).toHaveText('');
  await expect(shown.locator('a > svg')).toHaveCount(3);
  await expect(shown.getByRole('link', { name: 'Mira Kick auf Kick' })).toHaveAttribute(
    'href',
    'https://kick.com/mira',
  );
  for (const platform of ['twitch', 'youtube', 'kick']) {
    const logo = shown.locator(`.logo-${platform}`);
    await expect(logo).toBeVisible();
    await expect(logo.locator('rect')).toHaveCount(0);
    await expect(logo).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  }
  const live = visitor.getByRole('region', { name: 'Jetzt live' });
  await expect(live.getByText('MiraTV spielt')).toBeVisible();
  await expect(live.getByText('Mira Videos spielt')).toBeVisible();
  await expect(live.getByRole('link', { name: 'Mitglied werden' })).toBeVisible();
  await expectAccessible(visitor);
  await shot(visitor, '84-live', true);
  await expect(visitor.locator('iframe')).toHaveCount(0);
  await live.getByRole('button', { name: /^Stream von Twitch abspielen/ }).click();
  await expect(visitor.frameLocator('iframe[src*="twitch"]').getByText('Player')).toBeVisible();
  await expect(visitor.locator('iframe')).toHaveAttribute(
    'src',
    new RegExp(`&parent=${handle}\\.localhost$`),
  );

  // Aus dem Chat von Twitch führt kein Weg zu einem Stream anderswo.
  await visitor.goto(`${site}/?von=twitch`);
  await expect(live.getByText('MiraTV spielt')).toBeVisible();
  await expect(live.getByText('Mira Videos spielt')).toBeHidden();
  await expect(shown.getByRole('link')).toHaveCount(1);

  await twitch.getByRole('button', { name: 'Optionen für MiraTV' }).click();
  await twitch.getByRole('button', { name: 'Trennen' }).click();
  await dialog.getByRole('button', { name: 'Trennen' }).click();
  await expect(page.getByText('Kanal getrennt')).toBeVisible();
  await expect(twitch).toBeHidden();
  await visitor.goto(site);
  await expect(live.getByText('Mira Videos spielt')).toBeVisible();
  await expect(live.getByText('MiraTV spielt')).toBeHidden();

  // Ohne laufenden Stream bleibt der Kanal als Link stehen.
  await endStreams(handle);
  await visitor.goto(site);
  await expect(shown.getByRole('link', { name: 'Mira Videos auf YouTube' })).toBeVisible();
  await expect(live).toBeHidden();
  await expectAccessible(visitor);
  await shot(visitor, '84-kanaele-seite');
  await visitor.context().close();
  expect(problems).toEqual([]);
});
