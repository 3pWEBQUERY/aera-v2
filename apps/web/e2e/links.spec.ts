import {
  expect,
  expectAccessible,
  expectPageFooter,
  expectFullScreen,
  openArea,
  openCheckout,
  openVisitor,
  PHOTO,
  publishPage,
  send,
  shot,
  test,
} from './helpers';
import { openShop, visitor as shopVisitor } from './shop';

test('baut eine Link-Seite aus Bausteinen und zählt ihre Klicks', async ({ page, browser, baseURL }) => {
  test.setTimeout(180_000);
  const handle = await openArea(page);
  await publishPage(page);
  const short = `http://kurz.test:${new URL(baseURL!).port}/${handle}`;
  const saved = (change: () => Promise<unknown>) =>
    Promise.all([
      page.waitForResponse(
        (r) => r.url().includes('/pages/links') && r.request().method() === 'PATCH' && r.ok(),
      ),
      change(),
    ]);
  const dialog = page.getByRole('dialog');
  const add = async (kind: RegExp) => {
    await page.getByRole('button', { name: 'Baustein hinzufügen' }).click();
    await dialog.getByRole('button', { name: kind }).click();
    await expect(dialog).toBeHidden();
  };
  const paste = async (address: string) => {
    await page.getByRole('button', { name: 'Baustein hinzufügen' }).click();
    await dialog.getByLabel('Adresse einfügen').fill(address);
    await page.keyboard.press('Enter');
  };
  const block = (name: string) =>
    page.locator('.block').filter({ has: page.getByText(name, { exact: true }) });

  await page.goto('/studio/links');
  await expect(page.getByRole('heading', { level: 1, name: 'Link-Seite' })).toBeVisible();

  // Eine eingefügte Adresse wird zum passenden Baustein.
  await paste('kein Link');
  await expect(dialog.getByText('Diese Adresse stimmt noch nicht')).toBeVisible();
  await expectFullScreen(dialog);
  await expectAccessible(page);
  await shot(page, '95-links-neu');
  await dialog.getByLabel('Adresse einfügen').fill('instagram.com/miravale');
  await saved(() => page.keyboard.press('Enter'));
  await expect(page.getByLabel('Dienst')).toHaveValue('instagram');
  await page.getByRole('button', { name: 'Profil hinzufügen' }).click();
  await page.getByLabel('Dienst').nth(1).selectOption({ label: 'TikTok' });
  await page.getByLabel('Name oder Adresse').nth(1).fill('@miravale');
  await saved(() => page.keyboard.press('Tab'));
  await expect(page.getByLabel('Name oder Adresse').nth(1)).toHaveValue('https://www.tiktok.com/@miravale');
  await saved(() => paste('https://youtu.be/dQw4w9WgXcQ'));
  await expect(block('YouTube')).toBeVisible();

  await paste('shop.example/platte');
  await page.getByLabel('Titel', { exact: true }).fill('Neue Platte');
  await page.getByTestId('link-image').setInputFiles(PHOTO);
  await expect(page.getByRole('img', { name: 'Bild', exact: true })).toBeVisible();
  await saved(() => page.getByRole('radio', { name: 'Grosses Bild' }).check({ force: true }));
  await expectAccessible(page);
  await shot(page, '95-links-baustein', true);

  await paste('geheim.example/demo');
  await page.getByLabel('Titel', { exact: true }).fill('Demo für Eingeweihte');
  await page.getByRole('radio', { name: 'Code', exact: true }).check({ force: true });
  await expect(block('Demo für Eingeweihte').getByText('Unvollständig')).toBeVisible();
  await saved(() => page.getByLabel('Code', { exact: true }).last().fill('Mondlicht'));
  await expect(block('Demo für Eingeweihte').getByText('Gesperrt')).toBeVisible();

  await add(/^Termine/);
  await page.getByLabel('Was', { exact: true }).fill('Konzert im Moods');
  await page.getByLabel('Datum', { exact: true }).first().fill('2099-05-02');
  await saved(() => page.getByLabel('Wo (freiwillig)').fill('Zürich'));
  await add(/^Rabattcode/);
  await page.getByLabel('Titel', { exact: true }).fill('10 % auf alles');
  await saved(() => page.getByLabel('Code', { exact: true }).fill('MIRA10'));
  await add(/^Überschrift/);
  await saved(() => page.getByLabel('Titel', { exact: true }).fill('Später'));
  await page.getByText('Zeitplan').click();
  await saved(() => page.getByLabel('Ab Datum').fill('2099-01-01'));
  await expect(block('Später').getByText('Geplant')).toBeVisible();

  // Ordnen und Entfernen mit Rückgängig.
  const names = () => page.locator('.block-name strong').allTextContents();
  const up = page.getByRole('button', { name: 'Später nach oben' });
  await saved(() => up.click());
  expect((await names()).slice(-2)).toEqual(['Später', '10 % auf alles']);
  await saved(() => page.getByRole('button', { name: 'Entfernen', exact: true }).click());
  await expect(block('Später')).toHaveCount(0);
  await saved(() => page.getByRole('button', { name: 'Rückgängig' }).click());
  await expect(block('Später')).toBeVisible();

  await page.getByRole('button', { name: 'Aussehen', exact: true }).click();
  await saved(() => page.getByRole('button', { name: 'Nacht', exact: true }).click());
  await expectAccessible(page);
  await shot(page, '96-links-aussehen', true);
  await page.getByRole('button', { name: 'Teilen', exact: true }).click();
  await expect(page.getByText(`kurz.test:${new URL(baseURL!).port}/${handle}`)).toBeVisible();
  await expect(page.getByRole('img', { name: /^QR-Code zu/ })).toBeVisible();
  await expectAccessible(page);
  await shot(page, '96-links-teilen', true);

  // Besuch auf der kurzen Domain.
  const visitor = await openVisitor(browser, baseURL);
  await visitor.setViewportSize(page.viewportSize()!);
  const counted = (path: RegExp) =>
    visitor.waitForResponse((r) => path.test(r.url()) && r.request().method() === 'POST' && r.ok());
  await Promise.all([counted(/\/v1\/visits$/), visitor.goto(`${short}?utm_source=instagram`)]);
  await expect(visitor.getByRole('heading', { level: 1, name: 'Mira Vale' })).toBeVisible();
  await expect(visitor.getByRole('link', { name: 'TikTok' })).toHaveAttribute(
    'href',
    'https://www.tiktok.com/@miravale',
  );
  await expect(visitor.locator('.link-socials a')).toHaveCount(2);
  const follow = (await visitor.locator('.cp-act > :first-child').boundingBox())!;
  const socials = (await visitor.locator('.link-socials').boundingBox())!;
  expect(socials.x).toBeGreaterThan(follow.x + follow.width);
  expect(socials.y).toBeCloseTo(follow.y, 0);
  await expect(visitor.locator('.link-socials a').first()).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(visitor.getByText('Später')).toHaveCount(0);
  expect(await visitor.content()).not.toContain('geheim.example');
  await expectAccessible(visitor);
  await shot(visitor, '97-links', true);

  // Nichts lädt von YouTube, bevor jemand darauf tippt.
  await visitor.route(/youtube-nocookie\.com/, (route) => route.fulfill({ body: 'Player' }));
  await expect(visitor.locator('iframe')).toHaveCount(0);
  await Promise.all([
    counted(/\/link-blocks\/[^/]+\/clicks$/),
    visitor.getByRole('button', { name: /Auf YouTube abspielen/ }).click(),
  ]);
  await expect(visitor.frameLocator('iframe').getByText('Player')).toBeVisible();

  await visitor.route(/geheim\.example/, (route) => route.fulfill({ body: 'Willkommen' }));
  await visitor.getByRole('button', { name: /Demo für Eingeweihte/ }).click();
  await visitor.getByLabel('Code', { exact: true }).fill('falsch');
  await visitor.keyboard.press('Enter');
  await expect(visitor.getByText('Dieser Code stimmt nicht.')).toBeVisible();
  await expectAccessible(visitor);
  await visitor.getByLabel('Code', { exact: true }).fill('mondlicht');
  await visitor.keyboard.press('Enter');
  await expect(visitor.getByText('Willkommen')).toBeVisible();
  await visitor.context().close();

  await page.goto('/studio/links?teil=auswertung');
  await expect(page.getByText('Klicks je Baustein')).toBeVisible();
  await expect(page.locator('.shares').getByText('Demo für Eingeweihte')).toBeVisible();
  await expect(page.locator('.shares').getByText('Instagram')).toBeVisible();
  await expectAccessible(page);
  await shot(page, '98-links-auswertung', true);

  // Umleiten und wieder ausschalten.
  await page.getByRole('button', { name: 'Teilen', exact: true }).click();
  await page.getByRole('switch', { name: /Umleitung/ }).check();
  await page.getByLabel('Alle Besucher führen zu').fill('shop.example/heute');
  await saved(() => page.keyboard.press('Tab'));
  const moved = await page.request.get(`${baseURL}/links`, {
    headers: { host: `${handle}.localhost:${new URL(baseURL!).port}` },
    maxRedirects: 0,
  });
  expect(moved.headers().location).toBe('https://shop.example/heute');
  await saved(() => page.getByRole('button', { name: 'Ausschalten' }).click());
  await expect(page.getByText('Die Umleitung ist an')).toHaveCount(0);
});

