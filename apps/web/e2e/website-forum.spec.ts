import type { Website } from '@aera/core/website';
import { expect, openArea, publishPage, send, test } from './helpers';

test('zeigt lokale Beitragsdaten und öffnet ein Forum ohne Themen im Studio und auf der Website', async ({
  page,
}) => {
  test.setTimeout(80_000);
  const handle = await openArea(page);
  await publishPage(page);
  await send(page, 'PATCH', '/me', { time_zone: 'Europe/Berlin' });
  const board = await send(page, 'POST', '/forums', {
    name: 'Ideenrunde',
    description: 'Hier ist Platz für Fragen',
  });
  const posts = await page.request.get('/v1/creators/' + handle + '/posts?preview_as=visitor');
  const [post] = (await posts.json()).items;
  const date = new Intl.DateTimeFormat('de-DE', {
    timeZone: 'Europe/Berlin',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(new Date(post.published_at));
  const site: Website = {
    format: 1,
    type: 'classic',
    brand: 'Ideenwerkstatt',
    style: { bg: '#ffffff', ink: '#172233', color: '#204060', font: 'sans', r: 10, gap: 24 },
    pages: [
      {
        id: 'home',
        name: 'Start',
        slug: '',
        blocks: [
          { id: 'posts', kind: 'posts', title: 'Beiträge', visible: true },
          { id: 'forum', kind: 'forum', title: 'Diskussionen', visible: true },
        ],
      },
    ],
    nav: [],
    foot: [],
  };
  const path = '/creators/me/website';
  const { revision, basis } = await (await page.request.get('/v1' + path)).json();
  await send(page, 'POST', path + '/publish', { revision, basis, site });

  const openBoard = async () => {
    await expect(page.locator('[data-block="posts"] .ow-card').first()).toContainText(date);
    const card = page.locator('[data-block="forum"] .ow-card');
    await expect(card).toHaveCount(1);
    await expect(card).toContainText(board.name);
    await expect(card).toContainText(board.description);
    await card.click();
  };
  await page.goto('/studio/website');
  await openBoard();
  await expect(page.locator('.we-community h2')).toHaveText(board.name);
  await expect(page).toHaveURL('/studio/website');
  const home = 'http://' + handle + '.localhost:3100';
  await page.goto(home);
  await openBoard();
  await expect(page).toHaveURL(home + '/forum/' + board.slug);
  await expect(page.locator('.forum-intro h1')).toHaveText(board.name);
});
