import type { Website } from '@aera/core/website';
import { expect, expectAccessible, openArea, publishPage, send, shot, test } from './helpers';
import { openWebsitePanel } from './website';

test('richtet den Chat ein und zeigt Kanäle und Nachrichten nur für die jeweilige Rolle', async ({
  page,
  browser,
}) => {
  test.setTimeout(90_000);
  const handle = await openArea(page);
  await publishPage(page);
  const site: Website = {
    format: 1,
    type: 'classic',
    brand: 'Treffpunkt',
    style: { bg: '#ffffff', ink: '#172233', color: '#204060', font: 'sans', r: 10, gap: 24 },
    pages: [
      {
        id: 'home',
        name: 'Start',
        slug: '',
        blocks: [
          { id: 'intro', kind: 'text', title: 'Willkommen', visible: true },
          { id: 'chat', kind: 'rooms', title: 'Kaffeepause', view: 'grid', visible: true },
        ],
      },
    ],
    nav: [{ id: 'community', label: 'Zum Chat', target: 'anchor:home:chat' }],
    foot: [],
  };
  const path = '/creators/me/website';
  const { revision, basis } = await (await page.request.get('/v1' + path)).json();
  await send(page, 'POST', path + '/publish', { revision, basis, site });
  await page.goto('/studio/website');
  const view = page.locator('.we-viewport');
  const section = view.locator('[data-block="chat"]');
  const cards = section.locator('.ow-card');
  await expect(section.getByRole('link', { name: /Chat einrichten/ })).toHaveAttribute(
    'href',
    '/studio/chat',
  );
  const guest = await browser.newContext({ locale: 'de-CH', viewport: page.viewportSize() });
  const fan = await guest.newPage();
  const home = 'http://' + handle + '.localhost:3100';
  await fan.goto(home);
  await expect(fan.getByRole('heading', { name: 'Willkommen' })).toBeVisible();
  await expect(fan.locator('[data-block="chat"]')).toHaveCount(0);
  const jump = fan.locator('a[href$="#abschnitt-rooms"]');
  await expect(jump).toHaveCount(0);

  const room = await send(page, 'POST', '/forums', {
    kind: 'chat',
    name: 'Kreativrunde',
    description: 'Hier besprechen wir neue Ideen.',
    icon: '☕',
    titles_public: true,
  });
  await send(page, 'POST', '/forums', { kind: 'chat', name: 'Backstage', titles_public: false });
  await send(page, 'POST', '/chats/' + room.id + '/messages', {
    blocks: [{ kind: 'paragraph', content: { text: 'Das nächste Motiv' } }],
  });
  await page.reload();
  await expect(cards).toHaveCount(2);
  await expect(cards.first()).toContainText(room.description);
  await expect(cards.first()).toContainText('☕');
  await section.getByRole('heading', { name: 'Kaffeepause' }).click();
  await expect(page.getByRole('link', { name: /Kanäle verwalten/ })).toHaveAttribute('href', '/studio/chat');
  await openWebsitePanel(page, 'Inhalte auswählen');
  const description = page.getByLabel('Kanalbeschreibung anzeigen');
  await description.uncheck();
  await expect(cards.first()).not.toContainText(room.description);
  await description.check();
  await page.getByRole('button', { name: 'Chat-Übersicht ansehen' }).click();
  await view.getByRole('link', { name: /Kreativrunde/ }).click();
  await expect(view.locator('.we-message')).toContainText('Das nächste Motiv');
  await expect(page).toHaveURL('/studio/website');
  await page.getByLabel('Seite anzeigen').selectOption('home');
  await page.getByRole('button', { name: 'Vorschau', exact: true }).click();
  await expect(cards).toHaveCount(1);
  await expect(cards.first()).toContainText('Für Follower');
  await expect(section).not.toContainText(room.description);
  await expect(section).not.toContainText('☕');
  await page.getByLabel('Vorschau als').selectOption('follower');
  await expect(cards).toHaveCount(2);
  await cards.first().click();
  await expect(view.locator('.we-message')).toContainText('Das nächste Motiv');
  await page.getByLabel('Vorschau als').selectOption('visitor');
  await expect(view.locator('.we-locked')).toBeVisible();
  await expect(view).not.toContainText('Das nächste Motiv');

  await fan.reload();
  await expect(jump.first()).toBeAttached();
  const publicCards = fan.locator('[data-block="chat"] .ow-card');
  await expect(publicCards).toHaveCount(1);
  await expect(publicCards.first()).toHaveAttribute('href', home + '/chat/' + room.slug);
  await expect(publicCards.first()).toContainText('Für Follower');
  await expect(publicCards.first()).not.toContainText(room.description);
  await guest.close();

  // Bisherige Emojis bleiben beim Bearbeiten ausgewählt. Ein neues Symbol wird als SVG angezeigt.
  const edit = '/studio/chat/' + room.id;
  await page.goto(edit);
  const symbols = page.getByRole('radiogroup', { name: 'Symbol' });
  await expect(page.getByRole('textbox', { name: 'Symbol' })).toHaveCount(0);
  await expect(symbols.getByRole('radio', { name: '☕' })).toBeChecked();
  const save = async () => {
    const saved = page.waitForResponse(
      (response) =>
        response.url().endsWith('/v1/forums/' + room.id) && response.request().method() === 'PATCH',
    );
    await page.getByRole('button', { name: 'Speichern', exact: true }).click();
    expect((await saved).ok()).toBe(true);
    await page.reload();
  };
  const standard = symbols.getByRole('radio', { name: 'Standard' });
  await standard.check();
  await standard.press('ArrowRight');
  const group = symbols.getByRole('radio', { name: 'Gruppe' });
  await expect(group).toBeChecked();
  const pathData = await symbols.locator('input:checked + span > svg path').first().getAttribute('d');
  expect(pathData).toBeTruthy();
  await save();
  await expect(group).toBeChecked();
  await expect(symbols.getByRole('radio')).toHaveCount(20);
  await page.goto('/studio/website');
  await expect(cards.first().locator('svg path').first()).toHaveAttribute('d', pathData!);
  await expect(cards.first()).not.toContainText('ov:community');
  await page.goto(edit);
  await standard.check();
  await save();
  await expect(standard).toBeChecked();
});

