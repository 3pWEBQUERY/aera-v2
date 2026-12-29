import type { Locator } from '@playwright/test';
import { season } from '../../../packages/core/test/fm-fixture';
import { expect, expectAccessible, openArea, PHOTO, portrait, publishPage, send, test } from './helpers';
import { openShop } from './shop';
import { expectClosedPanels, openWebsitePanel } from './website';

test('baut eine Website im Studio, veröffentlicht gezielt und stellt das klassische Profil wieder her', async ({
  page,
  browser,
}) => {
  test.setTimeout(100_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('popup', () => errors.push('Ein Beitrag hat einen neuen Tab geöffnet.'));
  const handle = await openArea(page);
  await publishPage(page);
  const list = await page.request.get('/v1/creators/' + handle + '/posts?preview_as=visitor');
  const { items } = await list.json();
  const comments = '/posts/' + items[0].id + '/comments';
  const comment = await send(page, 'POST', comments, { body: 'Kommentar im Studio' });
  await send(page, 'POST', comments, { body: 'Antwort im Studio', parent_id: comment.id });
  await send(page, 'POST', '/collections', {
    kind: 'collection',
    title: 'Aus der Werkstatt',
    post_ids: [items[0].id],
  });
  const forum = await send(page, 'POST', '/forums', { name: 'Werkstatt' });
  const topic = await send(page, 'POST', '/forums/' + forum.id + '/threads', {
    type: 'text',
    title: 'Nächster Fotowalk',
  });
  const reader = await browser.newContext({ locale: 'de-CH', viewport: page.viewportSize() });
  const fan = await reader.newPage();
  const home = 'http://' + handle + '.localhost:3100';
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const tools = async () => {
    if (await button('Werkzeuge').isVisible()) await button('Werkzeuge').click();
  };
  const tab = async (name: string) => {
    await tools();
    await page.locator('.we-tabs').getByRole('button', { name }).click();
  };
  const original = async () => {
    await fan.goto(home);
    await expect(fan.locator('.cp-name')).toBeVisible();
    await expect(fan.locator('.ov-page')).toHaveCount(0);
  };
  await original();
  await button('Website-Editor öffnen').click();
  await expect(page).toHaveURL('/studio/website');
  const article = page.locator('.we-viewport article.article');
  const back = page.locator('.we-back');
  const checkPost = async () => {
    await expect(article.locator('h1')).toHaveText('Hallo');
    await expect(article).toContainText('Hallo zusammen');
    await expect(page).toHaveURL('/studio/website');
    expect(page.context().pages()).toHaveLength(1);
  };
  await tools();
  await expectAccessible(page);
  await button('Beiträge ansehen').click();
  const row = page.locator('.we-hub section').getByRole('link', { name: 'Hallo' });
  const search = page.locator('.we-hub').getByRole('searchbox');
  await search.fill('Hall');
  await row.click();
  await checkPost();
  const discussion = article.locator('.comments');
  await expect(discussion).toContainText('Kommentar im Studio');
  await expect(discussion).toContainText('Antwort im Studio');
  await button('Als Creator kommentieren').click();
  await discussion.getByLabel('Schreib einen Kommentar').fill('Nachricht vom Creator');
  await discussion.getByRole('button', { name: 'Kommentieren', exact: true }).click();
  await expect(discussion.locator('.comment')).toHaveCount(3);
  await expect(discussion).toContainText('Nachricht vom Creator');
  await expect(back).toContainText('Beiträge');
  await back.click();
  await expect(row).toBeFocused();
  await expect(search).toHaveValue('Hall');
  await search.clear();
  await page.locator('.we-hub').getByRole('link', { name: 'Aus der Werkstatt' }).click();
  await page.locator('.we-hub').getByRole('link', { name: 'Hallo' }).click();
  await checkPost();
  await expect(back).toContainText('Aus der Werkstatt');
  await back.click();
  await expect(page.locator('.we-hub h2')).toHaveText('Aus der Werkstatt');
  await back.click();
  await expect(page.locator('.we-hub h2')).toHaveText('Beiträge');
  await back.click();
  const card = page.locator('.ow-card[href*="/beitrag/"]').first();
  await card.scrollIntoViewIfNeeded();
  const scrollTop = () => page.locator('.we-viewport').evaluate((el) => el.scrollTop);
  const top = await scrollTop();
  await card.click();
  await checkPost();
  await back.click();
  await expect(card).toBeVisible();
  await expect.poll(scrollTop).toBe(top);
  await tab('Vorlagen');
  await expect(page.locator('.we-templates button')).toHaveCount(16);
  await page
    .locator('.we-templates')
    .getByRole('button', { name: /Magazin/ })
    .click();
  await tab('Seiten');
  await page.getByPlaceholder('Meine Projekte').fill('Meine Werke');
  await button('+ Unterseite erstellen').click();
  await tab('Aufbau');
  await page.locator('.we-add').getByRole('button', { name: 'Text', exact: true }).click();
  await openWebsitePanel(page, 'Abschnittstext');
  await page.getByLabel('Überschrift', { exact: true }).fill('Meine Projekte aus Holz');
  await tab('Links');
  await button('Einzelnes Ziel auswählen').click();
  const picker = page.getByRole('dialog');
  await picker.getByRole('button', { name: 'Hallo ansehen' }).click();
  await checkPost();
  await expect(page.locator('.we-status')).toHaveText('Ungesichert');
  await back.click();
  await expect(page.locator('.ov-page').getByText('Meine Projekte aus Holz')).toBeVisible();
  await tools();
  await button('Einzelnes Ziel auswählen').click();
  await picker.getByPlaceholder(/Beitrag oder Thema/).fill('Hallo');
  await picker.getByRole('button', { name: /Hallo.*beitrag/ }).click();
  await page.locator('.we-chips').getByRole('button', { name: 'Bereiche' }).click();
  await button('Einzelnes Ziel auswählen').click();
  await picker.getByPlaceholder(/Beitrag oder Thema/).fill('Fotowalk');
  await picker.getByRole('button', { name: /Nächster Fotowalk.*forum/ }).click();
  await button('Entwurf sichern').click();
  await expect(page.locator('.we-status')).toHaveText('Entwurf gesichert');
  await page.reload();
  await expect(page.locator('.we-status')).toHaveText('Entwurf gesichert');
  await original();
  await button('Vorschau').click();
  await expect(page.getByLabel('Vorschau als')).toBeVisible();
  await page.getByLabel('Seite anzeigen').selectOption({ label: 'Meine Werke' });
  await expect(page.locator('.ov-page').getByText('Meine Projekte aus Holz')).toBeVisible();
  if (await page.locator('.ow-menu').isVisible()) await page.locator('.ow-menu summary').click();
  await page.locator('.ow-head').getByRole('link', { name: 'Hallo', exact: true }).click();
  await checkPost();
  await expect(discussion).toContainText('Nachricht vom Creator');
  await expect(button('Als Creator kommentieren')).toHaveCount(0);
  await expect(discussion.locator('textarea')).toHaveCount(0);
  const asFollower = page.waitForResponse(
    (r) => r.url().includes('/posts?') && r.url().includes('preview_as=follower'),
  );
  await page.getByLabel('Vorschau als').selectOption('follower');
  await asFollower;
  await checkPost();
  await expect(discussion).toContainText('Antwort im Studio');
  await back.click();
  await expect(page.locator('.ov-page').getByText('Meine Projekte aus Holz')).toBeVisible();
  await button('Veröffentlichen').click();
  await button('Jetzt veröffentlichen').click();
  await expect(page.locator('.we-status')).toHaveText('Veröffentlicht');
  await fan.goto(home);
  await expect(fan.locator('.ov-page')).toBeVisible();
  const follow = async (name: string) => {
    if (await fan.locator('.ow-menu').isVisible()) await fan.locator('.ow-menu summary').click();
    await fan.locator('.ow-head').getByRole('link', { name, exact: true }).click();
  };
  await expectAccessible(fan);
  await follow('Meine Werke');
  await expect(fan).toHaveURL(home + '/meine-werke');
  await expect(fan).toHaveTitle(/^Meine Werke · /);
  await expect(fan.locator('meta[property="og:title"]')).toHaveAttribute('content', await fan.title());
  await expect(fan.getByRole('heading', { name: 'Meine Projekte aus Holz' })).toBeVisible();
  await expectAccessible(fan);
  await follow('Hallo');
  await expect(fan.locator('article h1')).toHaveText('Hallo');
  await expect(fan.locator('.comments')).toContainText('Nachricht vom Creator');
  await expect(fan.locator('.ow-head')).toBeVisible();
  await follow('Nächster Fotowalk');
  await expect(fan).toHaveURL(home + '/forum/' + forum.slug + '/' + topic.slug);
  await expect(fan.getByRole('heading', { name: 'Nächster Fotowalk' })).toBeVisible();
  await expect(fan.locator('.ow-head')).toBeVisible();
  await fan.goto(home + '/beitraege');
  await expect(fan.getByRole('heading', { name: 'Beiträge', exact: true })).toBeVisible();
  await expect(fan.locator('main a[href*="/beitrag/"]').first()).toBeVisible();
  await tab('Seiten');
  await page.locator('.we-tools .we-pick').filter({ hasText: 'Meine Werke' }).click();
  await page.getByLabel('Adresse', { exact: true }).first().fill('portfolio');
  await button('Adresse übernehmen').click();
  await button('Veröffentlichen').click();
  await button('Jetzt veröffentlichen').click();
  await expect(page.locator('.we-status')).toHaveText('Veröffentlicht');
  await fan.goto(home + '/meine-werke?sprache=de&utm_source=profil');
  await expect(fan).toHaveURL(home + '/portfolio?sprache=de&utm_source=profil');
  await button('Versionen und klassische Seite').click();
  await button('Zur klassischen Seite wechseln').click();
  await button('Zurückwechseln').click();
  await expect(page.locator('.we-status')).toHaveText('Klassische Seite aktiv');
  await original();
  await reader.close();
  expect(errors).toEqual([]);
});

test('lädt ein SVG als Website-Logo, veröffentlicht die gewählte Farbe und behält das Original', async ({
  page,
  browser,
}) => {
  test.setTimeout(90000);
  const handle = await openArea(page);
  await publishPage(page);
  await page.goto('/studio/website');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const style = async () => {
    if (await button('Werkzeuge').isVisible()) await button('Werkzeuge').click();
    await page.locator('.we-tabs').getByRole('button', { name: 'Stil' }).click();
  };
  await style();
  await button('Logo').click();
  const file = page.getByLabel(/Öffentliches Logo hochladen/);
  await expect(file).toHaveAttribute('accept', /image\/svg\+xml/);
  const svg = (content: string) => ({
    name: 'atelier.svg',
    mimeType: 'image/svg+xml',
    buffer: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 40">${content}</svg>`),
  });
  await file.setInputFiles(svg('<script>throw Error()</script>'));
  await expect(page.getByText(/Dieses SVG lässt sich nicht laden/)).toBeVisible();
  await file.setInputFiles(
    svg('<circle cx="20" cy="20" r="18" fill="red"/><path fill="gold" d="M40 20h40v20H40z"/>'),
  );
  const toggle = page.getByLabel('Logofarbe anpassen');
  await expect(toggle).toBeVisible({ timeout: 30000 });
  const logo = page.locator('.we-viewport .word .ow-logo');
  const image = logo.locator('img');
  await expect(image).toHaveJSProperty('naturalWidth', 1600);
  await expect(image).toHaveJSProperty('naturalHeight', 800);
  const src = await image.getAttribute('src');
  await toggle.check();
  await page.getByLabel(/^Logofarbe ·/).fill('#34abcd');
  const color = 'rgb(52, 171, 205)';
  await expect(logo).toHaveCSS('background-color', color);
  await expect(button('Logo').locator('.ow-logo')).toHaveCSS('background-color', color);
  if (await button('Zur Seite').isVisible()) await button('Zur Seite').click();
  await button('Entwurf sichern').click();
  await expect(page.locator('.we-status')).toHaveText('Entwurf gesichert');
  await page.reload();
  await expect(logo).toHaveCSS('background-color', color);
  await button('Veröffentlichen').click();
  await button('Jetzt veröffentlichen').click();
  await expect(page.locator('.we-status')).toHaveText('Veröffentlicht');
  const reader = await browser.newContext({ locale: 'de-CH', viewport: page.viewportSize() });
  const fan = await reader.newPage();
  await fan.goto('http://' + handle + '.localhost:3100');
  const mark = fan.locator('.word .ow-logo');
  await expect(mark).toBeVisible();
  await expect(mark).toHaveCSS('mask-image', /url\(.*display/);
  await expect(mark).toHaveCSS('background-color', color);
  await expect(mark.locator('img')).toHaveJSProperty('naturalWidth', 1600);
  await expect(mark).toHaveCSS('mask-size', 'contain');
  await reader.close();
  await style();
  await button('Originalfarben wiederherstellen').click();
  await expect(toggle).not.toBeChecked();
  await expect(logo).toHaveCSS('mask-image', 'none');
  await expect(image).toHaveCSS('opacity', '1');
  expect(await image.getAttribute('src')).toBe(src);
  for (const raster of [PHOTO, await portrait(page)]) {
    await button('Logo').click();
    await file.setInputFiles(raster);
    await expect(file).toHaveCount(0, { timeout: 30000 });
    await expect(toggle).toHaveCount(0);
    await expect(logo).toHaveCSS('mask-image', 'none');
  }
  await button('Logo').click();
  await page.locator('.we-pics button').nth(2).click();
  await expect(toggle).toBeVisible();
  expect(await image.getAttribute('src')).toBe(src);
});

// Ziehen über einer Karte soll blättern, ohne anschliessend den Kartenlink zu öffnen.
async function drag(track: Locator, distance = 96) {
  const page = track.page();
  await track.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const box = (await track.boundingBox())!;
  const x = box.x + box.width * (distance > 0 ? 0.72 : 0.28);
  const y = box.y + Math.min(70, box.height / 2);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - distance, y, { steps: 8 });
  await page.mouse.up();
}

// Auch verdeckte Karten sind im DOM und gelten für Playwright als sichtbar.
function visibleCards(track: Locator) {
  return track.evaluate((el) => {
    const { left, right } = el.getBoundingClientRect();
    return Array.from(el.children).flatMap((card, i) => {
      const box = card.getBoundingClientRect();
      return box.right > left + 1 && box.left < right - 1 ? [i + 1] : [];
    });
  });
}

async function expectEqualPlans(track: Locator) {
  await expect
    .poll(() =>
      track.locator('.offer').evaluateAll((cards) => {
        const spread = (values: number[]) => Math.max(...values) - Math.min(...values);
        const actions = cards.map((el) => el.querySelector('.offer-acts')?.getBoundingClientRect().bottom);
        return (
          cards.length > 1 &&
          spread(cards.map((el) => el.getBoundingClientRect().height)) < 1 &&
          spread(actions.map((y) => y ?? NaN)) < 1
        );
      }),
    )
    .toBe(true);
}

async function expectMembershipLinkBelowCards(section: Locator) {
  const link = section.locator('.ow-all');
  await expect(link).toContainText('Mitgliedschaft ansehen');
  await expect(section.locator('.feature.club')).toHaveCSS('border-bottom-width', '0px');
  // Der Slider umfasst auch die Navigation unter den Karten.
  const cards = (await section.locator('.ow-slider, .ow-plans.grid').boundingBox())!;
  expect((await link.boundingBox())!.y).toBeGreaterThan(cards.y + cards.height);
}

async function expectSectionLayout(website: Locator, isMobile: boolean) {
  const shop = website.locator('.feature.shop .ow-grid');
  await expect(shop).toBeVisible();
  const reference = (await shop.boundingBox())!;
  // Auf dem Desktop soll die bisherige Shop-Breite erhalten bleiben.
  if (!isMobile) expect(reference.width).toBeCloseTo(1060, 0);
  for (const selector of [
    '.feature.posts .ow-grid',
    '.feature.club .ow-copy',
    '.ow-offers > .offers',
    '.feature.courses .ow-grid',
  ]) {
    const block = website.locator(selector);
    await expect(block).toBeVisible();
    const box = (await block.boundingBox())!;
    expect(box.x, selector).toBeCloseTo(reference.x, 0);
    expect(box.width, selector).toBeCloseTo(reference.width, 0);
  }
  await expect(website.locator('.feature.club')).toHaveCSS('border-bottom-width', '0px');
  const columns = await website
    .locator('.ow-offers > .offers')
    .evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').length);
  expect(columns).toBe(isMobile ? 1 : 2);
  const actions = website.locator('.ow-offers .offer > .bbtn');
  await expect(actions).toHaveText(['Anfragen', 'Zeit wählen', 'Platz sichern', 'Trinkgeld geben']);
  for (const action of await actions.all()) {
    await expect(action).toHaveCSS('background-color', 'rgb(150, 56, 85)');
    await expect(action).toHaveCSS('color', 'rgb(255, 255, 255)');
    await expect(action).toHaveCSS('text-align', 'center');
    const inset = await action.evaluate((el) => {
      const card = el.parentElement!;
      const style = getComputedStyle(card);
      return (
        card.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - el.clientWidth
      );
    });
    expect(Math.abs(inset)).toBeLessThanOrEqual(1);
  }
}

async function expectNavigationAtTitle(section: Locator, isMobile: boolean) {
  const controls = section.locator('.ow-slider-controls');
  await expect(controls).toHaveAttribute('data-position', 'title');
  const heading = (await section.locator('h1,h2').first().boundingBox())!;
  const nav = (await controls.boundingBox())!;
  if (isMobile && nav.y >= heading.y + heading.height) {
    expect(nav.x + nav.width).toBeLessThanOrEqual(section.page().viewportSize()!.width);
  } else {
    expect(Math.abs(heading.y + heading.height / 2 - nav.y - nav.height / 2)).toBeLessThan(2);
    expect(nav.x).toBeGreaterThan(heading.x + heading.width);
  }
}

test('öffnet Community und Angebote im Editor und veröffentlicht Grid und Slider', async ({
  page,
  browser,
  isMobile,
}) => {
  test.setTimeout(95000);
  page.setDefaultTimeout(6500);
  const errors: string[] = [];
  page.on('popup', () => errors.push('Unerwarteter Tab'));
  page.on('pageerror', (e) => errors.push(e.message));
  const { home } = await openShop(page);
  await send(page, 'PATCH', '/creators/me/features/inbox', { enabled: true });
  const offer = { prices: [{ currency: 'CHF', amount_minor: 25000 }], published: true };
  await send(page, 'POST', '/request-types', {
    ...offer,
    kind: 'video',
    title: 'Persönliches Video',
    delivery_days: 5,
    fields: [{ id: 'wer', label: 'Für wen?', type: 'short', required: true }],
  });
  await send(page, 'PUT', '/booking-settings', {
    hours: [{ weekday: 1, from: '09:00', to: '12:00' }],
    gap_minutes: 0,
    notice_hours: 1,
    ahead_days: 14,
    cancel_hours: 24,
  });
  await send(page, 'POST', '/booking-types', { ...offer, title: 'Beratung', minutes: 30 });
  await send(page, 'POST', '/group-sessions', {
    ...offer,
    title: 'Werkstatt',
    starts_at: new Date(Date.now() + 7 * 86400000).toISOString(),
    minutes: 60,
    seats: 3,
    cancel_hours: 24,
  });
  const blocks = (text: string) => [{ kind: 'paragraph', content: { text } }];
  for (const title of ['Farbwahl', 'Holzarten']) {
    const post = await send(page, 'POST', '/posts', {
      type: 'text',
      title,
      blocks: blocks(title),
      access: [{ kind: 'public' }],
    });
    await send(page, 'POST', '/posts/' + post.id + '/publish', {});
  }
  if (!isMobile) await page.setViewportSize({ width: 1920, height: 1080 });
  const start = isMobile ? [1] : [1, 2, 3];
  const next = isMobile ? [2] : [2, 3, 4];
  const prices = [{ currency: 'CHF', model: 'fixed', amount_minor: 1200, billing_interval: 'once' }];
  const product = await send(page, 'POST', '/products', {
    kind: 'license_key',
    name: 'Werkstattbuch',
    prices,
  });
  await send(page, 'POST', '/products/' + product.id + '/license-keys', { keys: ['WERK-1'] });
  await send(page, 'PATCH', '/products/' + product.id, { status: 'published' });
  const course = await send(page, 'POST', '/courses', {
    name: 'Schnitzkurs',
    description: 'Schritt für Schritt',
    prices,
  });
  const plan = await send(page, 'POST', '/courses/' + course.id + '/modules', { title: 'Grundlagen' });
  await send(page, 'POST', '/courses/' + course.id + '/lessons', {
    module_id: plan.modules[0].id,
    kind: 'text',
    title: 'Werkzeuge',
    blocks: blocks('Sicher arbeiten'),
  });
  await send(page, 'PATCH', '/courses/' + course.id, { status: 'published' });
  const forum = await send(page, 'POST', '/forums', { name: 'Werkstatt' });
  await send(page, 'POST', '/forums/' + forum.id + '/threads', {
    type: 'text',
    title: 'Holzwahl',
    blocks: blocks('Buche und Eiche'),
  });
  const room = await send(page, 'POST', '/forums', { kind: 'chat', name: 'Feierabend' });
  await send(page, 'POST', '/chats/' + room.id + '/messages', { blocks: blocks('Grüsse aus der Werkstatt') });
  await page.goto('/studio/website');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const tools = async (name: string) => {
    if (await button('Werkzeuge').isVisible()) await button('Werkzeuge').click();
    await page.locator('.we-tabs').getByRole('button', { name }).click();
  };
  const view = page.locator('.we-viewport');
  const show = page.getByLabel('Seite anzeigen');
  const enter = async (name: string, title: string) => {
    await show.selectOption('hub:' + name);
    await view.locator('.we-hub').getByRole('link', { name: title }).click();
    await expect(page).toHaveURL('/studio/website');
  };
  const back = view.locator('.we-back');
  await tools('Vorlagen');
  await page
    .locator('.we-templates')
    .getByRole('button', { name: /Klassisch/ })
    .click();
  await tools('Stil');
  await page.getByLabel('Akzent', { exact: true }).fill('#963855');
  const areas = page.locator('.we-tools summary').filter({ hasText: 'Bereichsseiten' });
  await areas.click();
  for (const name of ['Forum', 'Chat', 'Shop', 'Kurse']) {
    await page.getByRole('combobox', { name, exact: true }).selectOption('slider');
  }
  await areas.click();
  if (await button('Zur Seite').isVisible()) await button('Zur Seite').click();
  await show.selectOption('home');
  await enter('forum', 'Werkstatt');
  await view.getByRole('link', { name: 'Holzwahl' }).click();
  await expect(view.locator('.we-topic')).toContainText('Buche und Eiche');
  await back.click();
  await expect(view.locator('.we-community h2')).toHaveText('Werkstatt');
  await back.click();
  await expect(view.locator('.we-hub h2')).toHaveText('Forum');
  await enter('chat', 'Feierabend');
  await expect(view.locator('.we-message')).toContainText('Grüsse aus der Werkstatt');
  await enter('shop', 'Werkstattbuch');
  await expect(view.locator('article.product h1')).toHaveText('Werkstattbuch');
  await back.click();
  await expect(view.locator('.we-hub h2')).toHaveText('Shop');
  await enter('courses', 'Schnitzkurs');
  await expect(view.locator('article.product h1')).toHaveText('Schnitzkurs');
  await expect(view.locator('.course-about')).toContainText('Grundlagen');
  await show.selectOption('home');
  await expectSectionLayout(view, isMobile);
  await tools('Aufbau');
  await page.locator('.we-section .we-fill').filter({ hasText: 'Beiträge' }).first().click();
  await openWebsitePanel(page, 'Layout');
  const layout = page.getByRole('combobox', { name: 'Darstellung', exact: true });
  await layout.selectOption('list');
  await expect(view.locator('.ow-grid.list .ow-card').first()).toBeAttached();
  await layout.selectOption('grid');
  await expect(view.locator('.ow-grid.grid .ow-card').first()).toBeAttached();
  await layout.selectOption('slider');
  const track = view.locator('.ow-grid.slider').first();
  const count = page.getByRole('slider', { name: /Gleichzeitig sichtbar/ });
  await openWebsitePanel(page, 'Inhalte auswählen');
  await expect(page.getByRole('slider', { name: /Einträge insgesamt/ })).toHaveValue('4');
  await count.press('End');
  if (!isMobile) await expect.poll(() => visibleCards(track)).toEqual([1, 2, 3, 4]);
  await button('Nur 3 gleichzeitig anzeigen').click();
  await expect(count).toHaveValue('3');
  if (await button('Zur Seite').isVisible()) await button('Zur Seite').click();
  await expect.poll(() => visibleCards(track)).toEqual(start);
  const position = () => track.evaluate((el) => el.scrollLeft);
  if (!isMobile) {
    await drag(track);
    await expect.poll(() => visibleCards(track)).toEqual(next);
    await drag(track, -96);
    await expect.poll(() => visibleCards(track)).toEqual(start);
  }
  await view.locator('.ow-slider-controls').getByRole('button', { name: 'Weiter' }).first().click();
  await expect.poll(() => visibleCards(track)).toEqual(next);
  await track.locator('.ow-card').nth(1).click();
  await expect(view.locator('article h1')).toBeVisible();
  await back.click();
  await expect.poll(position).toBeGreaterThan(40);
  await tools('Stil');
  await page.locator('.we-tools summary').filter({ hasText: 'Beitragsseiten' }).click();
  await page.getByRole('combobox', { name: 'Übersicht', exact: true }).selectOption('slider');
  await count.press('End');
  await count.press('ArrowLeft');
  await page.getByRole('combobox', { name: 'Position der Slider-Navigation' }).selectOption('title');
  if (await button('Zur Seite').isVisible()) await button('Zur Seite').click();
  await expect(view.locator('.we-hub .ow-slider')).toBeVisible();
  await expectNavigationAtTitle(view.locator('.we-hub'), isMobile);
  await expect.poll(() => visibleCards(track)).toEqual(start);
  await button('Entwurf sichern').click();
  await expect(page.locator('.we-status')).toHaveText('Entwurf gesichert');
  await page.reload();
  await expect(track).toBeVisible();
  await expect.poll(() => visibleCards(track)).toEqual(start);
  await button('Vorschau').click();
  const role = page.getByLabel('Vorschau als');
  await role.selectOption('follower');
  await expect(role).toHaveValue('follower');
  await enter('chat', 'Feierabend');
  await expect(view.locator('.we-message')).toContainText('Grüsse aus der Werkstatt');
  await role.selectOption('visitor');
  await expect(role).toHaveValue('visitor');
  await expect(view).not.toContainText('Grüsse aus der Werkstatt');
  await button('Veröffentlichen').click();
  await button('Jetzt veröffentlichen').click();
  await expect(page.locator('.we-status')).toHaveText('Veröffentlicht');
  const reader = await browser.newContext({ locale: 'de-CH', viewport: page.viewportSize() });
  const fan = await reader.newPage();
  for (const path of ['/forum', '/chat', '/shop', '/kurse']) {
    await fan.goto(home + path);
    await expect(fan.locator('.ow-grid.slider').first()).toBeVisible();
  }
  for (const path of ['', '/beitraege']) {
    await fan.goto(home + path);
    const rail = fan.locator('.ow-grid.slider').first();
    await expect(rail).toBeVisible();
    await expect(rail).toHaveAttribute('tabindex', '0');
    if (!path) await expectSectionLayout(fan.locator('.website'), isMobile);
    if (path) await expectNavigationAtTitle(fan.locator('.cp-main section').filter({ has: rail }), isMobile);
    await expect.poll(() => visibleCards(rail)).toEqual(start);
    if (!isMobile) {
      await drag(rail);
      await expect.poll(() => visibleCards(rail)).toEqual(next);
      await rail.press('Home');
      await expect.poll(() => visibleCards(rail)).toEqual(start);
    }
    await rail.focus();
    await rail.press('ArrowRight');
    await expect.poll(() => visibleCards(rail)).toEqual(next);
    await expectAccessible(fan);
    await rail.getByRole('link').nth(1).click();
    await expect(fan.locator('article h1')).toBeVisible();
  }
  await reader.close();
  expect(errors).toEqual([]);
});

test('zeigt vier Beiträge und vier Stufen in der Gastvorschau paarweise und spielt den Slider automatisch ab', async ({
  page,
  isMobile,
}) => {
  test.setTimeout(85_000);
  page.setDefaultTimeout(7500);
  const { home } = await openShop(page);
  for (const title of ['Farbwahl', 'Holzarten']) {
    const post = await send(page, 'POST', '/posts', {
      type: 'text',
      title,
      blocks: [{ kind: 'paragraph', content: { text: title } }],
      access: [{ kind: 'public' }],
    });
    await send(page, 'POST', '/posts/' + post.id + '/publish', {});
  }
  for (const [i, name] of ['Atelier', 'Werkstatt', 'Premiere'].entries()) {
    await send(page, 'POST', '/tiers', {
      name,
      status: 'published',
      benefits: ['Alle Aufnahmen'],
      prices: [{ currency: 'CHF', model: 'fixed', amount_minor: 1000 + i * 500, billing_interval: 'month' }],
    });
  }
  if (!isMobile) await page.setViewportSize({ width: 1714, height: 894 });
  await page.goto('/studio/website');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const tab = async (name: string) => {
    if (await button('Werkzeuge').isVisible()) await button('Werkzeuge').click();
    await page.locator('.we-tabs').getByRole('button', { name }).click();
  };
  await tab('Vorlagen');
  await page
    .locator('.we-templates')
    .getByRole('button', { name: /Magazin/ })
    .click();
  for (const title of ['Beiträge', 'Mitgliedschaft']) {
    await tab('Aufbau');
    await page.locator('.we-section .we-fill').filter({ hasText: title }).first().click();
    await openWebsitePanel(page, 'Layout');
    await page.getByRole('combobox', { name: 'Darstellung', exact: true }).selectOption('slider');
    if (title === 'Mitgliedschaft')
      await page.getByRole('combobox', { name: 'Einträge insgesamt' }).selectOption('4');
    else {
      await openWebsitePanel(page, 'Inhalte auswählen');
      await expect(page.getByRole('slider', { name: /Einträge insgesamt/ })).toHaveValue('4');
    }
    const visible = page.getByRole('slider', { name: /Gleichzeitig sichtbar/ });
    await visible.press('Home');
    await visible.press('ArrowRight');
    await expect(visible).toHaveValue('2');
    if (title === 'Beiträge') {
      await page.getByLabel('Position der Slider-Navigation').selectOption('title');
      await page.getByLabel('Automatisch abspielen').check();
      const seconds = page.getByRole('slider', { name: /Wechselintervall/ });
      await expect(seconds).toHaveValue('5');
      await seconds.press('Home');
      await expect(seconds).toHaveValue('2');
    }
  }
  if (await button('Zur Seite').isVisible()) await button('Zur Seite').click();
  await button('Vorschau').click();
  await expect(page.getByLabel('Vorschau als')).toHaveValue('visitor');
  const start = isMobile ? [1] : [1, 2];
  const next = isMobile ? [2] : [2, 3];
  const posts = page.locator('.feature.posts .ow-grid.slider');
  const plans = page.locator('.ow-offers .ow-plans.slider');
  // Auch eine spät geladene Rasterregel darf die Spur nicht in mehrere Zeilen umbrechen.
  await page.addStyleTag({
    content:
      '.ov-page .website .ow-grid.slider { grid-template-columns: 1fr; grid-auto-flow: row; overflow-x: visible; }',
  });
  for (const track of [plans, posts]) {
    await expect(track.locator(':scope > *')).toHaveCount(4);
    await track.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await expect.poll(() => visibleCards(track)).toEqual(start);
    expect(
      await track.evaluate(
        (el) => new Set(Array.from(el.children, (child) => child.getBoundingClientRect().top)).size,
      ),
    ).toBe(1);
    if (track === plans) {
      await track.locator('..').getByRole('button', { name: 'Weiter' }).click();
      await expect.poll(() => visibleCards(track)).toEqual(next);
    }
  }
  const section = page.locator('.feature.posts');
  await expectNavigationAtTitle(section, isMobile);
  const controls = section.locator('.ow-slider-controls');
  await expect.poll(() => visibleCards(posts), { timeout: 4500 }).toEqual(next);
  await controls.getByRole('button', { name: 'Pause' }).click();
  await page.waitForTimeout(2300);
  expect(await visibleCards(posts)).toEqual(next);
  await controls.getByRole('button', { name: 'Abspielen' }).click();
  await expect.poll(() => visibleCards(posts)).toEqual(isMobile ? [3] : [3, 4]);
  await expect.poll(() => visibleCards(posts), { timeout: 6500 }).toEqual(start);
  await button('Entwurf sichern').click();
  await expect(page.locator('.we-status')).toHaveText('Entwurf gesichert');
  await page.reload();
  await expect(controls.getByRole('button', { name: 'Pause' })).toBeAttached();
  await button('Veröffentlichen').click();
  await button('Jetzt veröffentlichen').click();
  await expect(page.locator('.we-status')).toHaveText('Veröffentlicht');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(home);
  await expect(controls.getByRole('button', { name: 'Abspielen' })).toBeVisible();
  await expectNavigationAtTitle(section, isMobile);
  await expect.poll(() => visibleCards(plans)).toEqual(start);
  await expect.poll(() => visibleCards(posts)).toEqual(start);
  await controls.getByRole('button', { name: 'Abspielen' }).click();
  await expect.poll(() => visibleCards(posts), { timeout: 4500 }).toEqual(next);
});

test('zeigt Mitgliedschaften als Raster oder Slider und lässt den Wechsel zur vierten Stufe zu', async ({
  page,
  browser,
  isMobile,
}) => {
  test.setTimeout(85000);
  page.setDefaultTimeout(7000);
  const { home } = await openShop(page);
  for (const [i, name] of ['Atelier', 'Werkstatt', 'Premiere'].entries()) {
    await send(page, 'POST', '/tiers', {
      name,
      status: 'published',
      benefits:
        i === 1
          ? ['Alle Aufnahmen', 'Hinter den Kulissen', 'Einmal im Monat eine Fragerunde']
          : ['Alle Aufnahmen'],
      giftable: true,
      prices: [{ currency: 'CHF', model: 'fixed', amount_minor: 1000 + i * 500, billing_interval: 'month' }],
    });
  }
  if (!isMobile) await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto('/studio/website');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const tools = async (name: string) => {
    if (await button('Werkzeuge').isVisible()) await button('Werkzeuge').click();
    await page.locator('.we-tabs').getByRole('button', { name }).click();
  };
  const close = async () => {
    if (await button('Zur Seite').isVisible()) await button('Zur Seite').click();
  };
  const view = page.locator('.we-viewport');
  const club = '.site-block:has(.feature.club)';
  const track = view.locator('.ow-plans.slider');
  await tools('Vorlagen');
  await page
    .locator('.we-templates')
    .getByRole('button', { name: /Geteilt/ })
    .click();
  await tools('Aufbau');
  await page.locator('.we-section .we-fill').filter({ hasText: 'Mitgliedschaft' }).first().click();
  await openWebsitePanel(page, 'Layout');
  const layout = page.getByRole('combobox', { name: 'Darstellung', exact: true });
  await layout.selectOption('grid');
  await page.getByLabel('Angebote anzeigen').selectOption('memberships');
  await expect(view.locator('.ow-plans.grid .offer')).toHaveCount(4);
  if (!isMobile) await expectMembershipLinkBelowCards(view.locator(club));
  await layout.selectOption('slider');
  const visible = page.getByRole('slider', { name: /Gleichzeitig sichtbar/ });
  await visible.press('End');
  await visible.press('ArrowLeft');
  const position = page.getByLabel('Position der Slider-Navigation');
  await expect(position).toHaveValue('center');
  if (!isMobile) {
    for (const option of ['center', 'left', 'right']) {
      await position.selectOption(option);
      const controls = view.locator('.ow-offers .ow-slider-controls');
      await expect(controls).toHaveAttribute('data-position', option);
      const box = (await track.boundingBox())!;
      const first = (await controls.locator('button').first().boundingBox())!;
      const last = (await controls.locator('button').last().boundingBox())!;
      const left = first.x - box.x;
      const right = box.x + box.width - last.x - last.width;
      expect(Math.abs(option === 'center' ? left - right : option === 'left' ? left : right)).toBeLessThan(2);
      expect(first.width).toBe(34);
      expect(first.height).toBe(34);
      expect(first.y - box.y - box.height).toBeGreaterThanOrEqual(14);
      await expectMembershipLinkBelowCards(view.locator(club));
    }
  }
  await position.selectOption('title');
  await close();
  const start = isMobile ? [1] : [1, 2, 3];
  const next = isMobile ? [2] : [2, 3, 4];
  await expect.poll(() => visibleCards(track)).toEqual(start);
  await expectEqualPlans(track);
  const header = view.locator('.feature.club');
  await expectNavigationAtTitle(header, isMobile);
  if (!isMobile) {
    await page.setViewportSize({ width: 1660, height: 1080 });
    await expect(view.locator('.website')).toHaveAttribute('data-template', 'split');
    await expectNavigationAtTitle(header, false);
    await page.setViewportSize({ width: 1920, height: 1080 });
  }
  await expectMembershipLinkBelowCards(view.locator(club));
  if (!isMobile) await drag(track);
  else await header.getByRole('button', { name: 'Weiter' }).click();
  await expect.poll(() => visibleCards(track)).toEqual(next);
  await tools('Stil');
  await page.locator('.we-tools summary').filter({ hasText: 'Bereichsseiten' }).click();
  await page.getByLabel('Mitgliedschaft & Angebote').selectOption('slider');
  await visible.press('Home');
  await position.selectOption('title');
  await close();
  await expect(view.locator('.we-hub .ow-plans.slider .offer')).toHaveCount(5);
  await expectNavigationAtTitle(view.locator('.we-hub'), isMobile);
  await expect.poll(() => visibleCards(track)).toEqual([1]);
  await button('Entwurf sichern').click();
  await expect(page.locator('.we-status')).toHaveText('Entwurf gesichert');
  await page.reload();
  await expect.poll(() => visibleCards(track)).toEqual(start);
  await button('Veröffentlichen').click();
  await button('Jetzt veröffentlichen').click();
  await expect(page.locator('.we-status')).toHaveText('Veröffentlicht');
  const reader = await browser.newContext({ locale: 'de-CH', viewport: page.viewportSize() });
  const fan = await reader.newPage();
  const publicTrack = fan.locator('.ow-plans.slider');
  await fan.goto(home);
  await expect(publicTrack.locator('.offer')).toHaveCount(4);
  await expectEqualPlans(publicTrack);
  await expectNavigationAtTitle(fan.locator('.feature.club'), isMobile);
  await expectMembershipLinkBelowCards(fan.locator(club));
  await expect.poll(() => visibleCards(publicTrack)).toEqual(start);
  if (!isMobile) await drag(publicTrack);
  else await publicTrack.press('ArrowRight');
  await expect.poll(() => visibleCards(publicTrack)).toEqual(next);
  await expect(publicTrack.locator('.offer').nth(1).locator('button.bbtn').last()).toBeEnabled();
  await fan.goto(home + '/mitgliedschaft');
  await expect(publicTrack.locator('.offer')).toHaveCount(5);
  await expectNavigationAtTitle(fan.locator('.cp-main section').filter({ has: publicTrack }), isMobile);
  await expect.poll(() => visibleCards(publicTrack)).toEqual([1]);
  await expect(fan.locator('[id^="stufe-"]')).toHaveCount(4);
  await reader.close();
});

test('blättert in FAQ, Terminen und Linklisten und öffnet nur bei einem Klick', async ({
  page,
  isMobile,
}) => {
  test.setTimeout(69000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('popup', () => errors.push('Neuer Tab'));
  await openArea(page);
  await publishPage(page);
  await page.goto('/studio/website');
  const btn = (name: string) => page.getByRole('button', { name, exact: true });
  const view = page.locator('.we-viewport');
  for (const [name, kind] of [
    ['Q & A', 'faq'],
    ['Termine', 'events'],
    ['Linkliste', 'links'],
  ] as const) {
    if (await btn('Werkzeuge').isVisible()) await btn('Werkzeuge').click();
    await page.locator('.we-tabs').getByRole('button', { name: 'Aufbau' }).click();
    if (kind === 'faq')
      await expect(page.locator('.we-add').getByRole('button', { name: 'Fragen & Antworten' })).toHaveCount(
        0,
      );
    await page.locator('.we-add').getByRole('button', { name, exact: true }).click();
    await expectClosedPanels(page);
    await openWebsitePanel(page, 'Layout');
    await page.getByRole('combobox', { name: 'Darstellung', exact: true }).selectOption('slider');
    if (kind === 'links') {
      const links = await openWebsitePanel(page, 'Links verwalten');
      await expect(links.getByRole('button', { name: 'Link hinzufügen' })).toBeVisible();
    } else {
      await openWebsitePanel(page, 'Einträge');
      for (const n of [1, 2]) {
        await btn('+ Eintrag hinzufügen').click();
        await page
          .getByLabel(kind === 'faq' ? 'Frage' : 'Termin', { exact: true })
          .last()
          .fill('Eintrag ' + n);
        await page
          .getByLabel(kind === 'faq' ? 'Antwort' : 'Datum', { exact: true })
          .last()
          .fill(kind === 'faq' ? 'Antwort ' + n : '2027-04-0' + n);
      }
    }
    if (await btn('Zur Seite').isVisible()) await btn('Zur Seite').click();
    const track = view.locator('.feature.' + kind + ' .ow-grid.slider').last();
    await expect(track).toHaveAttribute('tabindex', '0');
    if (isMobile) await track.locator('..').getByRole('button', { name: 'Weiter' }).click();
    else await drag(track);
    await expect.poll(() => visibleCards(track)).toEqual([2]);
    if (kind === 'faq') {
      await expect(track.locator('details[open]')).toHaveCount(0);
      await track.locator('summary').nth(1).click();
      await expect(track.getByText('Antwort 2')).toBeVisible();
    }
    if (kind === 'links') {
      await track.press('Home');
      await expect.poll(() => visibleCards(track)).toEqual([1]);
      await track.getByRole('link').first().click();
      await expect(view.locator('.we-hub')).toBeVisible();
    }
  }
  expect(errors).toEqual([]);
});

test('veröffentlicht die Wunschliste als Slider und ein individuell gestaltetes Vereinsheft genau einmal', async ({
  page,
  browser,
  isMobile,
}) => {
  test.setTimeout(100_000);
  page.setDefaultTimeout(10000);
  const handle = await openArea(page);
  await publishPage(page);
  await send(page, 'PUT', '/wishlist/settings', {
    enabled: true,
    suggestions: false,
    stream: false,
    thanks: '',
    birthday: null,
  });
  const product = 'https://example.org/mikrofon';
  for (const title of ['Stativ', 'Kopfhörer', 'Mikrofon']) {
    await send(page, 'POST', '/wishlist/items', {
      title,
      description: '',
      url: title === 'Mikrofon' ? product : null,
      media_id: null,
      target_minor: 5000,
      collective: true,
      birthday: false,
    });
  }
  const edit = (body: object) => send(page, 'POST', '/fm/studio', body);
  await edit({ op: 'enable', enabled: true });
  const { id: book } = await edit({ op: 'book', input: { title: 'Unser FC', slug: 'unser-fc' } });
  const { id: stand } = await edit({ op: 'import', book, episode: 8, packet: season(), confirm: true });
  await edit({ op: 'edit', book, stand, episode: 8, input: { headline: 'Auftakt der Saison' } });
  await edit({ op: 'release', book, stand });

  await page.goto('/studio/website');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const add = async (name: string) => {
    if (await button('Werkzeuge').isVisible()) await button('Werkzeuge').click();
    await page.locator('.we-tabs').getByRole('button', { name: 'Aufbau' }).click();
    // Bereits vorhandene Inhalte sind sofort bearbeitbar. Hier auch das manuelle Wiedereinfügen prüfen.
    await page
      .locator('.we-section')
      .filter({ hasText: name })
      .getByRole('button', { name: 'Entfernen' })
      .click();
    await page.locator('.we-add').getByRole('button', { name, exact: true }).click();
  };
  await add('Wunschliste');
  await openWebsitePanel(page, 'Layout');
  await page.getByRole('combobox', { name: 'Darstellung', exact: true }).selectOption('slider');
  const visible = page.getByRole('slider', { name: /Gleichzeitig sichtbar/ });
  await visible.press('Home');
  await visible.press('ArrowRight');
  await expect(visible).toHaveValue('2');
  await page.getByLabel('Position der Slider-Navigation').selectOption('title');
  await page.getByLabel('Automatisch abspielen').check();
  await page.getByRole('slider', { name: /Wechselintervall/ }).press('Home');
  await expect(page.getByRole('slider', { name: /Wechselintervall/ })).toHaveValue('2');

  await openWebsitePanel(page, 'Gestaltung');
  await page.getByLabel('Kartenrahmen anzeigen').uncheck();

  const wishlist = '.site-block:has(.feature.wishlist)';
  const football = '.site-block:has(.feature.football)';
  const preview = page.locator('.we-viewport');
  const bookCard = preview.locator(football).locator('article');
  await add('Vereinsheft');
  await expectClosedPanels(page);
  await page.getByLabel('Heft auswählen').selectOption(book);
  const panel = await openWebsitePanel(page, 'Vereinsheft gestalten');
  const style = panel.getByLabel('Kartenstil');
  await style.selectOption('cover');
  await expect(bookCard).toHaveAttribute('data-book-style', 'cover');
  await style.selectOption('compact');
  await panel.getByLabel('Text auf der Karte').fill('Neues vom Spielfeld');
  await panel.getByRole('button', { name: 'Hintergrundbild' }).click();
  await page.getByLabel('Neues öffentliches Bild hochladen').setInputFiles(PHOTO);
  await panel.getByRole('slider', { name: /Bildausschnitt/ }).press('End');
  await panel.getByRole('slider', { name: /Farbüberlagerung/ }).press('ArrowLeft');
  await openWebsitePanel(page, 'Gestaltung');
  await page.getByLabel('Kartenrahmen anzeigen').uncheck();
  await page.getByRole('combobox', { name: 'Fläche', exact: true }).selectOption('custom');
  await page.getByLabel('Hintergrund', { exact: true }).fill('#123456');
  await page.getByLabel('Schrift', { exact: true }).fill('#fff4d0');
  if (await button('Zur Seite').isVisible()) await button('Zur Seite').click();
  await expect(preview.locator(wishlist).locator('.ow-slider article')).toHaveCount(3);
  await expect(bookCard).toHaveAttribute('data-book-style', 'compact');
  await expect(bookCard).toHaveCSS('border-top-width', '0px');
  await expect(preview.locator(wishlist).locator('.ow-slider article').first()).toHaveCSS(
    'border-top-width',
    '0px',
  );
  await expect(bookCard.getByRole('link', { name: /Neues vom Spielfeld/ })).toHaveAttribute(
    'href',
    /\/vereinsheft\/unser-fc\?preview=guest$/,
  );
  await button('Veröffentlichen').click();
  await button('Jetzt veröffentlichen').click();
  await expect(page.locator('.we-status')).toHaveText('Veröffentlicht');

  const reader = await browser.newContext({
    locale: 'de-CH',
    viewport: page.viewportSize(),
    reducedMotion: 'reduce',
  });
  const fan = await reader.newPage();
  await fan.goto('http://' + handle + '.localhost:3100');
  const wishes = fan.locator(wishlist);
  fan.setDefaultTimeout(10000);
  const track = wishes.locator('.ow-slider .ow-grid.slider');
  await expect(fan.locator('article[id^="wunsch-"]')).toHaveCount(3);
  await expect(track.locator('article')).toHaveCount(3);
  await expect(track.getByRole('link')).toHaveAttribute('href', product);
  await expectNavigationAtTitle(wishes, isMobile);
  await expectAccessible(fan);
  await expect.poll(() => visibleCards(track)).toEqual(isMobile ? [1] : [1, 2]);
  const controls = wishes.locator('.ow-slider-controls');
  await controls.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await expect(track).toBeInViewport();
  await controls.getByRole('button', { name: 'Abspielen' }).click();
  await expect.poll(() => visibleCards(track), { timeout: 4500 }).toEqual(isMobile ? [2] : [2, 3]);
  await controls.getByRole('button', { name: 'Pause' }).click();
  await controls.getByRole('button', { name: 'Zurück' }).click();
  await expect.poll(() => visibleCards(track)).toEqual(isMobile ? [1] : [1, 2]);

  const section = fan.locator(football);
  await expect(section).toHaveCSS('background-image', /linear-gradient.*url\(.*display/);
  await expect(section).toHaveCSS('background-position', '50% 100%');
  await expect(section).toHaveCSS('--book-overlay', '74%');
  await expect(section).toHaveCSS('background-color', 'rgb(18, 52, 86)');
  await expect(section).toHaveCSS('color', 'rgb(255, 244, 208)');
  await expect(section.locator('article')).toHaveAttribute('data-book-style', 'compact');
  await expect(section.locator('article')).toHaveCSS('border-top-width', '0px');
  await expect(track.locator('article').first()).toHaveCSS('border-top-width', '0px');
  await expect(section).toContainText('Neues vom Spielfeld');
  const link = 'a[href$="/vereinsheft/unser-fc"]';
  await expect(fan.locator(link)).toHaveCount(1);
  await section.locator(link).click();
  await expect(fan.getByRole('heading', { name: 'Auftakt der Saison' })).toBeVisible();

  // Die bisherigen automatischen Bereiche dürfen beim Ausblenden und Löschen nicht zurückkehren.
  await page.reload();
  if (await button('Werkzeuge').isVisible()) await button('Werkzeuge').click();
  await page.locator('.we-tabs').getByRole('button', { name: 'Aufbau' }).click();
  const sections = page.locator('.we-section');
  await sections.filter({ hasText: 'Wunschliste' }).getByRole('button', { name: 'Ausblenden' }).click();
  await sections.filter({ hasText: 'Vereinsheft' }).getByRole('button', { name: 'Entfernen' }).click();
  if (await button('Zur Seite').isVisible()) await button('Zur Seite').click();
  await button('Veröffentlichen').click();
  await button('Jetzt veröffentlichen').click();
  await expect(page.locator('.we-status')).toHaveText('Veröffentlicht');
  await fan.goto('http://' + handle + '.localhost:3100');
  await expect(fan.locator('.site-block').first()).toBeVisible();
  await expect(fan.locator('article[id^="wunsch-"]')).toHaveCount(0);
  await expect(fan.locator(link)).toHaveCount(0);
  await reader.close();
});
