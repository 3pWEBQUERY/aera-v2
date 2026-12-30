import { Client } from 'pg';
import type { Website } from '@aera/core/website';
import { env } from '../playwright.config';
import {
  test,
  expect,
  expectAccessible,
  openArea,
  publishPage,
  send,
  shot,
  uploadFile,
  linkFor,
  newEmail,
  openFan,
} from './helpers';
import { visitor } from './shop';

test('veröffentlicht ein Social-Profil mit Galerie, Feed, öffentlicher Pinnwand und eigener Domain', async ({
  page,
  isMobile,
}) => {
  test.setTimeout(135000);
  const handle = await openArea(page);
  await publishPage(page);
  const published = await (
    await page.request.get('/v1/creators/' + handle + '/posts?preview_as=visitor')
  ).json();
  const collection = await send(page, 'POST', '/collections', {
    kind: 'collection',
    title: 'Start hier',
    post_ids: [published.items[0].id],
  });
  const forum = await send(page, 'POST', '/forums', { name: 'Werkstatt' });
  await send(page, 'POST', '/forums/' + forum.id + '/threads', {
    type: 'text',
    title: 'Welche Aufnahme soll als Nächstes kommen?',
  });
  const names = ['Blaupause', 'Tram bei Nacht', 'Nach dem Regen'];
  for (const [i, file] of ['atelier-kobalt.jpg', 'fan-tram.jpg', 'weg-beitrag.jpg'].entries()) {
    const media_id = await uploadFile(page, 'public/beispiele/' + file);
    const { id } = await send(page, 'POST', '/posts', {
      type: 'image',
      title: names[i],
      blocks: [{ kind: 'paragraph', content: { text: 'Ein Einblick in die neue Serie.' } }],
      media: [{ media_id, is_locked: false }],
      access: [{ kind: 'public' }],
    });
    await send(page, 'POST', '/posts/' + id + '/publish', {});
  }
  const site: Website = {
    format: 1,
    type: 'portfolio',
    brand: 'Mira Vale',
    style: { bg: '#14131a', ink: '#faf8ff', color: '#c6adff', font: 'grotesk', r: 8, gap: 28 },
    pages: [
      {
        id: 'home',
        name: 'Start',
        slug: '',
        blocks: [
          {
            id: 'profile',
            kind: 'hero',
            visible: true,
            title: 'Mira Vale',
            kicker: 'Musik · Zürich',
            text: 'Ich mache Beats aus den Geräuschen der Stadt.',
            social: {
              variant: 'gallery',
              start: 'gallery',
              tabs: [
                { key: 'gallery' },
                { key: 'feed' },
                { key: 'club' },
                { key: 'events' },
                { key: 'membership' },
              ],
              board: 'board:' + forum.id,
              highlights: ['collection:' + collection.id],
            },
          },
          {
            id: 'agenda',
            kind: 'events',
            visible: true,
            title: 'Konzerte',
            entries: [{ heading: 'Live aus dem Studio', body: '2099-05-02' }],
          },
        ],
      },
    ],
    nav: [],
    foot: [],
  };
  const { revision, basis } = await (await page.request.get('/v1/creators/me/website')).json();
  await send(page, 'POST', '/creators/me/website/publish', { site, revision, basis });
  const { page: fan, context } = await visitor(page);
  const errors: string[] = [];
  fan.on('pageerror', (e) => errors.push(e.message));
  const url = 'http://' + handle + '.localhost:3100';
  fan.setDefaultTimeout(12000);
  const profile = fan.locator('[data-social]');
  const button = (name: string) => profile.getByRole('button', { name, exact: true });
  try {
    await fan.goto(url);
    await expect(profile.locator('[data-view="gallery"] a')).toHaveCount(4);
    await expect(profile.getByRole('link', { name: /Start hier/ })).toBeVisible();
    for (const width of isMobile ? [320, 390] : [768, 1440]) {
      await fan.setViewportSize({ width, height: 925 });
      await expectAccessible(fan);
    }
    await shot(fan, 'social-galerie');
    await button('Feed').press('Enter');
    await expect(fan).toHaveURL(/ansicht=feed/);
    await expect(profile.locator('article')).toHaveCount(4);
    const image = profile.locator('article').first().locator('img').first();
    await expect.poll(() => image.evaluate((node: HTMLImageElement) => node.naturalWidth)).toBeGreaterThan(0);
    await shot(fan, 'social-feed');
    await expectAccessible(fan);
    await profile.locator('h2').getByRole('link', { name: 'Nach dem Regen', exact: true }).click();
    await expect(fan).toHaveURL(/beitrag\//);
    await fan.goBack();
    await expect(button('Feed')).toHaveAttribute('aria-pressed', 'true');
    await button('Club').click();
    await expect(profile).toContainText('Welche Aufnahme soll als Nächstes kommen?');
    await shot(fan, 'social-club');
    await expectAccessible(fan);
    await button('Termine').click();
    await expect(profile).toContainText('Live aus dem Studio');
    const hostname = handle + '.test';
    const db = new Client({ connectionString: env.DATABASE_URL });
    await db.connect();
    try {
      await db.query(
        "insert into custom_domains(creator_id,hostname,status,verification_token,activated_at) select id,$1,'active','test',now() from creators where handle=$2",
        [hostname, handle],
      );
    } finally {
      await db.end();
    }
    await fan.goto('http://' + hostname + ':3100/?ansicht=feed');
    await expect(button('Feed')).toHaveAttribute('aria-pressed', 'true');
    await expect(
      profile.locator('h2').getByRole('link', { name: 'Nach dem Regen', exact: true }),
    ).toHaveAttribute('href', 'http://' + hostname + ':3100/beitrag/nach-dem-regen');
    await profile.getByRole('link', { name: 'Kostenlos folgen' }).click();
    await expect(fan).toHaveURL(/anmelden/);
    expect(decodeURIComponent(decodeURIComponent(fan.url()))).toContain('/c/' + handle + '?ansicht=feed');
    expect(errors).toEqual([]);
  } finally {
    await context.close();
  }
});

test('übernimmt die Feed-Vorlage als zusätzliche Seite im Studio und erhält die alte Startseite', async ({
  page,
  isMobile,
}) => {
  test.setTimeout(100000);
  const handle = await openArea(page);
  await publishPage(page);
  await page.goto('/studio/website');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  if (await button('Werkzeuge').isVisible()) await button('Werkzeuge').click();
  await page.locator('.we-tabs').getByRole('button', { name: 'Vorlagen' }).click();
  await button('Social-Profil').click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: /^Feed Beiträge/ }).click();
  await dialog.getByLabel('Platzierung').selectOption('subpage');
  await expect(dialog.locator('[data-social=feed]')).toBeVisible();
  await shot(page, 'social-vorlage');
  await dialog.getByRole('button', { name: 'In Entwurf übernehmen' }).click();
  if (isMobile && (await button('Zur Seite').isVisible())) await button('Zur Seite').click();
  await expect(page.locator('[data-social=feed]')).toHaveCount(1);
  await button('Veröffentlichen').click();
  await button('Jetzt veröffentlichen').click();
  await expect(page.locator('.we-status')).toHaveText('Veröffentlicht');
  await page.goto('http://' + handle + '.localhost:3100/social');
  await expect(page.locator('[data-social=feed] article')).toHaveCount(1);
  await page.goto('http://' + handle + '.localhost:3100');
  await expect(page.locator('[data-social]')).toHaveCount(0);
});

