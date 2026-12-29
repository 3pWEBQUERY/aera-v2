import type { Website } from '@aera/core/website';
import { expect, openArea, publishPage, send, test } from './helpers';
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
});