test('richtet das Profil am linken Rand der zentrierten Link-Seite aus', async ({
  page,
  browser,
  baseURL,
}) => {
  const handle = await openArea(page);
  await publishPage(page);
  await send(page, 'PATCH', '/pages/links', {
    settings: { background: { kind: 'color', color: '#101b31' } },
    sections: [
      { kind: 'header', is_visible: true, content: {} },
      {
        kind: 'socials',
        is_visible: true,
        content: {
          items: [
            { network: 'twitch', url: 'https://www.twitch.tv/miravale' },
            { network: 'youtube', url: 'https://www.youtube.com/@miravale' },
          ],
        },
      },
      { kind: 'posts', is_visible: true, content: {} },
    ],
  });
  const visitor = await openVisitor(browser, baseURL);
  for (const layout of ['split', 'banner']) {
    await send(page, 'PATCH', '/creators/me/theme', { layout });
    for (const width of [375, 640, 1024, 1440]) {
      await visitor.setViewportSize({ width, height: 800 });
      await visitor.goto(`http://kurz.test:${new URL(baseURL!).port}/${handle}`);
      await expect(visitor.locator(`.layout-${layout}`)).toBeVisible();
      await expect(visitor.getByRole('banner')).toHaveCount(0);
      // Auch ein transparentes Link-Element kann eine weisse Fläche im SVG enthalten.
      const profiles = visitor.locator('.link-socials');
      await expect(profiles.locator('.logo-twitch')).toBeVisible();
      await expect(profiles.locator('.logo-youtube')).toBeVisible();
      await expect(profiles.locator('svg rect')).toHaveCount(0);
      await expectPageFooter(visitor);
      const cards = (await visitor.locator('.block-posts').boundingBox())!;
      const foot = (await visitor.locator('.cp-foot').boundingBox())!;
      expect(cards.x).toBeCloseTo(foot.x, 0);
      expect(cards.width).toBeCloseTo(foot.width, 0);
      expect(cards.width).toBeCloseTo(Math.min(width - 32, 900), 0);
      let below = 0;
      for (const part of ['.cp-ava', '.cp-name', '.cp-act']) {
        const { x, y, height } = (await visitor.locator(part).boundingBox())!;
        expect(x, `${part} bei ${width}, ${layout}`).toBeCloseTo(cards.x, 0);
        expect(y, `${part} bei ${width}, ${layout}`).toBeGreaterThanOrEqual(below);
        below = y + height;
      }
      await shot(visitor, `99-links-${layout}-${width}`);
    }
  }
  await visitor.context().close();
});