test('folgt aus dem Social-Feed, blättert, reagiert, merkt und kommentiert als Fan', async ({
  page,
  browser,
}) => {
  test.setTimeout(100000);
  const handle = await openArea(page);
  await publishPage(page);
  const url = '/c/' + handle;
  const board = await send(page, 'POST', '/forums', {
    name: 'Klanglabor',
    auto: { approve_first: 1, seconds_between: 0 },
  });
  await send(page, 'POST', '/forums/' + board.id + '/threads', {
    type: 'poll',
    title: 'Was soll ich aufnehmen?',
    poll: { options: ['Tram', 'Regen'], multiple_choice: false },
  });
  for (let i = 0; i < 12; i++) {
    const { id } = await send(page, 'POST', '/posts', {
      type: 'text',
      title: 'Notiz ' + i,
      blocks: [{ kind: 'paragraph', content: { text: 'Aus dem Studio' } }],
      access: [{ kind: 'public' }],
    });
    await send(page, 'POST', '/posts/' + id + '/publish', {});
  }
  const site: Website = {
    format: 1,
    type: 'portfolio',
    brand: 'Atelier',
    style: { bg: '#fffcf8', ink: '#292127', color: '#96315d', font: 'sans', r: 18, gap: 32 },
    pages: [
      {
        id: 'home',
        name: 'Start',
        slug: '',
        blocks: [
          {
            id: 'titel',
            kind: 'hero',
            title: 'Atelier',
            visible: true,
            social: {
              variant: 'gallery',
              start: 'gallery',
              tabs: [{ key: 'gallery' }, { key: 'feed' }, { key: 'club', level: 1 }],
              board: 'board:' + board.id,
              highlights: [],
            },
          },
        ],
      },
    ],
    nav: [],
    foot: [],
  };
  const { revision, basis } = await (await page.request.get('/v1/creators/me/website')).json();
  await send(page, 'POST', '/creators/me/website/publish', { site, revision, basis });
  const fan = await openFan(browser, page, '10.77.89.10');
  fan.setDefaultTimeout(12000);
  const profile = fan.locator('[data-social]');
  const button = (name: string) => profile.getByRole('button', { name, exact: true });
  const dialog = fan.getByRole('dialog');
  const email = newEmail();
  try {
    await fan.goto(url);
    await expect(button('Club')).toHaveCount(0);
    await button('Feed').click();
    await profile.getByRole('link', { name: 'Kostenlos folgen' }).click();
    await dialog.getByLabel('E-Mail', { exact: true }).fill(email);
    await dialog.getByRole('button', { name: 'Link schicken' }).click();
    await fan.goto(await linkFor(email));
    await fan.getByRole('button', { name: 'Jetzt anmelden' }).click();
    await expect(fan).toHaveURL(url + '?ansicht=feed');
    await expect(profile.getByRole('link', { name: /Du folgst|Folge ich/ })).toBeVisible();
    const articles = profile.locator('article');
    await expect(articles).toHaveCount(12);
    await button('Weitere Beiträge').click();
    await expect(articles).toHaveCount(13);
    const first = articles.first();
    const heart = first.getByRole('button', { name: /Gefällt mir/ });
    await heart.click();
    await expect(heart).toHaveAttribute('aria-pressed', 'true');
    const menu = first.getByRole('button', { name: /^Mehr zu/ });
    await menu.click();
    await first.getByRole('button', { name: 'Auf die Leseliste' }).click();
    await expect(first.getByRole('status')).toHaveText('Auf der Leseliste');
    await button('Galerie').click();
    await expect(profile.locator('[data-view=gallery] a')).toHaveCount(13);
    await button('Feed').click();
    await expect(heart).toHaveAttribute('aria-pressed', 'true');
    await menu.click();
    await expect(first.getByRole('button', { name: 'Von der Leseliste nehmen' })).toBeVisible();
    await fan.keyboard.press('Escape');
    await articles.last().getByRole('link', { name: 'Kommentare' }).click();
    await expect(fan).toHaveURL(url + '/beitrag/hallo#kommentare');
    await fan.getByLabel('Dein Name', { exact: true }).fill('Lea');
    await fan.getByLabel('Schreib einen Kommentar').fill('Vielen Dank!');
    await fan.getByRole('button', { name: 'Kommentieren', exact: true }).click();
    await expect(fan.locator('.comment').filter({ hasText: 'Vielen Dank!' })).toBeVisible();
    await fan.goBack();
    await expect(articles).toHaveCount(13);
    await expect(articles.last()).toBeInViewport();
    await button('Club').click();
    const poll = profile.getByRole('article', { name: 'Was soll ich aufnehmen?' });
    await poll.getByLabel('Tram').check();
    await poll.getByRole('button', { name: 'Abstimmen' }).click();
    await expect(poll.getByRole('button', { name: 'Stimme ändern' })).toBeVisible();
    await profile.getByRole('button', { name: /Was möchtest du mit dem Club teilen/ }).click();
    await dialog.getByLabel('Titel', { exact: true }).fill('Eine eigene Tonspur');
    const created = fan.waitForResponse(
      (response) =>
        response.url().endsWith('/forums/' + board.id + '/threads') && response.request().method() === 'POST',
    );
    await dialog.getByRole('button', { name: 'Veröffentlichen' }).click();
    const entry = await (await created).json();
    expect(entry.status).toBe('pending');
    const topic = profile.getByRole('article', { name: 'Eine eigene Tonspur' });
    await expect(dialog).toBeHidden();
    await expect(topic).toHaveCount(0);
    const moderate = async (action: string) => {
      await send(page, 'POST', '/creators/' + handle + '/moderation/decisions', {
        action,
        thread_ids: [entry.id],
        reason: 'Test',
      });
      const update = fan.waitForResponse(
        (response) =>
          response.url().includes('/forums/' + board.id + '/threads?') &&
          response.url().includes('view=wall'),
      );
      await button('Pinnwand aktualisieren').click();
      await update;
    };
    await moderate('approve');
    await expect(topic).toBeVisible();
    await moderate('remove');
    await expect(poll.getByRole('button', { name: 'Stimme ändern' })).toBeVisible();
    await expect(topic).toHaveCount(0);
  } finally {
    await fan.context().close();
  }
});
