import { POST_DISPLAY } from '@aera/core/post-display';
import {
  expect,
  expectAccessible,
  film,
  newEmail,
  openArea,
  openFan,
  publishPage,
  send,
  setUpPayouts,
  shot,
  signIn,
  test,
  uploadFile,
} from './helpers';

const LONG = [
  'Heute zeige ich dir den ganzen Weg vom ersten Strich bis zum fertigen Blatt.',
  'Angefangen hat alles mit einer Skizze in der Strassenbahn, zwischen zwei Haltestellen und mit viel zu wenig Licht.',
  'Im Atelier kamen dann die Farben dazu, zuerst nur Blau, später das warme Rot, das du auf dem Bild siehst.',
  'Ganz am Schluss steht der Satz, den nur liest, wer alles öffnet.',
];

test('zeigt Beiträge als Feed zum Lesen, Abspielen und Reagieren', async ({
  page,
  browser,
  baseURL,
}, info) => {
  test.setTimeout(150_000);
  const phone = info.project.name === 'handy';
  const handle = await openArea(page);
  await publishPage(page);
  await send(page, 'PATCH', '/creators/me/theme', {
    post_display: { ...POST_DISPLAY, view: 'feed', details: ['price', 'tags'] },
  });
  const publish = async (post: object) => {
    const made = await send(page, 'POST', '/posts', { access: [{ kind: 'public' }], ...post });
    await send(page, 'POST', `/posts/${made.id}/publish`, {});
  };
  const [secret, ...pictures] = await Promise.all(
    ['fan-tram', 'atelier-kobalt', 'yuna-park'].map((name) =>
      uploadFile(page, `public/beispiele/${name}.jpg`),
    ),
  );
  const video = await uploadFile(page, film('atelier.mp4', 4), 'video');
  await publish({
    type: 'video',
    title: 'Kurz im Atelier',
    blocks: [{ kind: 'paragraph', content: { text: 'Vier Sekunden Arbeit.' } }],
    media: [{ media_id: video, is_locked: false }],
  });
  await publish({
    type: 'image',
    title: 'Nur für Follower',
    blocks: [{ kind: 'paragraph', content: { text: 'Der geheime Text.' } }],
    media: [{ media_id: secret, is_locked: true }],
    access: [{ kind: 'follower' }],
  });
  await publish({
    type: 'image',
    title: 'Vom ersten Strich bis zum fertigen Blatt',
    blocks: LONG.map((text) => ({ kind: 'paragraph', content: { text } })),
    media: pictures.map((media_id) => ({ media_id, is_locked: false })),
    tags: ['skizze'],
  });

  // Ohne eigenes Kopffeld, sonst lehnt der Bucket das Video ab.
  const visitor = await (await browser.newContext({ baseURL })).newPage();
  await visitor.goto(`/c/${handle}`);
  const items = (on: typeof page) => on.locator('.feed-item');
  const first = items(visitor).first();
  await expect(items(visitor)).toHaveCount(4);
  await expect(first.locator('header')).toContainText(/Gerade eben|Vor \d Minute/);
  await expect(first.getByRole('link', { name: 'Folgen' })).toBeVisible();
  await expect(first.locator('.count')).toHaveText('2');

  // Im Feed liegen die Aktionen ohne eigene Fläche an den beiden Textkanten.
  const actions = first.locator('.feed-actions');
  await expect(actions).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(actions).toHaveCSS('box-shadow', 'none');
  const controls = actions.locator('.post-control');
  await expect(controls).toHaveCount(5);
  const row = await controls.evaluateAll((nodes) =>
    nodes.map((node) => {
      const { left, right, top, width, height } = node.getBoundingClientRect();
      return { left, right, top, width, height };
    }),
  );
  const body = (await first.locator('.feed-body').boundingBox())!;
  for (const rect of row) {
    expect(rect.width).toBeGreaterThanOrEqual(44);
    expect(rect.height).toBeGreaterThanOrEqual(44);
    expect(rect.top).toBe(row[0]!.top);
  }
  expect(row[0]!.left).toBeLessThanOrEqual(body.x);
  expect(row.at(-1)!.right).toBeGreaterThanOrEqual(body.x + body.width);
  for (const item of await items(visitor).all()) await item.scrollIntoViewIfNeeded();
  await visitor.waitForLoadState('networkidle');
  await expectAccessible(visitor);
  await visitor.evaluate(() => scrollTo(0, 0));
  for (const colorScheme of ['light', 'dark'] as const) {
    await visitor.emulateMedia({ colorScheme });
    await shot(visitor, `feed-${colorScheme}`, true);
  }
  await expectAccessible(visitor);

  // Drei Zeilen, dann der ganze Text
  const more = first.getByRole('button', { name: 'Mehr anzeigen' });
  await more.click();
  await expect(first.getByText(LONG[3]!)).toBeVisible();
  await first.getByRole('button', { name: 'Weniger anzeigen' }).click();
  await expect(more).toBeVisible();
  await expect(items(visitor).last().getByRole('button', { name: 'Mehr anzeigen' })).toHaveCount(0);

  // Gesperrtes bleibt unkenntlich und lässt sich nur öffnen, nicht bewerten.
  const locked = items(visitor).filter({ hasText: 'Nur für Follower' });
  await expect(locked.locator('.lock')).toContainText('Für Follower');
  await expect(locked.locator('.art img')).toHaveAttribute('src', /\/blur$/);
  await expect(visitor.getByText('Der geheime Text.')).toHaveCount(0);
  await expect(locked.getByText('Gefällt mir')).toHaveCount(0);

  // Ohne Anmeldung führt das Herz zur Anmeldung und danach zum Beitrag.
  await expect(first.getByRole('link', { name: /Gefällt mir/ })).toHaveAttribute('href', /anmelden\?weiter=/);
  // Das Video spielt gleich im Feed.
  await expect(items(visitor).nth(2).locator('.feed-body ~ .player.film')).toBeVisible();
  const part = visitor.waitForResponse((r) => r.url().includes('.mp4?') && r.status() === 206);
  await items(visitor)
    .nth(2)
    .getByRole('button', { name: /^Abspielen/ })
    .click();
  await part;

  // Angemeldet wirken alle Knöpfe.
  const fan = await openFan(browser, page, '10.9.8.7');
  await fan.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await signIn(fan, newEmail());
  await expect(fan).toHaveURL('/uebersicht');
  await fan.goto(`/c/${handle}`);
  const liked = items(fan).first();
  const heart = liked.getByRole('button', { name: /Gefällt mir/ });
  const saved = fan.waitForResponse((r) => r.url().endsWith('/reaction') && r.request().method() === 'PUT');
  await heart.click();
  expect((await saved).ok()).toBe(true);
  await expect(heart).toHaveAttribute('aria-pressed', 'true');
  await expect(heart).toContainText('1');
  const menu = liked.getByRole('button', { name: /^Mehr zu/ });
  await menu.click();
  await expectAccessible(fan);
  await shot(fan, 'feed-menu');
  const list = liked.locator('.menu-list');
  const { x, width } = (await list.boundingBox())!;
  expect(x).toBeGreaterThanOrEqual(0);
  expect(x + width).toBeLessThanOrEqual(fan.viewportSize()!.width);
  await expect(list.getByRole('link', { name: 'Melden' })).toBeVisible();
  await list.getByRole('button', { name: 'Auf die Leseliste' }).click();
  await expect(liked.getByRole('status')).toHaveText('Auf der Leseliste');
  if (!phone) {
    await liked.getByRole('button', { name: 'Beitrag teilen' }).click();
    await expect(liked.getByRole('status')).toHaveText('Link kopiert');
    expect(await fan.evaluate(() => navigator.clipboard.readText())).toContain('/beitrag/');
  }
  await fan.reload();
  await expect(heart).toHaveAttribute('aria-pressed', 'true');
  await menu.click();
  await expect(list.getByRole('button', { name: 'Von der Leseliste nehmen' })).toBeVisible();
  await liked.getByRole('link', { name: 'Kommentare' }).click();
  await expect(fan).toHaveURL(/\/beitrag\/.+#kommentare$/);

  // Beim Lesen bleibt die Leiste im Bild. Unterhalb des Beitrags gibt sie den Platz wieder frei.
  const dock = fan.locator('.post-dock');
  await fan.waitForLoadState('load');
  await fan.setViewportSize({ width: phone ? 320 : 1280, height: 600 });
  await fan.evaluate(() => scrollTo(0, 0));
  await expect(dock).toBeInViewport({ ratio: 1 });
  const box = (await dock.boundingBox())!;
  expect(box.height).toBeLessThan(64);
  expect(box.y + box.height).toBeGreaterThan(550);
  expect(box.x).toBeGreaterThan(0);
  expect(box.x + box.width).toBeLessThan(fan.viewportSize()!.width);
  await fan.emulateMedia({ colorScheme: phone ? 'dark' : 'light' });
  await shot(fan, 'post-glass');
  await fan.evaluate(() => scrollTo(0, document.body.scrollHeight));
  await expect.poll(async () => (await dock.boundingBox())!.y).toBeLessThan(box.y);

  // Dieselbe Ansicht im Studio, in Listen und beim breiten Titelbild
  await page.goto('/studio/beitragsansicht');
  await expect(items(page)).toHaveCount(6);
  await expect(page.getByRole('switch', { name: /^Datum/ })).toHaveCount(0);
  await page.waitForLoadState('networkidle');
  await expectAccessible(page);
  await shot(page, 'feed-studio');
  await page.emulateMedia({ colorScheme: 'dark' });
  await shot(page, 'feed-studio-dark');
  await visitor.goto(`/c/${handle}?schlagwort=skizze`);
  await expect(items(visitor)).toHaveCount(1);
  await expectAccessible(visitor);
  await page.goto('/seite');
  await expect(page.locator('.view-feed .post')).toHaveCount(4);
  // Das Bild behält auch dort seine Form.
  const art = (await page.locator('.view-feed .post .art').first().boundingBox())!;
  expect(art.width / art.height).toBeCloseTo(4 / 3, 1);
  await expectAccessible(page);
  await shot(page, 'feed-seite', true);
  // Sobald die Stufen zu sehen sind, führt der Knopf zu ihnen.
  await setUpPayouts(page);
  await send(page, 'PATCH', '/creators/me/theme', { layout: 'banner' });
  await visitor.goto(`/c/${handle}`);
  await expect(first.getByRole('link', { name: 'Mitglied werden' })).toHaveAttribute(
    'href',
    '#abschnitt-offers',
  );
  for (const item of await items(visitor).all()) await item.scrollIntoViewIfNeeded();
  await visitor.waitForLoadState('networkidle');
  await expectAccessible(visitor);
  await visitor.evaluate(() => scrollTo(0, 0));
  await shot(visitor, 'feed-banner', true);
});
