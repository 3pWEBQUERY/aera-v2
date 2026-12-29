import { join } from 'node:path';
import type { Locator, Page } from '@playwright/test';
import { POST_DISPLAY } from '@aera/core/post-display';
import type { Website } from '@aera/core/website';
import {
  expect,
  expectAccessible,
  openArea,
  openCheckout,
  openDialog,
  publishPage,
  send,
  shot,
  sound,
  test,
  uploadFile,
} from './helpers';
import { openShop, visitor } from './shop';

async function publishArchive(page: Page, article?: Website['article']) {
  const site: Website = {
    format: 1,
    type: 'split',
    brand: 'Atelier Kobalt',
    style: { bg: '#121416', ink: '#faf9f8', color: '#b6c9fb', font: 'sans', r: 10, gap: 24 },
    pages: [
      {
        id: 'home',
        name: 'Start',
        slug: '',
        blocks: [{ id: 'journal', kind: 'posts', title: 'Journal', visible: true }],
      },
    ],
    article,
    nav: [],
    foot: [],
  };
  const { revision, basis } = await (await page.request.get('/v1/creators/me/website')).json();
  await send(page, 'POST', '/creators/me/website/publish', { site, revision, basis });
}

test('zeigt Titel und Text vor dem Song und der Umfrage im Feed und im geöffneten Beitrag', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const handle = await openArea(page);
  await publishPage(page);
  await send(page, 'PATCH', '/creators/me/theme', { post_display: { ...POST_DISPLAY, view: 'feed' } });
  const title = 'Nachtfahrt';
  const text = 'Hier ist die erste Aufnahme aus dem Studio. Wie gefällt euch der neue Refrain?';
  const dialog = page.getByRole('dialog');
  await page.goto('/studio');
  await page.getByRole('button', { name: 'Erstellen', exact: true }).click();
  await page.getByRole('button', { name: /^Beitrag Text, Bilder/ }).click();
  await dialog.getByRole('textbox', { name: 'Titel' }).fill(title);
  await dialog.getByRole('textbox', { name: 'Text', exact: true }).fill(text);
  await dialog.getByTestId('post-audio-file').setInputFiles(sound('Refrain.wav', 3));
  await expect(dialog.getByText(/0:03 · /)).toBeVisible();
  await dialog.getByRole('button', { name: 'Umfrage', exact: true }).click();
  await dialog.getByLabel('Frage').fill('Welche Version soll als Nächstes kommen?');
  await dialog.getByLabel('Antwort 1', { exact: true }).fill('Akustisch');
  await dialog.getByLabel('Antwort 2', { exact: true }).fill('Mit Band');
  await dialog.getByText('Alle', { exact: true }).click();
  await dialog.getByRole('button', { name: 'Veröffentlichen' }).click();
  await expect(dialog).toBeHidden();
  await publishArchive(page);

  const { page: fan, context } = await visitor(page);
  async function checkOrder(post: Locator) {
    const heading = post.getByRole('heading', { name: title, exact: true });
    const player = post.getByRole('region', { name: /^Audio/ });
    const parts = [heading, post.getByText(text, { exact: true }), player, post.locator('.poll')];
    await fan.evaluate(() => document.fonts.ready);
    let bottom = -Infinity;
    for (const part of parts) {
      await expect(part).toBeVisible();
      const box = (await part.boundingBox())!;
      expect(box.y).toBeGreaterThanOrEqual(bottom);
      bottom = box.y + box.height;
    }
    return { heading, player };
  }

  await fan.goto(`http://${handle}.localhost:3100/beitraege`);
  const item = fan.locator('.feed-item').filter({ hasText: title });
  const { heading, player } = await checkOrder(item);
  await expect(item.locator('.art')).toHaveCount(0);
  await shot(fan, 'website-song', true);
  await player.getByRole('button', { name: /^Abspielen/ }).click();
  await expect
    .poll(() => player.locator('audio').evaluate((audio: HTMLAudioElement) => audio.currentTime))
    .toBeGreaterThan(0);
  await heading.getByRole('link').click();
  await checkOrder(fan.locator('.article'));
  await context.close();
});

