import type { Website } from '@aera/core/website';
import { expect, openArea, publishPage, send, test, uploadFile } from './helpers';

test('zeigt Besuchern geschützte Beitragsbilder nur hinter Milchglas', async ({ page }) => {
  test.setTimeout(90_000);
  const handle = await openArea(page);
  await publishPage(page);
  const media_id = await uploadFile(page, 'public/beispiele/fan-tram.jpg');
  const { id } = await send(page, 'POST', '/posts', {
    type: 'image',
    title: 'Hinter den Kulissen',
    locked_visibility: 'blurred',
    media: [{ media_id, is_locked: true }],
    access: [{ kind: 'follower' }],
  });
  await send(page, 'POST', '/posts/' + id + '/publish', {});
  const site: Website = {
    format: 1,
    type: 'classic',
    brand: 'Studio',
    style: { bg: '#ffffff', ink: '#172233', color: '#204060', font: 'sans', r: 10, gap: 32 },
    pages: [
      {
        id: 'home',
        slug: '',
        name: 'Start',
        blocks: [
          { id: 'feature', kind: 'post', title: 'Aktuell', visible: true },
          { id: 'magazin', kind: 'posts', title: 'Magazin', visible: true },
          { id: 'klassik', kind: 'posts', title: 'Archiv', visible: true, postStyle: 'classic' },
          { id: 'text', kind: 'posts', title: 'Ohne Bild', visible: true, showImage: false },
        ],
      },
    ],
    nav: [],
    foot: [],
  };
  const { revision, basis } = await (await page.request.get('/v1/creators/me/website')).json();
  await send(page, 'POST', '/creators/me/website/publish', { site, revision, basis });
  await page.context().clearCookies();
  const base = `http://${handle}.localhost:3100`;
  const image = '/v1/images/' + media_id;
  await page.goto(base);
  for (const block of ['feature', 'magazin', 'klassik']) {
    const preview = page.locator(`[data-block="${block}"] img`);
    await expect(preview).toHaveAttribute('src', image + '/blur');
    await preview.scrollIntoViewIfNeeded();
    await preview.evaluate((el) => (el as HTMLImageElement).decode());
  }
  await expect(page.locator('[data-block="text"] img')).toHaveCount(0);
  expect((await page.request.get(base + image + '/display')).status()).toBe(404);
  expect((await page.request.get(base + image + '/thumbnail')).status()).toBe(404);
  await page.goto(base + '/beitraege');
  await expect(page.locator('aside ol img').first()).toHaveAttribute('src', image + '/blur');
});