test('Kanal und Übersicht folgen der Breite der Website und behalten die Zugriffsrechte', async ({
  page,
  browser,
}) => {
  test.setTimeout(90_000);
  const handle = await openArea(page);
  await publishPage(page);
  const channel = await send(page, 'POST', '/forums', {
    name: 'Ovateo Chat',
    kind: 'chat',
    access: [
      { action: 'read', kind: 'public' },
      { action: 'thread', kind: 'follower' },
      { action: 'comment', kind: 'follower' },
    ],
  });
  const guest = await browser.newContext({ locale: 'de-CH', viewport: page.viewportSize() });
  const fan = await guest.newPage();
  const url = 'http://' + handle + '.localhost:3100/chat';
  const path = '/creators/me/website';
  for (const type of ['classic', 'split'] as const) {
    const site: Website = {
      format: 1,
      type,
      brand: 'Ovateo',
      style: {
        ...(type === 'classic'
          ? { bg: '#ffffff', ink: '#14161b', color: '#ffb590' }
          : { bg: '#121418', ink: '#f7f8f9', color: '#f1ba66', inset: 8 }),
        font: 'sans',
        r: 10,
        gap: 24,
      },
      pages: [
        {
          id: 'home',
          name: 'Start',
          slug: '',
          blocks: [{ id: 'chat', kind: 'rooms', title: 'Chat', visible: true }],
        },
      ],
      nav: [
        { id: 'start', label: 'Start', target: 'page:home' },
        { id: 'rooms', label: 'Chat', target: 'hub:chat' },
      ],
      foot: [],
    };
    const { revision, basis } = await (await page.request.get('/v1' + path)).json();
    await send(page, 'POST', path + '/publish', { revision, basis, site });
    await fan.goto(url + '/' + channel.slug);
    await expect(fan.getByRole('heading', { name: 'Ovateo Chat' })).toBeVisible();
    await expect(fan.getByRole('link', { name: 'Zum Mitschreiben anmelden' })).toHaveAttribute(
      'href',
      /anmelden/,
    );
    await expect(fan.getByRole('textbox')).toHaveCount(0);
    await expect(fan.locator('.chat-list')).toHaveCount(0);
    await shot(fan, 'kanal-' + type);
    await expectAccessible(fan);
    const checkWidth = async (selector: string) => {
      const box = (await fan.locator(selector).boundingBox())!;
      const footer = (await fan.locator('.cp-foot').boundingBox())!;
      const brand = (await fan.locator('.ow-head .word').boundingBox())!;
      expect(box.x).toBeCloseTo(brand.x, 0);
      expect(box.x).toBeCloseTo(footer.x, 0);
      expect(box.width).toBeCloseTo(footer.width, 0);
      expect(await fan.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        fan.viewportSize()!.width,
      );
    };
    await checkWidth('.chat');
    await fan.getByRole('link', { name: 'Kanäle', exact: true }).click();
    await expect(fan).toHaveURL(url);
    await checkWidth('.forums');
  }
  // Auch nach einem Kanalwechsel bleiben Rollen und Nachrichten getrennt.
  const second = await send(page, 'POST', '/forums', {
    kind: 'chat',
    name: 'Neuigkeiten',
    icon: 'ov:bell',
    access: [
      { action: 'read', kind: 'public' },
      { action: 'thread', kind: 'follower' },
      { action: 'comment', kind: 'follower' },
    ],
  });
  await send(page, 'POST', '/chats/' + second.id + '/messages', {
    blocks: [{ kind: 'paragraph', content: { text: 'Neue Termine ab Freitag' } }],
  });
  await fan.goto(url + '/' + channel.slug);
  const rail = fan.getByRole('navigation', { name: 'Kanäle' });
  await rail.getByRole('link', { name: 'Neuigkeiten' }).click();
  await expect(fan.getByRole('log')).toContainText('Neue Termine ab Freitag');
  await expect(fan.locator('.chat-symbol svg')).toBeVisible();
  await expect(fan.getByRole('textbox')).toHaveCount(0);
  await shot(fan, 'kanal-nachrichten');
  await expectAccessible(fan);
  await rail.getByRole('link', { name: 'Ovateo Chat' }).click();
  await expect(fan.getByRole('heading', { name: 'Willkommen im Chat' })).toBeVisible();
  await expect(fan.getByRole('log')).not.toContainText('Neue Termine ab Freitag');
  await guest.close();
});
