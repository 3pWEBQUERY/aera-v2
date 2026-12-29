import type { Website } from '@aera/core/website';
import { expect, openArea, publishPage, send, test } from './helpers';

test('scrollt in der Vorschau und im Profil zum Abschnitt und wechselt Unterseiten ohne Neuladen', async ({
  page,
  isMobile,
}) => {
  test.setTimeout(80_000);
  const handle = await openArea(page);
  await publishPage(page);
  const site: Website = {
    format: 1,
    type: 'classic',
    brand: 'Atelier',
    sticky: true,
    headerHeight: 134,
    menuStyle: isMobile ? 'compact' : 'normal',
    style: { bg: '#ffffff', ink: '#172233', color: '#204060', font: 'sans', r: 10, gap: 36 },
    pages: [
      {
        id: 'home',
        slug: '',
        name: 'Start',
        blocks: Array.from({ length: 9 }, (_, i) => ({
          id: 'teil-' + i,
          kind: 'text',
          title: 'Kapitel ' + i,
          text: 'Ein Nachmittag in der Werkstatt. '.repeat(24),
          visible: true,
        })),
      },
      {
        id: 'tour',
        slug: 'rundgang',
        name: 'Rundgang',
        blocks: [{ id: 'tour', kind: 'text', title: 'Im Garten', visible: true }],
      },
    ],
    nav: [
      { id: 'start', label: 'Start', target: 'page:home' },
      { id: 'lesen', label: 'Lesen', target: 'anchor:home:teil-4' },
      { id: 'tour', label: 'Rundgang', target: 'page:tour' },
      { id: 'alle', label: 'Archiv', target: 'hub:posts' },
    ],
    foot: [],
  };
  const { revision, basis } = await (await page.request.get('/v1/creators/me/website')).json();
  await send(page, 'POST', '/creators/me/website/publish', { site, revision, basis });
  const head = page.locator('.ow-head');
  const destination = page.locator('[data-block="teil-4"]');
  async function follow(name: string) {
    const menu = head.locator('.ow-menu');
    if (await menu.isVisible()) await menu.locator('summary').click();
    await head.getByRole('link', { name, exact: true }).click();
    await expect(menu.locator('nav')).toBeHidden();
  }
  async function read() {
    await follow('Lesen');
    await expect(destination).toBeFocused();
    await expect
      .poll(async () => {
        const box = (await head.boundingBox())!;
        return Math.abs((await destination.boundingBox())!.y - box.y - box.height);
      })
      .toBeLessThan(2);
  }
  await page.goto('/studio/website');
  await page.getByRole('button', { name: 'Vorschau', exact: true }).click();
  await expect(page.getByLabel('Vorschau als')).toBeVisible();
  await read();
  await expect(page).toHaveURL('/studio/website');
  await follow('Start');
  await expect.poll(() => page.locator('.we-viewport').evaluate((el) => el.scrollTop)).toBe(0);

  const home = `http://${handle}.localhost:3100`;
  await page.goto(home + '/?sprache=de');
  await expect(head).toBeVisible();
  const documents: string[] = [];
  page.on('request', (req) => {
    if (req.resourceType() === 'document') documents.push(req.url());
  });
  await read();
  await expect(page).toHaveURL(home + '/?sprache=de#abschnitt-block-teil-4');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await follow('Start');
  await expect(page).toHaveURL(home + '/?sprache=de');
  expect(await page.evaluate(() => scrollY)).toBe(0);
  await page.goBack();
  await expect(page).toHaveURL(home + '/?sprache=de#abschnitt-block-teil-4');
  await follow('Rundgang');
  await expect(page).toHaveURL(home + '/rundgang');
  await expect(page.getByRole('heading', { name: 'Im Garten' })).toBeVisible();
  await follow('Archiv');
  await expect(page).toHaveURL(home + '/beitraege');
  await expect(page.getByRole('heading', { name: 'Beiträge', exact: true })).toBeVisible();
  expect(documents).toEqual([]);
});