test('zeigt das Profilbild vor dem Titelbild und das grosse Bild in Inhaltsbreite', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(120_000);
  const handle = await openArea(page);
  await page.getByTestId('cover-file').setInputFiles(PHOTO);
  const crop = page.getByRole('dialog', { name: 'Titelbild anpassen' });
  await crop.getByRole('button', { name: 'Vergrössern' }).click({ timeout: 30_000 });
  await crop.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByRole('button', { name: 'Titelbild ändern' })).toBeVisible({ timeout: 30_000 });
  await page.getByTestId('avatar-file').setInputFiles(PHOTO);
  await page
    .getByRole('dialog', { name: 'Profilbild anpassen' })
    .getByRole('button', { name: 'Speichern' })
    .click({ timeout: 30_000 });
  await expect(page.getByRole('button', { name: 'Profilbild ändern' })).toBeVisible({ timeout: 30_000 });
  await publishPage(page);
  await send(page, 'PATCH', '/creators/me/theme', { layout: 'banner' });
  const visitor = await openVisitor(browser, baseURL);
  const url = `http://${handle}.localhost:${new URL(baseURL!).port}/links`;
  await page.goto('/studio/links?teil=aussehen');
  for (const [header, name] of [
    ['banner', 'Titelbild'],
    ['portrait', 'Grosses Bild'],
  ] as const) {
    const saved = page.waitForResponse(
      (response) =>
        response.url().includes('/pages/links') && response.request().method() === 'PATCH' && response.ok(),
    );
    await page
      .locator('.link-look label')
      .filter({ has: page.getByRole('radio', { name, exact: true }) })
      .click();
    await saved;
    const preview = page.locator('.design-page .head-' + header);
    const frame = (await preview.boundingBox())!;
    const picture = (await preview.locator('.link-photo').boundingBox())!;
    expect(picture.x).toBeCloseTo(frame.x, 0);
    expect(picture.width).toBeCloseTo(frame.width, 0);
    await shot(page, 'studio-kopf-' + header, true);
    await visitor.goto(url);
    await expect(visitor.locator('.head-' + header + ' .link-photo img')).toBeVisible();
    await expect(visitor.getByRole('banner')).toHaveCount(0);
    for (const width of [375, 1440]) {
      await visitor.setViewportSize({ width, height: 900 });
      const photo = (await visitor.locator('.link-photo').boundingBox())!;
      const cards = (await visitor.locator('.block-posts').boundingBox())!;
      expect(photo.y).toBeCloseTo(0, 0);
      expect(photo.width).toBeCloseTo(width === 375 ? width : cards.width, 0);
      expect(photo.x).toBeCloseTo(width === 375 ? 0 : cards.x, 0);
      const share = (await visitor.locator('.link-share').boundingBox())!;
      const inset = photo.x + photo.width - share.x - share.width;
      expect(inset).toBeGreaterThanOrEqual(12);
      expect(inset).toBeLessThanOrEqual(18);
      await expect(visitor.locator('.cp-act')).toBeInViewport();
      if (header === 'banner') {
        const avatar = visitor.locator('.cp-ava');
        const box = (await avatar.boundingBox())!;
        expect(box.x).toBeCloseTo(cards.x, 0);
        expect(box.y + box.height / 2).toBeCloseTo(photo.y + photo.height, 0);
        // Ein sichtbarer Begrenzungsrahmen allein erkennt ein verdecktes Gesicht nicht.
        expect(
          await avatar.evaluate((element) => {
            const rect = element.getBoundingClientRect();
            return element.contains(
              document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 4),
            );
          }),
        ).toBe(true);
      } else {
        await expect(visitor.locator('.cp-ava')).toHaveCount(0);
      }
      await expectPageFooter(visitor);
      await shot(visitor, `links-kopf-${header}-${width}`, true);
    }
  }
  await visitor.context().close();
});

