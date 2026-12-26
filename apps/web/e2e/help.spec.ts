import { expect, expectAccessible, shot, test } from './helpers';

test('Das Hilfecenter liegt auf einer eigenen Domain und führt zurück ins Studio', async ({
  page,
  baseURL,
}) => {
  const origin = baseURL!.replace('://', '://help.');
  await page.goto('/hilfe');
  await expect(page).toHaveURL(origin + '/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Wie können wir');
  await page.evaluate(() => document.fonts.ready);
  await shot(page, 'hilfe');
  await expectAccessible(page);
  const search = page.getByRole('searchbox');
  await search.fill('namecheap');
  await page
    .getByRole('link', { name: /Eigene Domain bei Namecheap/ })
    .first()
    .click();
  await expect(page).toHaveURL(origin + '/artikel/eigene-domain');
  await expect(page.getByRole('link', { name: 'DNS-Einträge anzeigen' })).toHaveAttribute(
    'href',
    baseURL + '/studio/domain',
  );
  await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href', page.url());
  await shot(page, 'hilfe-artikel');
  await expectAccessible(page);
  await page.goto(origin + '/');
  await page.getByText('Themen entdecken').click();
  await expect(page.locator('.hc-grid a')).toHaveCount(8);
  await expect(page.locator('.hc-header')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await shot(page, 'hilfe-themen');
  await page.getByRole('button', { name: 'Mein Konto' }).click();
  await page.getByRole('link', { name: 'Anmeldung & Sicherheit' }).click();
  await page.getByRole('link', { name: 'Zwei-Faktor-Anmeldung einrichten' }).click();
  await expect(page).toHaveURL(origin + '/artikel/zweiter-faktor');
  await page.getByRole('link', { name: 'Zur Suche' }).click();
  await search.fill('2FA');
  await search.press('Enter');
  await expect(
    page.getByRole('main').getByRole('link', { name: 'Zwei-Faktor-Anmeldung einrichten' }),
  ).toBeVisible();
  await search.fill('xxyyz');
  await search.press('Enter');
  await expect(page.getByRole('heading', { name: /Keine Treffer/ })).toBeVisible();
  await expectAccessible(page);
  const robots = await page.request.get(origin + '/robots.txt');
  expect(await robots.text()).toContain('Sitemap: ' + origin + '/sitemap.xml');
  const map = await page.request.get(origin + '/sitemap.xml');
  const urls = await map.text();
  expect(urls).toContain(origin + '/artikel/social-media');
  expect(urls).toContain(origin + '/anleitungen');
  expect(urls).toContain(origin + '/artikel/umfrage');
  expect((await page.request.get(origin + '/artikel/gibts-nicht')).status()).toBe(404);
});

test('Videoanleitungen verbinden den Text mit der passenden Stelle im Film', async ({ page, baseURL }) => {
  const origin = baseURL!.replace('://', '://help.');
  await page.goto('/hilfe');
  await page.getByRole('link', { name: 'Videoanleitungen' }).click();
  await expect(page).toHaveURL(origin + '/anleitungen');
  await expect(page.locator('.hc-videos a')).toHaveCount(6);
  await expect(page.locator('video')).toHaveCount(0);
  await expectAccessible(page);
  await shot(page, 'hilfe-anleitungen', true);
  await page.getByRole('link', { name: /Deine Seite erstellen und veröffentlichen/ }).click();
  await expect(page).toHaveURL(origin + '/artikel/seite-veroeffentlichen');
  const video = page.locator('video');
  await expect(video).toHaveAttribute('src', '/tutorials/tutorial-de.mp4');
  await expect(video).toHaveAttribute('preload', 'none');
  await expect(page.locator('article ol li')).toHaveCount(8);
  await expectAccessible(page);
  const chapter = page.getByRole('button', { name: 'Video ab 1:08' });
  await chapter.press('Enter');
  const playing = () =>
    video.evaluate((v: HTMLVideoElement) => !v.paused && v.currentTime >= 68 && v.videoWidth > 0);
  await expect.poll(playing).toBe(true);
  await expect(page.locator('li[aria-current="step"]')).toContainText('Über mich');
  await video.evaluate((v: HTMLVideoElement) => {
    v.textTracks[0]!.mode = 'showing';
  });
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.textTracks[0]!.cues?.length)).toBe(34);
  await page.getByRole('button', { name: 'Nur Musik' }).click();
  await expect(video).toHaveAttribute('src', '/tutorials/tutorial-music-de.mp4');
  await expect.poll(playing).toBe(true);
  await page.getByRole('button', { name: 'Mit Kommentar' }).click();
  await expect(video).toHaveAttribute('src', '/tutorials/tutorial-de.mp4');
  await expect.poll(playing).toBe(true);
});

test('Die Suche öffnet die englische Anleitung auch bei fehlendem Video', async ({ page, baseURL }) => {
  const origin = baseURL!.replace('://', '://help.');
  await page.goto('/hilfe/suche?sprache=en&q=poll+video');
  await page.getByRole('link', { name: /Create and schedule a poll/ }).click();
  await expect(page).toHaveURL(origin + '/artikel/umfrage');
  await expect(page.locator('video')).toHaveAttribute('src', '/tutorials/poll-en.mp4');
  await expect(page.locator('article ol li')).toHaveCount(7);
  await expect(page.locator('.hc-lang')).toBeEnabled();
  await page.route('**/tutorials/poll-en.mp4', (route) => route.abort());
  await page.getByRole('button', { name: 'Play from 0:11' }).click();
  await expect(page.getByRole('status')).toContainText('The video couldn’t load');
  await expect(page.getByText(/Ask one clear question/)).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open posts' })).toHaveAttribute(
    'href',
    baseURL + '/studio/beitraege',
  );
});
