import type { Website } from '@aera/core/website';
import { addLiveChannel, endStreams, expect, openArea, publishPage, send, test } from './helpers';

test('richtet einen Stream ein und zeigt ihn nur mit passender Live-Übertragung', async ({
  page,
  baseURL,
}) => {
  test.setTimeout(90_000);
  const handle = await openArea(page);
  await publishPage(page);
  await page.goto('/studio/website');
  const tools = page.getByRole('button', { name: 'Werkzeuge', exact: true });
  if (await tools.isVisible()) await tools.click();
  await page.locator('.we-tabs').getByRole('button', { name: 'Aufbau' }).click();
  await page.locator('.we-add').getByRole('button', { name: 'Stream', exact: true }).click();
  await page.getByRole('combobox', { name: 'Plattform', exact: true }).selectOption('kick');
  const canvas = page.locator('.we-viewport');
  await expect(canvas.getByText('Stream-Vorschau')).toHaveCount(1);
  await expect(canvas.locator('a[href="/studio/kanaele"]')).toHaveCount(1);
  const back = page.getByRole('button', { name: 'Zur Seite', exact: true });
  if (await back.isVisible()) await back.click();
  await page.getByRole('button', { name: 'Entwurf sichern', exact: true }).click();
  await expect(page.locator('.we-status')).toHaveText('Entwurf gesichert');

  await send(page, 'PATCH', '/creators/me/features/stream_tools', { enabled: true });
  await addLiveChannel(handle, 'twitch', 'Atelier Twitch');
  await addLiveChannel(handle, 'kick', 'Atelier Kick');
  const { revision, basis, draft } = await (await page.request.get('/v1/creators/me/website')).json();
  const block = (draft as Website).pages[0]!.blocks.find((b) => b.kind === 'live')!;
  expect(block.streamPlatform).toBe('kick');
  const site: Website = {
    ...draft,
    pages: [
      {
        id: 'home',
        slug: '',
        name: 'Start',
        blocks: [{ id: 'title', kind: 'text', visible: true, title: 'Startseite' }],
      },
      { id: 'concert', slug: 'konzert', name: 'Konzert', blocks: [block] },
    ],
    nav: [{ id: 'concert', target: 'page:concert', label: 'Konzert' }],
    foot: [],
  };
  await send(page, 'POST', '/creators/me/website/publish', { site, revision, basis });
  await page.goto('/studio/website');
  await expect(canvas.locator('.live')).toHaveCount(0);
  const home = `http://${handle}.localhost:${new URL(baseURL!).port}`;
  await page.route('https://player.kick.com/**', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<p>Player</p>' }),
  );
  await page.goto(home + '/konzert');
  await expect(page.locator('.live')).toHaveCount(1);
  await expect(page.getByText('Atelier Kick spielt')).toBeVisible();
  await expect(page.locator('iframe')).toHaveCount(0);
  await page.getByRole('button', { name: /^Stream von Kick abspielen/ }).click();
  await expect(page.frameLocator('iframe[src*="player.kick.com"]').getByText('Player')).toBeVisible();
  await endStreams(handle);
  await page.goto(home);
  await expect(page.locator('.ow-head')).toBeVisible();
  await expect(page.locator('a[href$="/konzert"]')).toHaveCount(0);
  await expect(page.locator('.live-list')).toHaveCount(0);
});