test('blättert durch zwei Angebotskarten, öffnet die Kasse und filtert den separaten Shop', async ({
  page,
  baseURL,
}) => {
  test.setTimeout(120_000);
  const { home, handle } = await openShop(page);
  for (const [name, amount_minor] of [
    ['Premiere', 1500],
    ['Zugabe', 2200],
  ] as const)
    await send(page, 'POST', '/tiers', {
      name,
      benefits: ['Alle Aufnahmen und exklusive Proben'],
      status: 'published',
      prices: [{ currency: 'CHF', model: 'fixed', amount_minor, billing_interval: 'month' }],
    });
  await send(page, 'PATCH', '/creators/me/features/shop', { enabled: true });
  const product = await send(page, 'POST', '/products', {
    kind: 'license_key',
    name: 'Notenstudio',
    prices: [{ currency: 'CHF', model: 'fixed', amount_minor: 2900, billing_interval: 'once' }],
  });
  await send(page, 'POST', `/products/${product.id}/license-keys`, { keys: ['MD-091'] });
  await send(page, 'PATCH', `/products/${product.id}`, { status: 'published' });
  await send(page, 'PATCH', '/creators/me/theme', { layout: 'banner' });
  await page.goto('/studio/links');
  await expect(page.locator('.design-page .block-shop .post')).toHaveCount(1);
  const { page: fan, context } = await shopVisitor(page);
  await fan.goto(home + '/links');
  const offers = fan.locator('.block-offers');
  const shop = fan.locator('.block-shop');
  await expect(offers.locator('.offer')).toHaveCount(4);
  await expect(offers.getByText('Alle Beiträge')).toBeVisible();
  await expect(shop.getByRole('heading', { name: /Shop/ })).toBeVisible();
  await expect(shop.getByRole('link', { name: /Notenstudio/ })).toHaveAttribute(
    'href',
    home + '/produkt/notenstudio',
  );
  await expect(offers.getByText('Notenstudio')).toHaveCount(0);
  const track = offers.locator('.tier-track');
  const cards = track.locator('.offer');
  await track.scrollIntoViewIfNeeded();
  await expect(cards.nth(1)).toBeInViewport({ ratio: 0.95 });
  const view = (await track.boundingBox())!;
  expect((await shop.locator('.post').boundingBox())!.width).toBeCloseTo(view.width, 0);
  const second = (await cards.nth(1).boundingBox())!;
  expect(second.x + second.width).toBeCloseTo(view.x + view.width, 0);
  expect((await cards.nth(2).boundingBox())!.x).toBeGreaterThan(view.x + view.width);
  expect(await fan.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await shot(fan, 'links-shop', true);
  await expectAccessible(fan);
  await offers.getByRole('button', { name: 'Nächstes Angebot' }).click();
  await expect.poll(() => track.evaluate((el) => el.scrollLeft)).toBeGreaterThan(view.width * 0.45);
  await track.press('End');
  await expect(offers.getByRole('button', { name: 'Nächstes Angebot' })).toHaveAttribute(
    'aria-disabled',
    'true',
  );
  await shot(fan, 'links-angebote-ende', true);
  await fan.getByRole('button', { name: 'Shop', exact: true }).click();
  await expect(offers).toBeHidden();
  await shop.getByRole('button', { name: 'Merken · Notenstudio' }).click();
  await fan.reload();
  await fan.getByRole('button', { name: /Gemerkt/ }).click();
  await expect(shop.getByText('Notenstudio')).toBeVisible();
  await expect(offers).toBeHidden();
  await fan.getByRole('button', { name: 'Alle', exact: true }).click();
  await fan.getByRole('searchbox').fill('Premiere');
  await expect(offers.locator('.offer')).toHaveCount(1);
  await expect(shop).toBeHidden();
  await expect(offers.locator('.tier-controls')).toHaveCount(0);
  await openCheckout(fan, 'Mitglied werden: Premiere');
  await fan.goto(`http://kurz.test:${new URL(baseURL!).port}/${handle}`);
  await fan.getByRole('searchbox').fill('Premiere');
  await openCheckout(fan, 'Mitglied werden: Premiere');
  await expect(fan).toHaveURL(home + '/links');
  await context.close();
});