test('durchsucht und filtert das Archiv und blättert nach den Kommentaren in zwei Reihen', async ({
  page,
  isMobile,
}) => {
  test.setTimeout(120_000);
  if (!isMobile) await page.setViewportSize({ width: 1680, height: 980 });
  // «Hallo» ist öffentlich, «Hinter den Kulissen» erfordert einen Kauf.
  const { home } = await openShop(page);
  const tier = await send(page, 'POST', '/tiers', {
    name: 'Premiere',
    status: 'published',
    benefits: ['Zugang zum Atelier'],
    giftable: true,
    prices: [{ currency: 'CHF', model: 'fixed', amount_minor: 1200, billing_interval: 'month' }],
  });
  const image = await uploadFile(page, 'public/beispiele/atelier-kobalt.jpg');
  const publish = async (title: string, text: string, media?: string) => {
    const post = await send(page, 'POST', '/posts', {
      type: media ? 'image' : 'text',
      title,
      blocks: [{ kind: 'paragraph', content: { text } }],
      media: media ? [{ media_id: media, is_locked: false }] : [],
      access: [{ kind: 'public' }],
    });
    await send(page, 'POST', '/posts/' + post.id + '/publish', {});
    return post;
  };
  const sunset = await publish('Blaue Stunde', 'Zum Sonnenuntergang sieht das Wasser fast wie Tinte aus.');
  const featured = await publish('Farbspuren im Atelier', 'Aus den Skizzen wird ein neues Bild.', image);
  await publish(
    'Fensterplatz im Tram',
    'Meine Tonaufnahme auf der Heimfahrt.',
    await uploadFile(page, 'public/beispiele/fan-tram.jpg'),
  );
  await publish(
    'Am See',
    'Unterwegs mit der Kamera im ersten Morgenlicht.',
    await uploadFile(page, 'public/beispiele/weg-beitrag.jpg'),
  );
  await send(page, 'PUT', '/posts/' + featured.id + '/reaction', { emoji: '❤️' });
  await send(page, 'PUT', '/posts/' + sunset.id + '/reaction', { emoji: '❤️' });
  await send(page, 'POST', '/posts/' + featured.id + '/comments', { body: 'Wie mischst du das Blau?' });

  await publishArchive(page, { list: 'grid', cols: 1 });

  await page.goto('/studio/website');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  if (await button('Werkzeuge').isVisible()) await button('Werkzeuge').click();
  await button('Stil').click();
  for (const label of ['Beitragsseiten', 'Mitgliedschaft verschenken']) {
    await page.locator('.we-tools .we-group > summary').filter({ hasText: label }).click();
  }
  const giftImage = button('Geschenkbild');
  await giftImage.click();
  await page
    .getByLabel('Neues öffentliches Bild hochladen')
    .setInputFiles(join(import.meta.dirname, '../public/beispiele/atelier-kobalt-hoch.jpg'));
  await expect(giftImage.locator('img')).toHaveCount(1);
  const cover = (await giftImage.locator('img').getAttribute('src'))!.match(/[a-f0-9-]{36}/)![0]!;
  await page.getByLabel('Stufe zum Verschenken').selectOption(tier.id);
  await page.getByLabel('Text auf der Karte').fill('Verschenke Zeit im Atelier');
  await page.getByLabel('Vorausgewählte Dauer').selectOption('6');
  await expect(page.locator('.we-viewport aside')).toContainText('Verschenke Zeit im Atelier');
  await button('Veröffentlichen').click();
  await button('Jetzt veröffentlichen').click();
  await expect(page.locator('.we-status')).toHaveText('Veröffentlicht');
  const { page: fan, context } = await visitor(page);
  const archive = home + '/beitraege';
  const errors: string[] = [];
  fan.on('pageerror', (e) => errors.push(e.message));
  await fan.goto(archive);
  const title = fan.getByRole('heading', { name: 'Beiträge', level: 1 });
  const search = fan.getByRole('searchbox', { name: 'Beiträge suchen' });
  const sort = fan.getByRole('combobox', { name: 'Reihenfolge' });
  const cards = fan.locator('main .cp-posts :is(.post, .feed-item)');
  const side = fan.locator('main aside');
  const gift = side.getByRole('button', { name: /Verschenke Zeit im Atelier/ });
  const fits = async () => {
    expect(await fan.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(
      1,
    );
  };
  await expect(cards).toHaveCount(6);
  await expect(title).toBeVisible();
  await expect(gift).toContainText('Premiere');
  await expect(side.getByRole('heading', { name: /Geschenk/ })).toHaveCount(0);
  await expect(side.getByRole('heading', { name: 'Beliebte Posts' })).toBeVisible();
  await expect(side.locator('ol a').first()).toContainText('Farbspuren im Atelier');
  await expect(gift.locator('img')).toHaveAttribute('src', new RegExp(cover));
  async function checkEdges() {
    await fan.evaluate(() => document.fonts.ready);
    await fits();
    const heading = (await title.boundingBox())!;
    const footer = (await fan.locator('.cp-public > footer').boundingBox())!;
    const input = (await fan.getByRole('search').boundingBox())!;
    expect(Math.abs(heading.x - footer.x)).toBeLessThan(2);
    expect(Math.abs(input.x + input.width - footer.x - footer.width)).toBeLessThan(2);
    expect(input.y).toBeLessThan((await gift.boundingBox())!.y);
    if (!isMobile) {
      const first = (await cards.first().boundingBox())!;
      expect(input.x).toBeGreaterThan(first.x + first.width);
    }
  }
  await checkEdges();
  await send(page, 'PATCH', '/creators/me/theme', { layout: 'banner' });
  await fan.goto(archive);
  await expect(fan.locator('.layout-banner')).toBeVisible();
  await checkEdges();
  await expectAccessible(fan);
  await shot(fan, 'website-archiv');
  const checkout = await openCheckout(fan, /Verschenke Zeit im Atelier/);
  await expect(checkout.getByLabel('Dauer')).toHaveValue('6');
  await expect(checkout.getByText('CHF 72', { exact: true })).toBeVisible();
  await fan.keyboard.press('Escape');
  await expect(checkout).toBeHidden();

  await sort.selectOption('oldest');
  await expect(cards.first()).toContainText('Hallo');
  await sort.selectOption('popular');
  await expect(cards.first()).toContainText('Farbspuren im Atelier');
  await search.fill('Fensterplatz');
  await search.press('Enter');
  await expect(fan).toHaveURL(/suche=Fensterplatz/);
  await expect(sort).toHaveValue('popular');
  await expect(cards).toHaveCount(1);
  await expect(cards).toContainText('Fensterplatz im Tram');
  await fan.getByRole('search').getByRole('button', { name: 'Zurücksetzen' }).click();
  await expect(cards).toHaveCount(6);

  const dialog = fan.getByRole('dialog', { name: 'Beiträge filtern' });
  const open = () => openDialog(fan, /^Filter/, dialog);
  const apply = () => dialog.getByRole('button', { name: 'Filter anwenden' }).click();
  const text = dialog.getByRole('checkbox', { name: /^Text/ });
  const pictures = dialog.getByRole('checkbox', { name: /^Bild/ });
  const accessible = dialog.getByRole('checkbox', { name: 'Nur für mich zugängliche Beiträge' });
  await open();
  await expect(text).toHaveAccessibleName(/Text\s*3/);
  await expect(pictures).toHaveAccessibleName(/Bild\s*3/);
  await pictures.check();
  await expectAccessible(fan);
  await shot(fan, 'website-archiv-filter');
  await fan.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await open();
  await expect(pictures).not.toBeChecked();
  await text.check();
  await accessible.check();
  await apply();
  await expect(cards).toHaveCount(2);
  await expect(cards.filter({ hasText: 'Hinter den Kulissen' })).toHaveCount(0);
  await open();
  await expect(accessible).toBeChecked();
  await dialog.getByRole('button', { name: 'Zurücksetzen' }).click();
  await expect(text).not.toBeChecked();
  await expect(accessible).not.toBeChecked();
  await pictures.check();
  await apply();
  await expect(cards).toHaveCount(3);
  await fan.getByRole('link', { name: 'Zurücksetzen' }).click();
  await expect(cards).toHaveCount(6);

  await side.locator('ol a').first().click();
  await expect(fan.locator('article h1')).toHaveText('Farbspuren im Atelier');
  const comments = fan.locator('article .comments');
  await expect(comments).toContainText('Wie mischst du das Blau?');
  const similar = fan.getByRole('region', { name: 'Ähnliche Posts' });
  const popular = fan.getByRole('region', { name: 'Beliebte Posts' });
  const track = similar.getByRole('group');
  const second = popular.getByRole('group');
  for (const group of [track, second]) {
    await expect(group.locator('.ow-card')).toHaveCount(5);
    await expect(group).not.toContainText('Farbspuren im Atelier');
  }
  const discussion = (await comments.boundingBox())!;
  expect((await similar.boundingBox())!.y).toBeGreaterThanOrEqual(discussion.y + discussion.height - 1);
  await similar.evaluate((el) => el.scrollIntoView({ block: 'start', behavior: 'instant' }));
  await expectAccessible(fan);
  await shot(fan, 'website-empfehlungen');
  const left = () => track.evaluate((el) => el.scrollLeft);
  await similar.getByRole('button', { name: 'Weiter' }).click();
  await expect.poll(left).toBeGreaterThan(40);
  expect(await second.evaluate((el) => el.scrollLeft)).toBe(0);
  const previous = similar.getByRole('button', { name: 'Zurück' });
  await expect(previous).toBeEnabled();
  await previous.click();
  await expect.poll(left).toBeLessThan(2);
  await second.press('ArrowRight');
  await expect.poll(() => second.evaluate((el) => el.scrollLeft)).toBeGreaterThan(40);
  await fits();
  await popular.getByRole('link', { name: 'Beliebte Posts' }).click();
  await expect(sort).toHaveValue('popular');
  await expect(cards.first()).toContainText('Farbspuren im Atelier');
  expect(errors).toEqual([]);
  await context.close();
});
