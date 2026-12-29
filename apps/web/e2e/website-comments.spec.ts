import type { Website } from '@aera/core/website';
import {
  expect,
  openArea,
  openFan,
  publishPage,
  send,
  requestLink,
  linkFor,
  newEmail,
  test,
} from './helpers';

test('führt von Beitragskarten direkt zu den Kommentaren und respektiert Rolle und Freigabe', async ({
  page,
  browser,
}) => {
  test.setTimeout(90_000);
  const handle = await openArea(page);
  await publishPage(page);
  const site: Website = {
    format: 1,
    type: 'split',
    brand: 'Ufer',
    style: { bg: '#ffffff', ink: '#172233', color: '#204060', font: 'sans', r: 10, gap: 24 },
    pages: [
      {
        id: 'home',
        name: 'Start',
        slug: '',
        blocks: [
          { id: 'titel', kind: 'hero', title: 'Am See', visible: true, arrange: 'split' },
          { id: 'texte', kind: 'posts', title: 'Journal', visible: true, view: 'slider', cols: 1 },
        ],
      },
    ],
    article: { list: 'grid' },
    nav: [],
    foot: [],
  };
  const path = '/creators/me/website';
  const publish = async () => {
    const { revision, basis } = await (await page.request.get('/v1' + path)).json();
    await send(page, 'POST', path + '/publish', { revision, basis, site });
  };
  await publish();

  await page.goto('/studio/website');
  const view = page.locator('.we-viewport');
  const comments = view.locator('a[href$="/beitrag/hallo#kommentare"]');
  await expect(comments).toHaveAccessibleName('Kommentieren');
  await comments.click();
  await expect(view.locator('#kommentare')).toBeFocused();
  await expect(page).toHaveURL('/studio/website');
  await view.getByRole('button', { name: 'Als Creator kommentieren' }).click();
  await view.getByLabel('Schreib einen Kommentar').fill('Schöne Aussicht!');
  await view.getByRole('button', { name: 'Kommentieren', exact: true }).click();
  await expect(view.locator('.comment')).toContainText('Schöne Aussicht!');
  await view.locator('.we-back').click();
  await expect(comments).toBeFocused();
  await expect(comments).toHaveAccessibleName('Kommentare 1');
  await view.locator('.ow-all').click();
  await view.locator('.we-hub a[href$="#kommentare"]').click();
  await expect(view.locator('#kommentare')).toBeFocused();
  await page.getByRole('button', { name: 'Vorschau', exact: true }).click();
  await expect(page.getByLabel('Vorschau als')).toHaveValue('visitor');
  await expect(view.locator('.comments')).toContainText('Gäste müssen sich');
  await expect(view.locator('.comments textarea')).toHaveCount(0);

  const fan = await openFan(browser, page, '10.79.4.1');
  const home = 'http://' + handle + '.localhost:3100';
  await fan.goto(home);
  const direct = fan.locator('a[href$="/beitrag/hallo#kommentare"]');
  await expect(direct).toHaveAccessibleName('Kommentare 1');
  await direct.click();
  await expect(fan).toHaveURL(home + '/beitrag/hallo#kommentare');
  await expect(fan.locator('#kommentare')).toBeInViewport();
  await expect(fan.locator('.comments')).toContainText('Schöne Aussicht!');
  const login = fan.locator('.comments').getByRole('link', { name: 'Melde dich an,' });
  const returnTo = '/c/' + handle + '/beitrag/hallo#kommentare';
  await expect(login).toHaveAttribute(
    'href',
    'http://localhost:3100/anmelden?weiter=' + encodeURIComponent(returnTo),
  );
  await fan.goto(home + '/beitraege');
  await direct.click();
  await expect(fan).toHaveURL(home + '/beitrag/hallo#kommentare');
  await login.click();
  const email = newEmail();
  await requestLink(fan, email);
  await fan.goto(await linkFor(email));
  await expect(fan).toHaveURL(returnTo);
  await fan.getByLabel('Dein Name', { exact: true }).fill('Lea');
  await fan.getByLabel('Schreib einen Kommentar').fill('Ein schöner Tag!');
  await fan.getByRole('button', { name: 'Kommentieren', exact: true }).click();
  await expect(fan.locator('.comment').filter({ hasText: 'Ein schöner Tag!' })).toBeVisible();
  await fan.goto(home);
  await expect(direct).toHaveAccessibleName('Kommentare 2');

  site.article = { ...site.article, forum: false };
  await publish();
  await fan.reload();
  await expect(fan.locator('.ow-card')).toBeVisible();
  await expect(direct).toHaveCount(0);
  await fan.locator('.ow-card').click();
  await expect(fan.locator('article h1')).toHaveText('Hallo');
  await expect(fan.locator('.comments')).toHaveCount(0);
  await fan.context().close();
});
