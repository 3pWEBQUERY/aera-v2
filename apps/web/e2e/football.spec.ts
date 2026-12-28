import { Client } from 'pg';
import { env } from '../playwright.config';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { season } from '../../../packages/core/test/fm-fixture';
import {
  expect,
  expectAccessible,
  openArea,
  publishPage,
  send,
  test,
  newEmail,
  linkFor,
  requestLink,
  openCheckout,
  setUpPayouts,
} from './helpers';
import { visitor } from './shop';
import type { Locator } from '@playwright/test';

test('Alte Studio-Links behalten Heft, Ausgabe und Bilderansicht', async ({ request }) => {
  const query = '?book=club&at=12&view=photos';
  const response = await request.get('/studio/football-manager' + query, { maxRedirects: 0 });
  expect(response.status()).toBe(308);
  expect(response.headers().location).toBe('/studio/vereinsheft' + query);
});

test('Studio verlinkt nur veröffentlichte Hefte und trennt die private Vorschau vom öffentlichen Link', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(90000);
  const handle = await openArea(page);
  await publishPage(page);
  const edit = (body: object) => send(page, 'POST', '/fm/studio', body);
  await edit({ op: 'enable', enabled: true });
  const { id: book } = await edit({ op: 'book', input: { title: 'Privater Test', slug: 'meine-karriere' } });
  const path = '/c/' + handle + '/vereinsheft/meine-karriere';
  const short = 'http://fm.localhost:' + new URL(baseURL!).port + '/' + handle + '/meine-karriere';
  const ui = page.locator('.fm');
  const publicLink = ui.getByRole('link', { name: 'Vereinsheft ↗' });
  const preview = ui.getByRole('link', { name: 'Vorschau · Gast ↗' });
  const setup = '/studio/vereinsheft?book=' + book;
  const checkPrivate = async () => {
    await page.goto(setup);
    await expect(ui.getByText(/Der öffentliche Link erscheint/)).toBeVisible();
    await expect(publicLink).toHaveCount(0);
    await expect(ui.locator('a[href="' + short + '"]')).toHaveCount(0);
  };
  await checkPrivate();
  await expect(preview).toHaveCount(0);
  const { id: stand } = await edit({ op: 'import', book, episode: 8, packet: season(), confirm: true });
  await edit({ op: 'edit', book, stand, episode: 8, input: { headline: 'Die erste Ausgabe' } });
  await checkPrivate();
  const privatePath = path + '?preview=guest&draft=' + stand + '&stand=' + stand;
  await expect(preview).toHaveAttribute('href', privatePath);
  const tab = page.waitForEvent('popup');
  await preview.click();
  const draft = await tab;
  await expect(draft.getByRole('heading', { name: 'Die erste Ausgabe' })).toBeVisible();
  await draft.close();
  const guest = await browser.newPage();
  try {
    await guest.goto(new URL(privatePath, baseURL).href);
    await expect(guest.getByText('Unter dieser Adresse ist keine Ausgabe verfügbar.')).toBeVisible();
    await expect(guest.getByText('Die erste Ausgabe')).toHaveCount(0);
    await edit({ op: 'release', book, stand });
    await page.goto(setup);
    await expect(publicLink).toHaveAttribute('href', path);
    await expect(ui.locator('a[href="' + short + '"]')).toBeVisible();
    await expect(preview).toHaveCount(0);
    await guest.goto(new URL(path, baseURL).href);
    await expect(guest.getByRole('heading', { name: 'Die erste Ausgabe' })).toBeVisible();
    await edit({ op: 'withdraw', book, stand, confirm: true, affected: 0 });
    await checkPrivate();
    await expect(preview).toHaveCount(0);
    await guest.goto(new URL(path, baseURL).href);
    await guest.getByRole('link', { name: 'Vereinshefte' }).click();
    await expect(guest).toHaveURL(new URL('/fm', baseURL).href);
    await expect(guest.getByText('Privater Test')).toHaveCount(0);
  } finally {
    await guest.close();
  }
});

test('Vereinsheft · lokal prüfen, freigeben, Partie und Spielerakte öffnen', async ({
  page,
  baseURL,
  browser,
}, testInfo) => {
  test.setTimeout(120000);
  const handle = await openArea(page);
  await publishPage(page);
  const dir = process.env.FM_SCREENSHOTS;
  const shot = async (name: string) => {
    if (!dir) return;
    await mkdir(dir, { recursive: true });
    await page.screenshot({
      path: join(dir, testInfo.project.name + '-' + name + '.png'),
      animations: 'disabled',
    });
  };
  await page.goto('/studio/vereinsheft');
  await expect(page).toHaveTitle('Vereinsheft · Ovateo');
  await expect(page.getByRole('heading', { level: 1, name: 'Vereinsheft' })).toBeVisible();
  const ui = page.locator('.fm');
  await expect(ui.getByRole('button', { name: 'Vereinsheft aktivieren' })).toBeVisible();
  await ui.getByRole('button', { name: 'Vereinsheft aktivieren' }).click();
  await ui.getByLabel('Titel', { exact: true }).fill('Flutlicht am Fluss');
  await ui.locator('input[name=slug]').fill('flutlicht');
  await ui
    .getByLabel(/Öffentlicher Anriss/)
    .fill('Die Karriere des FC Flussstadt aus der Sicht der Tribüne.');
  const picture = async (color: string) =>
    Buffer.from(
      await page.evaluate((color) => {
        const c = document.createElement('canvas');
        c.width = 960;
        c.height = 640;
        const g = c.getContext('2d')!;
        g.fillStyle = color;
        g.fillRect(0, 0, c.width, c.height);
        if (color !== '#ff00ff') {
          g.lineWidth = 5;
          g.strokeStyle = '#ffffff88';
          g.strokeRect(42, 42, 876, 556);
          g.strokeRect(42, 180, 138, 280);
          g.strokeRect(780, 180, 138, 280);
          g.beginPath();
          g.arc(480, 320, 92, 0, Math.PI * 2);
          g.stroke();
          g.beginPath();
          g.moveTo(480, 42);
          g.lineTo(480, 598);
          g.stroke();
        }
        return c.toDataURL('image/png').split(',')[1]!;
      }, color),
      'base64',
    );
  await ui.locator('input[name=guest]').check();
  await ui
    .locator('input[type=file]')
    .setInputFiles({ name: 'Feld.png', mimeType: 'image/png', buffer: await picture('#134b32') });
  await expect
    .poll(
      () =>
        ui
          .locator('.fm-cover-mini img')
          .evaluateAll((images) => (images[0] as HTMLImageElement | undefined)?.naturalWidth ?? 0),
      { timeout: 18000 },
    )
    .toBeGreaterThan(0);
  await ui.getByRole('button', { name: 'Neue Karriere', exact: true }).click();
  await expect(page).toHaveURL(/book=/);
  await ui.getByRole('button', { name: 'Spielstände', exact: true }).click();
  const outbound: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'POST') outbound.push(request.postData() ?? '');
  });
  const file = ui.locator('input[type=file]');
  // Delay the local runtime to exercise a real worker cancellation even on a warm cache.
  await page.route(
    '**/fm-reader/runtime/pyodide.mjs',
    async (request) => {
      await new Promise((resolve) => setTimeout(resolve, 900));
      await request.continue().catch(() => {});
    },
    { times: 1 },
  );
  await file.setInputFiles({
    name: 'cancel.fm',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from('cancel-me'),
  });
  await ui.getByRole('button', { name: 'Abbrechen', exact: true }).click();
  await expect(ui.locator('progress')).toHaveCount(0);
  await file.setInputFiles({
    name: 'unknown-save.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ ...season(), build: '27.9999' })),
  });
  await expect(ui.getByRole('alert')).toContainText('Unbekannter Build');
  await file.setInputFiles({
    name: 'private-incorrect.fm',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from('not a game'),
  });
  await expect(ui.getByRole('alert')).toContainText('Datei nicht lesbar', { timeout: 20000 });
  const packet = season();
  packet.matches[0]!.stadium = 'Auenpark';
  await file.setInputFiles({
    name: 'sensitive-save.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(packet)),
  });
  await expect(ui.getByText('FC Flussstadt · Dani Schmid')).toBeVisible();
  expect(outbound.join('')).not.toContain('Nico Blum');
  await ui.locator('[name=episode]').fill('8');
  await ui.locator('[name=ok]').check();
  const imported = page.waitForResponse(
    (r) => r.url().endsWith('/v1/fm/studio') && r.request().method() === 'POST',
  );
  await ui.getByRole('button', { name: 'Entwurf speichern' }).click();
  const result = await imported;
  expect(result.status(), await result.text()).toBe(200);
  const { id: stand } = await result.json();
  expect(outbound.join('')).not.toMatch(/private-incorrect|sensitive-save|"wage"|"value"|"ca"|"pa"/);
  const url = '/c/' + handle + '/vereinsheft/flutlicht';
  await expect((await page.request.get('/v1/fm/read?handle=' + handle + '&slug=flutlicht')).status()).toBe(
    404,
  );
  await ui.getByRole('button', { name: 'Redaktion' }).click();
  await expect(ui.locator('input[name=readerView]:checked')).toHaveCount(3);
  await ui.getByRole('checkbox', { name: 'Entwicklungscenter', exact: true }).uncheck();
  const desk = ui.locator('.fm-desk');
  await desk.locator(':scope > summary').click();
  await desk.locator('[name="ground.capacity"]').fill('6400');
  await desk.locator('[name="ground.trainingLevel"]').fill('7');
  await desk.locator('[name="ground.stationStory"]').fill('Unser erstes Heimspiel am Fluss.');
  await desk
    .getByLabel('Stadion', { exact: true })
    .setInputFiles({ name: 'Stadion.png', mimeType: 'image/png', buffer: await picture('#234567') });
  await expect(desk.locator('.fm-asset-preview img')).toHaveCount(1);
  await desk
    .locator('input[multiple]')
    .setInputFiles({ name: 'p2.png', mimeType: 'image/png', buffer: await picture('#225499') });
  await expect(desk.locator('.fm-desk-scroll img')).toHaveCount(1);
  await desk.locator('[name=afterword]').fill('Bis zum nächsten Spiel am Fluss.');
  await desk
    .getByLabel(/ · Auenpark$/)
    .setInputFiles({ name: 'Nordkurve.png', mimeType: 'image/png', buffer: await picture('#992277') });
  await expect(desk.getByRole('img', { name: 'Auenpark', exact: true })).toBeVisible();
  await expect(desk.locator('img:not(.fm-portrait-desk img)')).toHaveCount(3);
  await desk.getByRole('checkbox', { name: /Emil Wild/ }).check();
  await desk.locator(':scope > summary').click();
  await ui.locator('input[name=headline]').fill('Später Sieg im Auenpark');
  await ui
    .locator('textarea[name=story]')
    .fill('Nico eröffnet den Abend mit einem Treffer. In der 79. Minute entscheidet Emil Wild das Spiel.');
  await ui.locator('[name=teaser]').fill('Zwei Talente, zwei Tore und drei Punkte zum Saisonstart.');
  await ui
    .getByLabel('Video oder Clip mit Zeitmarke', { exact: true })
    .fill('https://youtu.be/test-video?t=83');
  await ui
    .locator('input[type=file]')
    .last()
    .setInputFiles({ name: 'Video.png', mimeType: 'image/png', buffer: await picture('#174365') });
  await expect(ui.locator('input[name=thumbnail]')).not.toHaveValue('');
  await ui.getByRole('button', { name: /Saison · Entwurf/ }).click();
  await expect(ui.locator('textarea[name=paper]')).toHaveValue(/FC Flussstadt/);
  const save = page.waitForResponse(
    (r) => r.url().endsWith('/v1/fm/studio') && r.request().method() === 'POST',
  );
  await ui.getByRole('button', { name: 'Speichern', exact: true }).click();
  expect((await save).ok()).toBeTruthy();
  const release = page.waitForResponse(
    (r) => r.url().endsWith('/v1/fm/studio') && r.request().method() === 'POST',
  );
  await ui.getByRole('button', { name: 'Veröffentlichen', exact: true }).click();
  expect((await release).ok()).toBeTruthy();
  await page.reload();
  await expect(ui.getByRole('button', { name: 'Redaktion' })).toBeVisible();
  await ui.getByRole('button', { name: 'Redaktion' }).click();
  await expect(ui.getByText('Freigabe zurückziehen')).toBeVisible();
  const book = new URL(page.url()).searchParams.get('book');
  await shot('studio');
  await page.goto(url + '?section=club');
  await expect(ui.locator('.fm-ground:not(.fm-away-ground) img')).toBeVisible();
  await expect(ui.getByRole('button', { name: 'Spieler suchen', exact: true })).toBeEnabled();
  await ui.getByRole('button', { name: /Vergrössern · Auenpark/ }).click();
  const fullGround = page.getByRole('dialog', { name: 'Auenpark' });
  await expect(fullGround.locator('img')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(fullGround).toBeHidden();
  await expect(ui.locator('.fm-venue .fm-away-ground img')).toBeHidden();
  await expect(ui.locator('.fm-level summary')).toContainText(/7\s*\/\s*10/);
  await expect(ui.getByText('Unser erstes Heimspiel am Fluss.')).toBeVisible();
  await expectAccessible(page);
  await shot('stadion');
  await page.goto(url + '?section=yearbook&volume=finalWord');
  await expect(ui.getByText('Bis zum nächsten Spiel am Fluss.')).toBeVisible();
  await page.goto(url + '?section=yearbook&volume=picks');
  const favourite = ui.locator('.fm-sticker').filter({ hasText: 'Emil Wild' });
  await expect(favourite.locator('img')).toBeVisible();
  await favourite.locator('a').click();
  await expect(ui.locator('.fm-profile .fm-face img')).toBeVisible();
  await page.goto(url);
  await expect(page.getByRole('heading', { name: 'Später Sieg im Auenpark' })).toBeVisible();
  await expect(ui.locator('.fm-video img')).toBeVisible();
  await expect(ui.locator('.fm-video')).toHaveAttribute('href', 'https://youtu.be/test-video?t=83');
  await shot('heft');
  await expectAccessible(page);
  const originalTheme = await page.evaluate(() => {
    const root = document.documentElement;
    const old = root.getAttribute('data-theme');
    root.dataset.theme = 'dark';
    return old;
  });
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'dark' });
  await expectAccessible(page);
  await shot('nacht');
  await page.evaluate((old) => {
    if (old) document.documentElement.setAttribute('data-theme', old);
    else document.documentElement.removeAttribute('data-theme');
  }, originalTheme);
  await page.emulateMedia({ reducedMotion: 'no-preference', colorScheme: 'light' });
  await expect(ui.locator('.fm-reader-tabs')).not.toContainText('Entwicklungscenter');
  await expect(ui.locator('.fm-reader-tabs')).toContainText('Datencenter');
  const report = ui.getByRole('link', { name: /Zum Spielbericht/ });
  await report.focus();
  await expect(report).toBeFocused();
  await report.press('Enter');
  await expect(ui.getByRole('heading', { name: /FC Flussstadt 2 : 1/ })).toBeVisible();
  await expect(ui.locator('.fm-away-ground img')).toBeVisible();
  const nico = ui.getByRole('link', { name: 'Nico Blum' }).first();
  await nico.focus();
  await nico.press('Enter');
  await expect(ui.getByRole('heading', { name: 'Nico Blum' })).toBeVisible();
  await shot('akte');
  await expectAccessible(page);
  await page.goBack();
  await expect(ui.getByRole('heading', { name: /FC Flussstadt 2 : 1/ })).toBeVisible();
  const edit = (body: object) => send(page, 'POST', '/fm/studio', { ...body, book });
  const deadline = new Date(Date.now() + 86400000).toISOString();
  await edit({
    op: 'round',
    stand,
    input: {
      kind: 'scouts',
      players: ['p0', 'p1', 'p2'],
      title: 'Wer sammelt bis zur Winterpause die meisten Ligaminuten?',
      team: '10',
      target: season(21).day,
      deadline,
    },
  });
  await page.goto(url + '?section=community');
  await expect(ui.getByText('Wer sammelt bis zur Winterpause die meisten Ligaminuten?')).toBeVisible();
  await ui.locator('[name=player][value=p1]').check();
  await ui.locator('input[name=text]').fill('Gute Form im August');
  await shot('scouts');
  await expectAccessible(page);
  await ui.getByRole('button', { name: 'Absenden' }).click();
  await expect(ui.getByText(/Deine Wahl/)).toBeVisible();
  await edit({
    op: 'round',
    stand,
    input: {
      kind: 'sponsor',
      players: ['p1'],
      title: 'Talente am Fluss',
      terms: 'Bis zum Saisonende',
      deadline,
    },
  });
  await page.goto(url + '?section=sponsors&detail=p1');
  await ui.getByRole('button', { name: 'Patenschaft übernehmen' }).click();
  await expect(ui.getByText(/Mein Spieler · Nico Blum/)).toBeVisible();
  const memory = page.waitForEvent('download');
  await ui.getByRole('button', { name: /Erinnerungskarte/ }).click();
  expect(await (await memory).failure()).toBeNull();
  const nextPacket = season(21);
  const semi = {
    ...nextPacket.matches[0]!,
    competition: 'Nordpokal',
    stage: 'Halbfinale',
    day: '2027-12-01',
    advancesTo: 'end',
  };
  nextPacket.matches.push(
    { ...semi, id: 'a' },
    { ...semi, id: 'b', home: 'SV Hafen', away: 'FC Nord' },
    { ...semi, id: 'end', day: '2027-12-12', stage: 'Finale', away: 'SV Hafen', advancesTo: undefined },
  );
  const second = await edit({ op: 'import', episode: 21, packet: nextPacket, confirm: true });
  await edit({ op: 'release', stand: second.id });
  await page.goto(url + '?section=honours');
  await expect(ui.getByText('Winterrekord')).toHaveCount(0);
  await ui.locator('.fm-progress summary').click();
  await ui.locator('[name=episode]').fill('21');
  await ui.getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(ui.locator('.fm-progress summary')).toContainText('Folge 21');
  await page.goto(url + '?section=honours');
  await expect(ui.getByText('Winterrekord')).toBeVisible();
  await page.goto(url + '?section=profiles&detail=p1');
  await expect(ui.locator('.fm-bars meter')).toHaveCount(2);
  await expectAccessible(page);
  await page.goto(url + '?section=squad');
  const searchPlayer = ui.getByRole('textbox', { name: 'Im Heft suchen' });
  await searchPlayer.fill('Nico');
  await ui.getByRole('link', { name: 'Nico Blum', exact: true }).first().click();
  await expect(ui.getByRole('heading', { name: 'Nico Blum' })).toBeVisible();
  await page.goBack();
  await expect(searchPlayer).toHaveValue('Nico');
  await page.goto(url + '?section=season');
  await expect(ui.getByRole('table')).toBeVisible();
  await expect(ui.getByRole('region', { name: 'Pokalbaum' }).getByRole('link')).toHaveCount(3);
  await expectAccessible(page);
  const cup = ui.getByRole('region', { name: 'Pokalbaum' });
  await cup.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await shot('pokal');
  await cup.focus();
  await page.keyboard.press('Tab');
  await expect(cup.getByRole('link').first()).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/detail=a(&|$)/);
  await expect(ui.getByRole('heading', { name: /FC Flussstadt 2 : 1/ })).toBeVisible();
  const proposal = await send(page, 'POST', '/fm/fan', {
    op: 'entry',
    book,
    stand: second.id,
    kind: 'transfer',
    body: { text: 'Schneller Stürmer', player: 'p13', position: 'ST', estimate: 2500000 },
  });
  await edit({ op: 'moderate', entry: proposal.id, state: 'approved' });
  await page.goto(url + '?section=market');
  await ui.getByLabel('Mein Budgetrahmen').fill('2000000');
  await ui.getByRole('checkbox', { name: /Vergleich · Valentin/ }).check();
  await expect(ui.getByText(/Budget überschritten/)).toBeVisible();
  await ui
    .getByRole('region', { name: 'Beobachtungsliste' })
    .evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await shot('markt');
  await expectAccessible(page);
  await page.goto(url + '?section=community');
  await ui.getByRole('button', { name: 'Lösung anzeigen' }).click();
  await expect(ui.getByRole('button', { name: 'Nächste Frage' })).toBeVisible();
  const journey = await page.goto(url + '?section=journey');
  // A title with multiple React children renders empty on the server, then fails hydration.
  expect(await journey!.text()).toContain('<title>FC Flussstadt · 2027-08-08</title>');
  await expect(ui.locator('.fm-leg')).toHaveCount(1);
  await page.goto(url + '?section=lineup');
  await ui.getByLabel('Stationsvorlage').selectOption({ index: 1 });
  await ui.getByLabel('Beste belegte Liganote').check();
  await ui.getByLabel('Kapitän').selectOption('p1');
  await ui.getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(ui.getByRole('button', { name: 'Teilen', exact: true })).toBeVisible();
  await ui
    .locator('.fm-pitch')
    .first()
    .evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await shot('traumelf');
  await ui.getByRole('button', { name: 'Präsentation', exact: true }).click();
  const presentation = ui.getByRole('dialog', { name: 'Präsentation' });
  await expect(presentation.locator('.fm-pitch button')).toHaveCount(11);
  await page.keyboard.press('Escape');
  await expect(ui.locator('.fm-pitch button')).toHaveCount(11);
  const secret = await picture('#ff00ff');
  await ui
    .locator('input[type=file]')
    .setInputFiles({ name: 'p1.png', mimeType: 'image/png', buffer: secret });
  await expect(ui.locator('.fm-pitch img').first()).toBeVisible();
  for (const kind of ['Feed', 'Story']) {
    const download = page.waitForEvent('download');
    await ui.getByRole('button', { name: kind + ' ↓', exact: true }).click();
    const file = await download;
    expect(file.suggestedFilename()).toContain(kind.toLowerCase() + '.png');
    expect(await file.failure()).toBeNull();
    const png = await readFile(await file.path());
    const image = await page.evaluate(async (data) => {
      const image = new Image();
      image.src = 'data:image/png;base64,' + data;
      await image.decode();
      const c = document.createElement('canvas');
      c.width = image.width;
      c.height = image.height;
      const g = c.getContext('2d')!;
      g.drawImage(image, 0, 0);
      const pixels = g.getImageData(0, 0, c.width, c.height).data;
      let local = 0;
      for (let i = 0; i < pixels.length; i += 4)
        if (pixels[i] === 255 && pixels[i + 1] === 0 && pixels[i + 2] === 255) local++;
      return [image.width, image.height, local];
    }, png.toString('base64'));
    expect(image).toEqual([1080, kind === 'Feed' ? 1350 : 1920, 0]);
    expect(outbound.join('')).not.toMatch(/p1\.png|blob:|data:image\/png;base64/i);
  }
  await ui.getByRole('button', { name: 'Teilen', exact: true }).click();
  const share = await ui.getByRole('textbox', { name: 'Teilen' }).inputValue();
  const visitor = await browser.newPage();
  try {
    await visitor.goto(new URL(url + '?section=lineup', baseURL).href);
    await visitor.getByLabel('Stationsvorlage').selectOption({ index: 1 });
    await visitor.getByLabel('Beste belegte Liganote').check();
    await expect(visitor.locator('.fm-pitch button')).toHaveCount(11);
    await expect(visitor.locator('.fm-pitch img')).toHaveCount(0);
    await visitor.goto(share);
    await expect(visitor.locator('.fm-pitch button')).toHaveCount(11);
    await expect(visitor.locator('.fm-pitch button').first()).toBeDisabled();
    await ui.getByRole('button', { name: 'Widerrufen', exact: true }).click();
    await expect(ui.getByRole('textbox', { name: 'Teilen' })).toHaveCount(0);
    await expect
      .poll(async () => {
        const u = new URL(share);
        return (
          await visitor.request.get(
            baseURL + '/v1/fm/read?handle=' + handle + '&slug=flutlicht&share=' + u.searchParams.get('share'),
          )
        ).status();
      })
      .toBe(404);
    const source = await send(page, 'POST', '/fm/studio', { op: 'overlay', action: 'rotate' });
    await send(page, 'POST', '/fm/studio', { op: 'overlay', action: 'test' });
    await visitor.goto(baseURL + '/fm-obs#' + source.token);
    await expect(visitor.locator('.fm-obs article')).toContainText('Football Manager · OBS');
    const next = visitor.waitForResponse((r) => r.url().endsWith('/v1/fm/stream'));
    await visitor.reload();
    expect((await (await next).json()).event).toBeNull();
    await expect(visitor.locator('.fm-obs article')).toHaveCount(0);
    const revoked = visitor.waitForResponse((r) => r.url().endsWith('/v1/fm/stream') && r.status() === 404);
    await send(page, 'POST', '/fm/studio', { op: 'overlay', action: 'rotate' });
    await revoked;
  } finally {
    await visitor.close();
  }

  await page.goto(url + '?section=archive');
  await ui.getByRole('textbox', { name: 'Im Heft suchen' }).fill('Winterrekord');
  await ui.getByRole('button', { name: 'Im Heft suchen' }).click();
  await expect(ui.getByText(/#21 ·/).first()).toBeAttached();
  const third = await edit({ op: 'import', episode: 22, packet: season(22), confirm: true });
  await edit({ op: 'release', stand: third.id });
  await send(page, 'POST', '/fm/fan', { op: 'progress', book, episode: 22 });
  await page.goto(url + '?section=world');
  await expect(ui.getByRole('table').first()).toContainText('2027/28');
  await expect(ui.getByRole('table').first()).toContainText('2028/29');
  await page.goto(url + '?section=journey');
  await expect(ui.locator('.fm-leg')).toHaveCount(2);
  await expect(ui.locator('.fm-leg').last()).toContainText('SV Hafen');
  await expect(ui.locator('.fm-map a')).toHaveCount(2);
  await ui.locator('.fm-map a').last().focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#station-1$/);
  await ui.locator('.fm-map').scrollIntoViewIfNeeded();
  await shot('stationen');
  await expectAccessible(page);
  await ui.locator('.fm-leg').first().getByRole('link', { name: '#8' }).click();
  await expect(ui.getByRole('heading', { name: 'Später Sieg im Auenpark' })).toBeVisible();
  await page.goBack();
  await expect(ui.locator('.fm-leg')).toHaveCount(2);
  const fm = new URL(baseURL!);
  fm.hostname = 'fm.' + fm.hostname;
  await page.goto(fm.origin + '/' + handle + '/flutlicht');
  await expect(ui.getByRole('heading', { name: 'Flutlicht am Fluss', level: 1 })).toBeVisible();
  await page.goto(fm.origin + '/' + handle + '/flutlicht?sprache=en');
  await expect(ui.getByRole('link', { name: 'Match centre', exact: true })).toBeVisible();
  await page.goto(fm.origin + '/' + handle + '/flutlicht?sprache=de');
  await page.goto('/mein-heft');
  await expect(ui.getByText('Privater Kurzblick')).toBeVisible();
  await ui.locator('input[type=file]').setInputFiles({
    name: 'local.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(season())),
  });
  await expect(ui.locator('[data-fm-quick-view]')).toContainText('Nico Blum');
  await ui.locator('[data-fm-quick-view] input').fill('Nico');
  await expect(ui.locator('[data-fm-quick-view] tbody tr')).toHaveCount(1);
  await ui.locator('[name=ok]').check();
  await ui.getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(ui.getByRole('button', { name: 'Löschen', exact: true })).toBeVisible();
  const exported = page.waitForEvent('download');
  await ui.getByRole('button', { name: 'JSON ↓' }).click();
  expect((await exported).suggestedFilename()).toBe('ovateo.fm.json');
  page.once('dialog', (d) => d.accept());
  await ui.getByRole('button', { name: 'Löschen', exact: true }).click();
  await expect(ui.locator('[data-fm-quick-view]')).toHaveCount(0);
  await page.goto('/fm');
  await expect(ui.getByText('Flutlicht am Fluss').first()).toBeVisible();
  await send(page, 'POST', '/fm/studio', { op: 'enable', enabled: false });
  expect((await page.request.get('/v1/fm/read?handle=' + handle + '&slug=flutlicht')).status()).toBe(404);
});

test('Simulation ohne Trainer, zwei Stationen in einer Saison und ein lückenhafter Stand', async ({
  page,
}) => {
  test.setTimeout(90000);
  const handle = await openArea(page);
  await publishPage(page);
  const ui = page.locator('.fm');
  const studio = (data: object) => send(page, 'POST', '/fm/studio', data);
  const publish = async (book: string, episode: number, packet: ReturnType<typeof season>) => {
    const { id } = await studio({ op: 'import', book, episode, confirm: true, packet });
    await studio({ op: 'release', book, stand: id });
  };
  await studio({ op: 'enable', enabled: true });
  const route = '/c/' + handle + '/vereinsheft/';
  const title = 'Liga ' + 'Nordwest'.repeat(15);
  const { id: universe } = await studio({ op: 'book', input: { slug: 'welt', title, mode: 'simulation' } });
  const first = season(21);
  delete first.manager;
  delete first.station;
  first.tables.push({
    competition: 'Liga Nord',
    team: '20',
    name: 'SV Hafen',
    position: 3,
    played: 12,
    points: 9,
  });
  first.honours = [{ kind: 'title', title: 'FC Flussstadt gewinnt die Liga Nord' }];
  for (let i = 1; i <= 19; i++)
    first.matches.push({
      ...first.matches[0]!,
      competition: 'Weltpokal',
      competitionId: 'cup',
      id: 'cup' + i,
      stage: 'Runde ' + i,
      day: '2027-09-' + String(i).padStart(2, '0'),
      advancesTo: i < 19 ? 'cup' + (i + 1) : undefined,
    });
  const second = season(22);
  delete second.manager;
  delete second.station;
  second.tables.push({
    competition: 'Liga Nord',
    team: '10',
    name: 'FC Flussstadt',
    position: 3,
    played: 12,
    points: 11,
  });
  second.honours = [{ kind: 'title', title: 'SV Hafen gewinnt die Liga Nord' }];
  await publish(universe, 1, first);
  await publish(universe, 2, second);
  await page.goto(route + 'welt?section=world');
  await expect(ui.locator('.fm-mast')).toContainText('SIMULATION');
  await expect(ui.getByRole('heading', { level: 1 })).toHaveText(title);
  const compare = ui.getByRole('table').first();
  await expect(compare.locator('tbody tr')).toHaveCount(6);
  await expect(ui.getByRole('link', { name: /FC Flussstadt gewinnt/ })).toBeVisible();
  await expect(ui.getByRole('link', { name: /SV Hafen gewinnt/ })).toBeVisible();
  const select = ui.getByRole('combobox', { name: 'Mannschaft', exact: true });
  await select.selectOption('20');
  await expect(compare.locator('tbody tr')).toHaveCount(2);
  await expect(compare.locator('tbody tr').first()).toContainText('2028/29');
  await expect(compare.locator('tbody tr').last()).toContainText('2027/28');
  await expect(ui.getByRole('table').nth(1)).toContainText('Valentin Winterhalder');
  await select.selectOption('10');
  await expect(compare).not.toContainText('SV Hafen');
  await expect(ui.getByRole('table').nth(1)).toContainText('Jan Haller');
  await expectAccessible(page);
  await compare.getByRole('link', { name: /2027-12-24/ }).click();
  await expect(ui.locator('.fm-progress summary')).toContainText('Folge 1');
  await expect(ui.getByRole('table').first()).toContainText('FC Flussstadt');
  await expect(ui.getByRole('table').first()).not.toContainText('2028/29');
  const bracket = ui.getByRole('region', { name: 'Pokalbaum' });
  await expect(bracket.locator('li')).toHaveCount(19);
  const earlier = bracket.getByRole('link', { name: /Frühere Runden/ });
  await earlier.first().click();
  await expect(page).toHaveURL(/#cup-cup11$/);
  await earlier.last().click();
  await expect(page).toHaveURL(/#cup-cup3$/);
  await bracket.getByRole('link', { name: 'Spätere Runden →' }).last().click();
  await expect(page).toHaveURL(/#cup-cup11$/);

  const { id: book } = await studio({ op: 'book', input: { slug: 'wechsel', title: 'Der Wechsel' } });
  const start = season(8);
  const moved = season(22);
  moved.season = start.season;
  moved.day = '2028-03-12';
  moved.matches[0]!.day = moved.day;
  moved.transfers[0]!.day = moved.day;
  moved.finances[0]!.month = moved.day;
  moved.matches[0]!.homeGoals = 3;
  moved.stats[1]!.goals = 9;
  await publish(book, 8, start);
  await publish(book, 9, moved);
  const empty = {
    ...moved,
    day: '2028-08-02',
    season: '2028/29',
    tables: [],
    matches: [],
    stats: [],
    honours: [],
    transfers: [],
    finances: [],
    coverage: { tables: 'missing' as const, matches: 'missing' as const, stats: 'missing' as const },
  };
  await publish(book, 10, empty);
  await page.goto(route + 'wechsel?section=season');
  await expect(ui.getByRole('table')).toHaveCount(0);
  await expect(ui.getByText('Nicht verfügbar', { exact: true }).first()).toBeVisible();
  await expectAccessible(page);
  await page.goto(route + 'wechsel?section=journey');
  const legs = ui.locator('.fm-leg');
  await expect(legs).toHaveCount(2);
  for (const [index, club, score, date] of [
    [0, 'FC Flussstadt', '2 : 1', '2027-08-08'],
    [1, 'SV Hafen', '3 : 1', '2028-03-12'],
  ] as const) {
    const leg = legs.nth(index);
    await expect(leg).toContainText(club);
    await expect(leg).toContainText(score);
    await leg.getByRole('link', { name: '#' + (8 + index), exact: true }).click();
    await expect(ui.locator('.fm-progress summary')).toContainText(date);
    await ui.getByRole('link', { name: 'Saison', exact: true }).click();
    const table = ui.getByRole('table').first();
    await expect(table).toContainText('2027/28');
    await expect(table).toContainText(club);
    await expect(table).not.toContainText(index ? 'FC Flussstadt' : 'SV Hafen');
    await ui.getByRole('link', { name: 'Kader & Taktik', exact: true }).click();
    await ui.getByRole('link', { name: 'Nico Blum', exact: true }).first().click();
    const line = ui
      .getByRole('table', { name: /Ligawerte unter/ })
      .locator('tbody tr')
      .last();
    await expect(line).toContainText(club);
    await expect(line.locator('td').nth(4)).toHaveText(index ? '9' : '1');
    await page.goto(route + 'wechsel?section=journey');
  }
});

test('Gastkauf der Vereinszeitung führt nach Zahlungsfehler und erneutem Versuch zur selben Folge', async ({
  page,
}) => {
  test.setTimeout(90000);
  const handle = await openArea(page);
  await publishPage(page);
  await setUpPayouts(page);
  await send(page, 'PATCH', '/creators/me/features/shop', { enabled: true });
  await page.goto('/studio/angebote');
  const editor = page.getByRole('dialog');
  await expect(async () => {
    await page.getByRole('button', { name: 'Produkt anlegen' }).click({ timeout: 1000 });
    await expect(editor).toBeVisible({ timeout: 1000 });
  }).toPass();
  await editor.getByLabel('Name des Produkts').fill('Sonderausgabe');
  await editor.getByTestId('product-files').setInputFiles({
    name: 'sonderheft.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.4 Sonderheft'),
  });
  await expect(editor.getByText('sonderheft.pdf', { exact: true })).toBeVisible();
  await editor.getByLabel('Betrag').fill('12');
  const created = page.waitForResponse(
    (r) => r.url().endsWith('/v1/products') && r.request().method() === 'POST',
  );
  await editor.getByRole('button', { name: 'Veröffentlichen' }).click();
  const product = await created;
  expect(product.status()).toBe(201);
  const product_id = (await product.json()).id;
  await expect(editor).toBeHidden();
  const studio = (data: object) => send(page, 'POST', '/fm/studio', data);
  await studio({ op: 'enable', enabled: true });
  const { id: book } = await studio({ op: 'book', input: { title: 'Die Sonntagsausgabe', slug: 'zeitung' } });
  const { id: stand } = await studio({ op: 'import', book, episode: 8, confirm: true, packet: season() });
  await studio({
    op: 'edit',
    book,
    stand,
    episode: 8,
    input: {
      headline: 'Im Auenpark',
      teaser: 'Vorschau zum Pokal',
      paper: 'Der entscheidende Pass von Nico.',
    },
  });
  await studio({
    op: 'rule',
    book,
    input: { section: 'paper', episode: 8, audience: 'offer', product_id, terms: 'Ausgabe zur achten Folge' },
  });
  await studio({ op: 'release', book, stand });
  const fan = await visitor(page);
  fan.page.setDefaultTimeout(10000);
  try {
    const address = '/c/' + handle + '/vereinsheft/zeitung?episode=8&section=paper';
    await fan.page.goto(address);
    await expect(fan.page.getByText('Der entscheidende Pass von Nico.')).toHaveCount(0);
    await expect(fan.page.getByText('Ausgabe zur achten Folge')).toBeVisible();
    const dialog = await openCheckout(fan.page, /Sonderausgabe.*CHF/);
    await dialog.getByLabel('E-Mail').fill(newEmail());
    await dialog.getByLabel('Ich bin mindestens 16 Jahre alt.').check();
    await dialog.getByLabel(/Ich möchte sofort Zugang/).check();
    const request = fan.page.waitForRequest((r) => r.url().endsWith('/v1/checkout') && r.method() === 'POST');
    await dialog.getByRole('button', { name: 'Weiter zur Zahlung' }).click();
    await expect(dialog.getByText('Zahlungsfelder von Stripe')).toBeVisible();
    expect((await request).postDataJSON().football).toMatchObject({
      slug: 'zeitung',
      episode: 8,
      section: 'paper',
    });
    const pay = dialog.getByRole('button', { name: 'CHF 12 bezahlen' });
    fan.stripe.decline = true;
    await pay.click();
    await expect(dialog.getByText('Deine Karte wurde abgelehnt.')).toBeVisible();
    await expect(fan.page.getByText('Der entscheidende Pass von Nico.')).toHaveCount(0);
    fan.stripe.decline = false;
    await pay.click();
    await expect(dialog.getByRole('heading', { name: 'Gekauft' })).toBeVisible({ timeout: 12000 });
    await dialog.getByRole('button', { name: 'Schliessen' }).click();
    await expect(fan.page).toHaveURL(address);
    await expect(fan.page.getByText('Der entscheidende Pass von Nico.')).toBeVisible();
    await fan.page.reload();
    await expect(fan.page.getByText('Der entscheidende Pass von Nico.')).toBeVisible();
    await expect(fan.page.getByRole('link', { name: /PDF/ })).toBeVisible();
  } finally {
    await fan.context.close();
  }
});

test('Mitgliedschaft aus einer gesperrten Spielerakte führt nach Anmeldung und Zahlung zur Akte zurück', async ({
  page,
}) => {
  test.setTimeout(80000);
  const handle = await openArea(page);
  await publishPage(page);
  await setUpPayouts(page);
  const tier = (await (await page.request.get('/v1/tiers')).json()).items[0];
  expect(tier.name).toBe('Backstage');
  const studio = (data: object) => send(page, 'POST', '/fm/studio', data);
  await studio({ op: 'enable', enabled: true });
  const { id: book } = await studio({ op: 'book', input: { title: 'Ligaprofis', slug: 'liga' } });
  const { id: stand } = await studio({ op: 'import', book, episode: 8, confirm: true, packet: season() });
  await studio({
    op: 'rule',
    book,
    input: {
      section: 'profiles',
      episode: 8,
      audience: 'offer',
      tier_id: tier.id,
      terms: 'Spielerakten der achten Folge',
    },
  });
  const forum = await send(page, 'POST', '/forums', {
    name: 'Tribüne',
    access: ['read', 'thread', 'comment'].map((action) => ({ action, kind: 'public' })),
    auto: { links: 'allowed', seconds_between: 0 },
  });
  const thread = await send(page, 'POST', '/forums/' + forum.id + '/threads', {
    type: 'questions',
    title: 'Fragen zur Pause',
    round: {
      ends_at: new Date(Date.now() + 86400000).toISOString(),
      prices: [{ currency: 'CHF', amount_minor: 1500 }],
    },
  });
  await studio({ op: 'edit', book, stand, episode: 8, input: { question: thread.id } });
  await studio({ op: 'release', book, stand });
  const fan = await visitor(page);
  fan.page.setDefaultTimeout(10000);
  try {
    const address = '/c/' + handle + '/vereinsheft/liga?episode=8&section=profiles&detail=p1';
    const profile = fan.page.getByRole('heading', { name: 'Nico Blum', exact: true });
    await fan.page.goto(address);
    await expect(profile).toHaveCount(0);
    await fan.page.getByRole('link', { name: /Backstage.*CHF/ }).click();
    const email = newEmail();
    await requestLink(fan.page, email);
    await fan.page.goto(await linkFor(email));
    await expect(fan.page).toHaveURL(address);
    await expect(profile).toHaveCount(0);
    const dialog = await openCheckout(fan.page, /Backstage.*CHF/);
    await expect(dialog.getByText('Verlängert sich jeden Monat, bis du kündigst.')).toBeVisible();
    await expect(dialog.getByLabel('Ich bin mindestens 16 Jahre alt.')).toHaveCount(0);
    await dialog.getByLabel(/Ich möchte sofort Zugang/).check();
    const request = fan.page.waitForRequest((r) => r.url().endsWith('/v1/checkout') && r.method() === 'POST');
    await dialog.getByRole('button', { name: 'Weiter zur Zahlung' }).click();
    await expect(dialog.getByText('Zahlungsfelder von Stripe')).toBeVisible();
    expect((await request).postDataJSON().football).toMatchObject({
      slug: 'liga',
      episode: 8,
      section: 'profiles',
      detail: 'p1',
    });
    await dialog.getByRole('button', { name: 'CHF 8 bezahlen' }).click();
    await expect(dialog.getByRole('heading', { name: 'Willkommen!' })).toBeVisible({ timeout: 12000 });
    await dialog.getByRole('button', { name: 'Schliessen' }).click();
    await expect(fan.page).toHaveURL(address);
    await expect(profile).toBeVisible();
    await expect(fan.page.locator('.fm-progress summary')).toContainText('Folge 8');
    await fan.page.reload();
    await expect(profile).toBeVisible();
    await fan.page.goto('/c/' + handle + '/vereinsheft/liga?episode=8&section=community');
    const question = fan.page.getByRole('textbox', { name: 'Deine Frage' });
    await question.click();
    await question.pressSequentially('Wer trainiert die Jugend?');
    if (await fan.page.getByLabel('Dein Name').isVisible())
      await fan.page.getByLabel('Dein Name').fill('Lea Brunner');
    await fan.page.getByLabel(/oben anzeigen lassen/).check();
    const pay = await openCheckout(fan.page, 'Weiter, CHF 15');
    await pay.getByLabel(/Die Frage soll sofort im Forum erscheinen/).check();
    await pay.getByRole('button', { name: 'Weiter zur Zahlung' }).click();
    await pay.getByRole('button', { name: 'CHF 15 bezahlen' }).click();
    await expect(pay.getByRole('heading', { name: 'Frage gestellt' })).toBeVisible();
    await pay.getByRole('button', { name: 'Schliessen' }).click();
    await expect(fan.page.getByText('Wer trainiert die Jugend?').first()).toBeVisible();
  } finally {
    await fan.context.close();
  }
});

test('Ordner liest nur stabile Dateien, hält beim Stoppen an und überträgt keine Rohdaten', async ({
  page,
}) => {
  test.setTimeout(65000);
  await openArea(page);
  await publishPage(page);
  await send(page, 'POST', '/fm/studio', { op: 'enable', enabled: true });
  const { id } = await send(page, 'POST', '/fm/studio', {
    op: 'book',
    input: { title: 'Lokaler Ordner', slug: 'ordner' },
  });
  // The picker permission is the only native step. Use real origin-private files,
  // deterministic scans and a controlled clock for the two stability criteria.
  await page.addInitScript(() => {
    const interval = window.setInterval.bind(window);
    const control = window as unknown as {
      showDirectoryPicker: () => Promise<FileSystemDirectoryHandle>;
      scan?: () => Promise<void>;
      scans: number;
      time: number;
    };
    control.scans = 0;
    control.time = 0;
    const now = Date.now;
    Date.now = () => now() + control.time;
    control.showDirectoryPicker = async () => {
      const dir = await navigator.storage.getDirectory();
      return {
        async *values() {
          try {
            for (const name of ['ignorieren.txt', 'Speicherstand.fm']) yield await dir.getFileHandle(name);
          } finally {
            control.scans++;
          }
        },
      } as unknown as FileSystemDirectoryHandle;
    };
    window.setInterval = ((cb: TimerHandler, ms?: number, ...args: unknown[]) => {
      if (ms === 7000 && typeof cb === 'function') {
        control.scan = cb as () => Promise<void>;
        return interval(() => {}, 60000);
      }
      return interval(cb, ms, ...args);
    }) as typeof window.setInterval;
  });
  await page.goto('/studio/vereinsheft?book=' + id);
  const ui = page.locator('.fm');
  const tab = ui.getByRole('button', { name: 'Spielstände', exact: true });
  await tab.focus();
  await tab.press('Enter');
  const write = (text: string) =>
    page.evaluate(async (text) => {
      const dir = await navigator.storage.getDirectory();
      for (const name of ['ignorieren.txt', 'Speicherstand.fm']) {
        const writer = await (await dir.getFileHandle(name, { create: true })).createWritable();
        await writer.write(text);
        await writer.close();
      }
    }, text);
  const scan = (time: number) =>
    page.evaluate(async (time) => {
      const control = window as unknown as { scan: () => Promise<void>; time: number };
      control.time = time;
      await control.scan();
    }, time);
  const workers: string[] = [],
    sent: string[] = [];
  page.on('worker', (w) => {
    if (w.url().includes('/fm-reader/import.js')) workers.push(w.url());
  });
  page.on('request', (r) => {
    if (r.method() === 'POST') sent.push(r.postData() ?? '');
  });
  await write('halb');
  const picker = ui.getByRole('button', { name: 'Ordner auswählen' });
  await picker.focus();
  await picker.press('Space');
  await expect.poll(() => page.evaluate(() => (window as unknown as { scans: number }).scans)).toBe(1);
  await scan(1000);
  expect(workers).toHaveLength(0);
  await write('halb-noch-in-arbeit');
  await scan(16000);
  expect(workers).toHaveLength(0);
  await scan(24000);
  await expect(ui.getByRole('alert')).toContainText('Datei nicht lesbar', { timeout: 20000 });
  await scan(33000);
  await ui.getByRole('button', { name: 'Ordner nicht mehr beobachten' }).click();
  await write('neuer-stand');
  await scan(48000);
  await scan(55000);
  expect(workers).toHaveLength(1);
  expect(sent.join('')).not.toMatch(/noch-in-arbeit|Speicherstand.fm|neuer-stand/);
  await expect(picker).toBeVisible();
});

test('FM-Subdomain und eigene Domain öffnen dieselbe Folge und respektieren den Rückzug', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(90000);
  const handle = await openArea(page);
  await publishPage(page);
  const edit = (body: object) => send(page, 'POST', '/fm/studio', body);
  await edit({ op: 'enable', enabled: true });
  const { id: book } = await edit({ op: 'book', input: { title: 'Nordkurve', slug: 'nordkurve' } });
  const { id: stand } = await edit({ op: 'import', book, episode: 8, packet: season(), confirm: true });
  await edit({ op: 'edit', book, stand, episode: 8, input: { headline: 'Acht am Fluss' } });
  await edit({ op: 'release', book, stand });
  const { port } = new URL(baseURL!);
  const domain = handle + '-heft.test';
  const db = new Client({ connectionString: env.DATABASE_URL });
  const guest = await browser.newPage();
  await db.connect();
  try {
    // Like domain.spec.ts, emulate only DNS and certificate provisioning on .test.
    await db.query(
      "insert into custom_domains(creator_id,hostname,verification_token,status,is_primary,checked_at,activated_at) select id,$2,'local','active',true,now(),now() from creators where handle=$1",
      [handle, domain],
    );
    const fm = 'http://fm.localhost:' + port + '/' + handle + '/nordkurve';
    const alias = 'http://' + domain + ':' + port + '/vereinsheft/nordkurve';
    for (const url of [fm, alias]) {
      await guest.goto(url + '?episode=8');
      await expect(guest.getByRole('heading', { name: 'Acht am Fluss' })).toBeVisible({ timeout: 8000 });
      await guest.locator('.fm-tabs').getByRole('link', { name: 'Saison', exact: true }).click();
      await expect(guest.getByRole('table').first()).toContainText('FC Flussstadt');
      expect(guest.url()).toContain(url + '?');
      expect(guest.url()).toContain('episode=8');
    }
    await edit({ op: 'withdraw', book, stand, confirm: true, affected: 0 });
    for (const url of [fm, alias]) {
      await guest.goto(url + '?episode=8');
      await expect(guest.getByRole('heading', { name: 'Acht am Fluss' })).toHaveCount(0);
    }
  } finally {
    await guest.close();
    await db.query("delete from custom_domains where hostname=$1 and verification_token='local'", [domain]);
    await db.end();
  }
});

test('Vereinsheft · Spielersuche hält Foto und Name zusammen und erreicht den ganzen Kader', async ({
  page,
}) => {
  const handle = await openArea(page);
  await publishPage(page);
  const edit = (body: object) => send(page, 'POST', '/fm/studio', body);
  await edit({ op: 'enable', enabled: true });
  const { id: book } = await edit({ op: 'book', input: { title: 'Spielersuche', slug: 'spielersuche' } });
  const packet = season();
  for (let i = packet.players.length; i < 68; i++) {
    packet.players.push({
      ...packet.players[1]!,
      id: i === 20 ? '9'.repeat(64) : String(2000000000 + i),
      name: 'Zeller-Winterhalder von Auenberg ' + i,
      group: '2',
    });
  }
  const { id: stand } = await edit({ op: 'import', book, episode: 8, packet, confirm: true });
  await edit({ op: 'release', book, stand });
  await page.goto('/c/' + handle + '/vereinsheft/spielersuche?section=profiles&detail=p1');
  const ui = page.locator('main.fm');
  await ui.getByRole('button', { name: 'Spieler suchen', exact: true }).click();
  const finder = ui.getByRole('dialog', { name: 'Spieler suchen' });
  const search = finder.getByRole('searchbox');
  const rows = finder.locator('.fm-finder-row');
  await expect(rows).toHaveCount(50);
  await expect(finder.getByRole('status')).toHaveText('50 von 68');
  await expectAccessible(page);
  const aligned = await rows.evaluateAll((items) =>
    items.every((item) => {
      const face = item.querySelector('.fm-face')!.getBoundingClientRect();
      const name = item.querySelector('strong')!.getBoundingClientRect();
      const link = item.querySelector('a')!;
      return name.left > face.right && name.left - face.right <= 18 && link.scrollWidth <= link.clientWidth;
    }),
  );
  expect(aligned).toBe(true);
  await page.keyboard.press('Escape');
  await page.keyboard.press('/');
  await expect(search).toBeFocused();
  await finder.getByRole('button', { name: 'Weitere Spieler anzeigen' }).click();
  await expect(rows).toHaveCount(68);
  await expect(rows.nth(50).getByRole('link')).toBeFocused();
  await rows.last().scrollIntoViewIfNeeded();
  await expect(search).toBeInViewport();
  await search.fill('#2000000067');
  await expect(rows).toHaveCount(1);
  await expect(rows).toBeInViewport();
  await rows.getByRole('button').click();
  await search.clear();
  await finder.getByRole('checkbox', { name: /Meine Spieler/ }).check();
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText('Mannschaft 2');
  await search.fill('unbekannt');
  await expect(finder).toContainText('Keine Spieler gefunden');
  await finder.getByRole('button', { name: 'Alle Spieler anzeigen' }).click();
  await expect(search).toBeFocused();
  await search.press('ArrowDown');
  await expect(rows.first().getByRole('link')).toBeFocused();
  await rows.first().locator('.fm-face').click();
  await expect(page).toHaveURL(/detail=2000000067/);
});

test('Vereinsheft · Karriere, Spielersuche, Datencenter und Entwicklungscenter', async ({ page }, info) => {
  test.setTimeout(90000);
  const handle = await openArea(page);
  await publishPage(page);
  const sendEdit = (data: object) => send(page, 'POST', '/fm/studio', data);
  await sendEdit({ op: 'enable', enabled: true });
  const { id: book } = await sendEdit({ op: 'book', input: { title: 'Am Auenpark', slug: 'am-auenpark' } });
  const first = season(8),
    second = season(21);
  first.matches[0]!.stadium = 'Auenpark';
  second.honours.push({ kind: 'title', title: 'Meister der Liga Nord', match: second.matches[0]!.id });
  second.players[1]!.attributes!.pace = 16;
  second.matches.unshift(first.matches[0]!);
  for (const [episode, packet] of [
    [8, first],
    [21, second],
  ] as const) {
    const { id } = await sendEdit({ op: 'import', book, episode, packet, confirm: true });
    await sendEdit({ op: 'release', book, stand: id });
  }
  const path = '/c/' + handle + '/vereinsheft/am-auenpark';
  const ui = page.locator('main.fm');
  const tabs = ui.locator('.fm-reader-tabs');
  const ready = () => expect(ui.getByRole('button', { name: 'Spieler suchen', exact: true })).toBeEnabled();
  page.setDefaultTimeout(12000);
  const shot = async (name: string) => {
    const dir = process.env.FM_SCREENSHOTS;
    if (!dir) return;
    await mkdir(dir, { recursive: true });
    await page.screenshot({
      path: join(dir, info.project.name + '-' + name + '.png'),
      fullPage: true,
      animations: 'disabled',
    });
  };
  await page.goto(path + '?section=journey');
  await expect(ui.locator('.fm-career')).toContainText('4 : 2');
  await ui.getByRole('link', { name: 'Vorherige Ausgabe' }).click();
  await expect(ui.locator('.fm-career')).toContainText('2 : 1');
  await expect(ui.locator('.fm-progress summary')).toContainText('Folge 8');
  await ui.getByRole('link', { name: 'Nächste Ausgabe' }).click();
  await expect(ui.locator('.fm-progress summary')).toContainText('Folge 21');
  await ready();
  await page.keyboard.press('/');
  const finder = ui.getByRole('dialog', { name: 'Spieler suchen' });
  await expect(finder.getByRole('searchbox')).toBeFocused();
  await finder.getByRole('searchbox').fill('luca');
  await expect(finder.getByRole('link', { name: /Luca Kern/ })).toHaveCount(2);
  await finder.getByRole('searchbox').fill('nico');
  await finder.getByRole('button', { name: /Nico Blum/ }).click();
  await finder.getByRole('link', { name: /Nico Blum/ }).click();
  await expect(ui.getByRole('heading', { name: 'Nico Blum' })).toBeVisible();
  await expect(ui.locator('.fm-profile .fm-star')).toHaveAttribute('aria-pressed', 'true');
  await tabs.getByRole('link', { name: 'Datencenter' }).click();
  await expect(ui.locator('.fm-score')).toHaveCount(2);
  await ready();
  await ui.getByRole('combobox', { name: 'Zeitraum' }).selectOption('episode');
  await expect(ui.locator('.fm-leaders').getByRole('article', { name: 'Note' })).toHaveCount(0);
  await ui.getByRole('combobox', { name: 'Y-Achse' }).selectOption('goals90');
  await expect(ui.locator('.fm-score')).toHaveCount(1);
  await ui.getByLabel('Spieler', { exact: true }).selectOption('p1');
  await expect(ui.locator('.fm-plot-grid')).toContainText('Nico Blum');
  await expectAccessible(page);
  await shot('datencenter');
  await ui.locator('.fm-score').click();
  await expect(ui.getByRole('heading', { name: /FC Flussstadt 2 : 1/ })).toBeVisible();
  await page.goBack();
  await expect(ui.getByRole('combobox', { name: 'Y-Achse' })).toHaveValue('goals90');
  await tabs.getByRole('link', { name: 'Entwicklungscenter' }).click();
  await ready();
  await ui.getByRole('combobox', { name: 'Kennzahl' }).selectOption('pace');
  await ui
    .getByLabel(/Meine Spieler auf diesem Gerät/)
    .filter({ visible: true })
    .and(ui.getByRole('checkbox'))
    .check();
  await expect(ui.locator('tbody tr')).toHaveCount(1);
  await expect(ui.locator('tbody tr')).toContainText('+3');
  await expect(ui.locator('.fm-race svg')).toBeVisible();
  await ui.getByRole('slider').press('Home');
  await expect(ui.getByRole('slider')).toHaveAttribute('aria-valuetext', first.day);
  await ui.getByRole('slider').press('End');
  await expectAccessible(page);
  await shot('entwicklung');
  await ui.getByRole('combobox', { name: 'Kennzahl' }).selectOption('minutes');
  await expect(ui.locator('tbody tr')).toContainText('+812');
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'light' });
  await ui.getByRole('combobox', { name: 'Farben' }).selectOption('dark');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expectAccessible(page);
  await tabs.getByRole('button', { name: /Inhalt/ }).click();
  const menu = ui.getByRole('dialog', { name: 'Inhalt' });
  await expect(menu.getByRole('link', { name: 'Managerspiel' })).toBeVisible();
  await menu.getByRole('link', { name: 'Quiz' }).click();
  await expect(ui.getByRole('heading', { name: /Übungsquiz|Quiz.*Wertung/i })).toBeVisible();
  await ui.getByRole('link', { name: 'Managerspiel', exact: true }).click();
  await ready();
  await expect(ui.getByRole('heading', { name: 'Proberunde ohne Rangliste' })).toBeVisible();
  const players = ui.locator('.fm-choices input');
  for (let i = 0; i < 5; i++) await players.nth(i).check();
  await expect(players.nth(5)).toBeDisabled();
  await ui.getByRole('combobox', { name: /Kapitän/ }).selectOption('p1');
  await ui.getByRole('button', { name: 'Zur Auswertung' }).click();
  await expect(ui.getByRole('heading', { name: '195 Punkte' })).toBeVisible();
  await page.goto(path + '?section=playerIndex');
  await ready();
  await ui.locator('.fm-controls input[type=search]').fill('Nico');
  await expect(ui.locator('.fm-sticker')).toHaveCount(1);
  await expect(ui.locator('.fm-sticker')).toContainText('Nico Blum');
  await expectAccessible(page);
  await page.goto(path + '?section=yearbook&volume=finalsFM');
  await expect(ui.getByRole('heading', { name: /Meister der Liga Nord/ })).toBeVisible();
  await expect(ui.locator('a[href*="detail=m21"]')).toBeVisible();
  await page.goto(path + '?section=atlas');
  await ready();
  await ui.locator('.fm-venue summary').click();
  await expect(ui.locator('.fm-venue a')).toHaveCount(1);
  await expectAccessible(page);
  await page.goto(path + '?section=squad&stickers=plan');
  await ready();
  await expect(ui.locator('.fm-plan .fm-pitch a')).toHaveCount(11);
  await shot('kaderplan');
  await expectAccessible(page);
  await ui.getByRole('button', { name: 'Sammelkarten', exact: true }).click();
  await expect(ui.locator('.fm-sticker').first()).toBeVisible();
  const card = ui.locator('.fm-foil').first();
  await card.getByRole('button', { name: /Ins Album/ }).click();
  await expect(card).toHaveAttribute('data-collected', 'true');
  await card.getByRole('button', { name: /Rückseite/ }).click();
  await expect(card.locator('.fm-card-reverse')).toContainText('Einsätze');
  await page.reload();
  await ui.getByRole('button', { name: 'Im Album', exact: true }).click();
  await expect(ui.locator('.fm-foil')).toHaveCount(1);
  await expect(card).toHaveAttribute('data-collected', 'true');
  await expectAccessible(page);
  await ui.getByRole('button', { name: 'Verträge', exact: true }).click();
  await expect(ui.getByRole('table', { name: 'Verträge' })).toContainText('2029-06-01');
  await ui.getByRole('button', { name: 'Öffentliche Attribute', exact: true }).click();
  await expect(ui.getByRole('table', { name: 'Öffentliche Attribute' })).toContainText('16');
  await page.goto(path + '?section=development&episode=8');
  await expect(ui.getByRole('link', { name: 'Nächste Ausgabe' })).toHaveCount(0);
  await expect(ui.getByRole('slider')).toHaveCount(0);
});

test('FM27 ordnet Bilder lokal zu und überträgt erst die bestätigte Auswahl', async ({ page }) => {
  test.setTimeout(90_000);
  await openArea(page);
  const edit = (body: object) => send(page, 'POST', '/fm/studio', body);
  await edit({ op: 'enable', enabled: true });
  const { id: book } = await edit({ op: 'book', input: { title: 'Bildprobe', slug: 'bildprobe' } });
  const packet = season();
  packet.game = 'FM27';
  packet.build = '27.2.1+2536568';
  packet.clubs[0]!.identity = '84';
  packet.clubs[0]!.stadiumId = '73';
  packet.players[2]!.identity = '92';
  await edit({ op: 'import', book, episode: 8, packet, confirm: true });
  await page.goto('/studio/vereinsheft?book=' + book);
  const ui = page.locator('.fm');
  await ui.getByRole('button', { name: 'Redaktion' }).click();
  const desk = ui.locator('.fm-desk');
  await desk.locator(':scope > summary').click();
  const pack = desk.locator('.fm-pack');
  const png = Buffer.from(
    await page.evaluate(() => {
      const canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 256;
      const g = canvas.getContext('2d')!;
      g.fillStyle = '#314659';
      g.fillRect(0, 0, 256, 256);
      return canvas.toDataURL().split(',')[1]!;
    }),
    'base64',
  );
  const select = (world: string) => {
    const header = {
      format: 'ovateo.fm-pictures/1',
      game: 'FM27',
      world,
      club: '84',
      day: packet.day,
      pictures: [
        ['crest', '84'],
        ['stadium', '73'],
        ['player', '92'],
      ].map(([kind, id]) => ({ kind, id, size: png.length })),
    };
    return pack.locator('input[type=file]').setInputFiles({
      name: 'lokal.ovateobilder',
      mimeType: 'application/octet-stream',
      buffer: Buffer.concat([Buffer.from(JSON.stringify(header) + '\n'), png, png, png]),
    });
  };
  const uploads: string[] = [];
  page.on('request', (r) => {
    if (r.method() === 'POST' && r.url().endsWith('/v1/media')) uploads.push(r.postData() ?? '');
  });
  await select('andere');
  await expect(pack.getByRole('status')).toContainText('Prüfe Karriere');
  await select(packet.world);
  await expect(pack.locator('img')).toHaveCount(3);
  await expect(pack).toContainText('Emil Wild');
  await pack.getByRole('checkbox', { name: 'Alle', exact: true }).check();
  await pack.getByRole('checkbox', { name: /Vereinswappen/ }).uncheck();
  const upload = pack.getByRole('button', { name: /Auswahl hochladen/ });
  await expect(upload).toBeDisabled();
  expect(uploads).toHaveLength(0);
  await pack.getByRole('checkbox', { name: /Ich darf/ }).check();
  await upload.click();
  await expect(pack.getByRole('status')).toContainText('2 / 2', { timeout: 30_000 });
  const data = JSON.parse(await desk.locator('[name=desk]').inputValue());
  expect(data.portraits).toMatchObject([{ player: 'p2' }]);
  expect(data.pictures.stadiumPhoto).toBeTruthy();
  expect(data.pictures.crest).toBeUndefined();
  expect(uploads).toHaveLength(2);
  expect(uploads.join('')).not.toMatch(/lokal|ovateobilder|Emil Wild/);
  await select(packet.world);
  await expect(pack.locator('img')).toHaveCount(1);
  await expect(pack).toContainText('Vereinswappen');
});

test('Bilder im Studio, Stadionpaket und eigene Uploads bleiben bei der richtigen Ausgabe', async ({
  page,
}, info) => {
  test.setTimeout(100_000);
  const handle = await openArea(page);
  await publishPage(page);
  const edit = (body: object) => send(page, 'POST', '/fm/studio', body);
  await edit({ op: 'enable', enabled: true });
  const { id: book } = await edit({ op: 'book', input: { title: 'Tribüne', slug: 'tribuene' } });
  const href = '/studio/vereinsheft?view=photos&book=' + book;
  const ui = page.locator('.fm');
  await page.goto(href);
  await expect(ui.getByRole('button', { name: 'Bilder', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await expect(ui.getByText(/Importiere zuerst/)).toBeVisible();
  const packet = season();
  packet.game = 'FM27';
  packet.build = '27.2.1+2536568';
  Object.assign(packet.clubs[0]!, {
    identity: '899',
    name: '1. FC Nürnberg',
    stadiumId: '1287',
    stadium: '#1287',
  });
  Object.assign(packet.matches[0]!, {
    home: 'Wrexham',
    homeId: '101',
    awayId: packet.team,
    away: '1. FC Nürnberg',
    stadium: '#741',
    stadiumId: '741',
  });
  packet.players[2]!.identity = '9381';
  const { id: stand } = await edit({ op: 'import', book, episode: 8, packet, confirm: true });
  await edit({
    op: 'edit',
    book,
    stand,
    episode: 8,
    input: {
      headline: 'Unser Anpfiff',
      ground: { city: 'Nürnberg', capacity: 50000 },
      afterword: 'Unverändert',
    },
  });
  await page.reload();
  const library = ui.locator('.fm-stadium-library');
  await expect(library.locator('summary')).toContainText('Automatisch zugeordnet 2');
  await library.locator('summary').click();
  await library.getByRole('searchbox').fill('Wrexham');
  await expect(library.locator('article')).toHaveCount(1);
  await expect(library.locator('article')).toContainText('John Lord');
  await library.locator('summary').click();
  const desk = ui.locator('.fm-desk');
  const home = desk.getByRole('img', { name: 'Max-Morlock-Stadion' });
  await expect(home).toBeVisible();
  const toggle = desk.getByLabel('Stadionfotos in dieser Ausgabe automatisch ergänzen');
  await toggle.uncheck();
  await expect(home).toHaveCount(0);
  await toggle.check();
  await expect(home).toBeVisible();
  const dir = process.env.FM_SCREENSHOTS;
  if (dir) {
    await mkdir(dir, { recursive: true });
    await page.screenshot({
      path: join(dir, info.project.name + '-photos.png'),
      fullPage: true,
      animations: 'disabled',
    });
  }
  const image = {
    name: 'privat.jpg',
    mimeType: 'image/jpeg',
    buffer: await readFile(join(process.cwd(), 'public/fm-reader/stadia/racecourse-ground.jpg')),
  };
  const saved = () =>
    page.waitForResponse((r) => r.url().endsWith('/v1/fm/studio') && r.request().method() === 'POST');
  const media = async (label: RegExp) => {
    const preview = desk.locator('img[src^="/v1/images/"]');
    const count = await preview.count();
    await desk.getByLabel(label).setInputFiles(image);
    await expect(preview).toHaveCount(count + 1, { timeout: 20_000 });
  };
  await media(/^Vereinswappen$/);
  await media(/^Trainingsgelände$/);
  await desk.getByRole('button', { name: /Spielerbilder ·/ }).click();
  await desk.getByRole('searchbox').fill('9381');
  await media(/^Spielerbilder · Emil Wild #p2$/);
  await desk.getByLabel(/Ohne Bild/).check();
  await expect(desk.getByText(/★ Emil Wild/)).toHaveCount(0);
  const pending = saved();
  await ui.locator('.fm-desk-save button').click();
  const response = await pending;
  expect(response.status(), await response.text()).toBe(200);
  const body = response.request().postDataJSON().input;
  expect(body.ground).toMatchObject({
    city: 'Nürnberg',
    capacity: 50000,
    crest: expect.any(String),
    trainingPhoto: expect.any(String),
  });
  expect(body.ground.stadiumPhoto).toBeUndefined();
  expect(body.portraits).toMatchObject([{ player: 'p2' }]);
  expect(body.afterword).toBe('Unverändert');
  expect(body.headline).toBe('Unser Anpfiff');
  await edit({ op: 'release', book, stand });
  await page.goto('/c/' + handle + '/vereinsheft/tribuene?section=club');
  await expect(ui.locator('.fm-ground:not(.fm-away-ground) img')).toHaveAttribute(
    'src',
    '/fm-reader/stadia/max-morlock-stadion.jpg',
  );
  await expect(ui.getByRole('img', { name: 'Vereinswappen' })).toHaveCount(2);
  await expect(ui.getByRole('img', { name: 'Trainingsgelände' })).toBeVisible();
  await expect(ui.locator('.fm-stadium-credit').first()).toContainText('Vincenzo.togni');
  await expect(
    ui.locator('.fm-stadium-credit').first().getByRole('link', { name: 'CC BY 4.0' }),
  ).toHaveAttribute('href', /creativecommons.org/);
  await ui.getByRole('button', { name: /Vergrössern · Max-Morlock-Stadion/ }).click();
  await expect(page.getByRole('dialog', { name: 'Max-Morlock-Stadion' })).toContainText('Vincenzo.togni');
  await page.keyboard.press('Escape');
  await expect(ui.locator('.fm-venue .fm-location-thumb img').first()).toHaveAttribute(
    'src',
    '/fm-reader/stadia/racecourse-ground.jpg',
  );
  if (dir)
    await page.screenshot({
      path: join(dir, info.project.name + '-grounds.png'),
      fullPage: true,
      animations: 'disabled',
    });
  await expectAccessible(page);
});

test('FM27-Bildvorschläge, Bildnachweise und die getrennte Auswahl für Verein und Kader', async ({
  page,
}, info) => {
  test.setTimeout(90000);
  const handle = await openArea(page);
  await publishPage(page);
  const edit = (body: object) => send(page, 'POST', '/fm/studio', body);
  await edit({ op: 'enable', enabled: true });
  const { id: book } = await edit({ op: 'book', input: { title: 'Heimspiel', slug: 'heimspiel' } });
  const packet = season();
  packet.game = 'FM27';
  packet.build = '27.2.1+2536568';
  Object.assign(packet.clubs[0]!, { name: '1. FC Nürnberg', identity: '899' });
  Object.assign(packet.players[0]!, { name: 'Christian Mathenia', born: '1992-03-31', identity: '92021439' });
  Object.assign(packet.players[1]!, {
    name: 'Matty James',
    born: '1991-07-22',
    identity: '28000909',
    generated: true,
  });
  const { id: stand } = await edit({ op: 'import', book, packet, episode: 8, confirm: true });
  const draft =
    '/c/' +
    handle +
    '/vereinsheft/heimspiel?preview=guest&draft=' +
    stand +
    '&stand=' +
    stand +
    '&section=development';
  await page.goto(draft);
  const portraits = page.locator('.fm-progress-table .fm-face img');
  await expect(portraits).toHaveCount(0);
  await page.getByRole('link', { name: /Spielerfotos testen/ }).click();
  await expect(portraits).toHaveCount(1);
  await expect(portraits.first()).toHaveAttribute('src', /^data:image\/webp/);
  await page.getByRole('link', { name: 'Nur freigegebene Bilder' }).click();
  await expect(portraits).toHaveCount(0);
  await page.goto('/studio/vereinsheft?book=' + book + '&view=photos');
  const ui = page.locator('.fm'),
    desk = ui.locator('.fm-desk');
  await desk.getByRole('button', { name: 'Bildvorschläge · 2' }).click();
  const panel = desk.locator('.fm-team-sheet');
  await expect(panel.locator('article')).toHaveCount(2);
  await expect(panel.getByRole('checkbox', { checked: true })).toHaveCount(0);
  await panel.getByRole('button', { name: 'Alle Spielerfotos auswählen' }).click();
  const crest = panel.getByRole('checkbox', { name: /Nürnberg/ });
  await expect(crest).not.toBeChecked();
  await expect(panel.getByRole('checkbox', { name: /Mathenia/ })).toBeChecked();
  await crest.check();
  await expect(panel.getByRole('checkbox', { checked: true })).toHaveCount(2);
  await expect(panel).toContainText('Granada');
  await expect(panel).not.toContainText('Matty James');
  await expectAccessible(page);
  if (process.env.FM_SCREENSHOTS) {
    await mkdir(process.env.FM_SCREENSHOTS, { recursive: true });
    await panel.screenshot({ path: join(process.env.FM_SCREENSHOTS, info.project.name + '-team.png') });
  }
  await desk.getByRole('button', { name: /Spielerbilder ·/ }).click();
  await desk.getByLabel(/Ohne Bild/).check();
  await expect(desk.getByText(/★ Christian Mathenia/)).toHaveCount(0);
  const pending = page.waitForResponse(
    (r) => r.url().endsWith('/v1/fm/studio') && r.request().method() === 'POST',
  );
  await ui.locator('.fm-desk-save button').click();
  const response = await pending;
  expect(response.status()).toBe(200);
  expect(response.request().postDataJSON().input.photoSelection).toHaveLength(2);
  expect(response.request().postData()).not.toMatch(/base64|92021439/);
  await edit({ op: 'release', book, stand });
  await page.goto('/c/' + handle + '/vereinsheft/heimspiel?section=profiles&detail=p0');
  const face = ui.locator('.fm-profile .fm-face img');
  await expect(face).toHaveAttribute('src', /^data:image\/webp/);
  await expect.poll(() => face.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBe(168);
  await expect(ui.locator('.fm-nameplate img')).toHaveAttribute('src', /^data:image\/webp/);
  const credits = ui.locator('.fm-team-notes');
  await credits.locator('summary').click();
  await expect(credits).toContainText('Granada');
  await expect(credits.getByRole('link', { name: 'CC BY-SA 4.0' })).toHaveAttribute(
    'href',
    /^https:\/\/creativecommons.org\/licenses\/by-sa\/4.0/,
  );
  await expect(credits.getByRole('link', { name: /FC Nürnberg logo.svg/ })).toHaveAttribute(
    'href',
    /^https:\/\/commons.wikimedia.org\/wiki\/File:/,
  );
  await expectAccessible(page);
});

test('Karrierekarte ohne manuelle Koordinaten und Trainerstab eines Altimports in der Gastvorschau', async ({
  page,
}, info) => {
  test.setTimeout(90000);
  const handle = await openArea(page);
  await publishPage(page);
  const edit = (body: object) => send(page, 'POST', '/fm/studio', body);
  await edit({ op: 'enable', enabled: true });
  const { id: book } = await edit({ op: 'book', input: { title: 'Auf Reisen', slug: 'reisen' } });
  const packet = season();
  packet.game = 'FM27';
  packet.build = '27.2.1+2536568';
  packet.clubs = [
    {
      id: packet.club,
      identity: '741',
      name: 'Wrexham',
      stadium: '#741',
      stadiumId: '741',
      staff: 'Robin West · Assistant Manager, Lou Berg · Physio, Luca Kern · Chief Scout',
      seats: 10859,
      pitchMetres: [105, 68],
    },
  ];
  Object.assign(packet.matches[0]!, {
    home: 'Alliance Club Horsens',
    away: 'Wrexham',
    homeId: '385',
    awayId: packet.team,
    stadiumId: '861',
    stadium: '#861',
    possession: [46, 54],
  });
  const { id: stand } = await edit({ op: 'import', book, packet, episode: 8, confirm: true });
  const link =
    '/c/' + handle + '/vereinsheft/reisen?preview=guest&draft=' + stand + '&stand=' + stand + '&section=';
  await page.goto(link + 'journey');
  const map = page.locator('.fm-map');
  await expect(map.locator('defs g path').first()).toBeAttached();
  await expect(map.locator('a')).toHaveCount(1);
  await expect(map).toContainText('Wrexham');
  const dot = map.getByRole('button', { name: /Horsens Stadion/ });
  await dot.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.fm-map-popup')).toContainText('Horsens Stadion');
  await expect(page.locator('.fm-score-row b')).toHaveText('1 : 2');
  await page.locator('.fm-map-controls button').first().click();
  await expect(page.locator('.fm-map-controls button').last()).toBeEnabled();
  await page.locator('.fm-map-reset').click();
  await expect(page.locator('.fm-map-popup')).toHaveCount(0);
  await expect(page.locator('.fm-map-controls button').last()).toBeDisabled();
  await expectAccessible(page);
  if (process.env.FM_SCREENSHOTS)
    await page
      .locator('.fm-route-chart')
      .screenshot({ path: join(process.env.FM_SCREENSHOTS, info.project.name + '-reise.png') });
  await page.locator('.fm-score-row a').first().click();
  await expect(page.locator('.fm-facts').first()).toContainText('46 % / 54 %');
  await page.goto(link + 'club');
  const staff = page.locator('.fm-staff-directory');
  await expect(staff.locator('li')).toHaveCount(3);
  await expect(staff).toContainText('Co-Trainer');
  await expect(page.locator('.fm-facts').first()).toContainText('105 × 68 m');
  await expectAccessible(page);
  await staff.getByRole('button', { name: 'Scouting & Analyse' }).click();
  await expect(staff.locator('li')).toHaveCount(1);
  await expect(staff.locator('li')).toContainText('Luca Kern');
  await staff.getByRole('button', { name: 'Alle', exact: true }).click();
  await staff.getByRole('searchbox').fill('physio');
  await expect(staff.locator('li')).toHaveCount(1);
  await expect(staff.locator('li')).toContainText('Lou Berg');
});

test('Einsätze der Reserve aus Testspielen, Attributansicht und Mannschaftsfilter im Matchcenter', async ({
  page,
}) => {
  test.setTimeout(90000);
  const handle = await openArea(page);
  await publishPage(page);
  const edit = (body: object) => send(page, 'POST', '/fm/studio', body);
  await edit({ op: 'enable', enabled: true });
  const { id: book } = await edit({ op: 'book', input: { title: 'Im Training', slug: 'training' } });
  const packet = season();
  const player = packet.players[0]!;
  player.team = 'reserve';
  player.group = 'U21';
  Object.assign(player.attributes!, { reflexes: 17, stamina: 10 });
  packet.stats.push({
    player: player.id,
    team: 'reserve',
    kind: 'non_competitive',
    minutes: 90,
    appearances: 1,
    starts: 1,
    rating: 7.3,
    goals: 0,
    assists: 0,
  });
  const m = packet.matches[0]!;
  packet.matches.push({
    ...m,
    id: 'friendly',
    homeId: 'reserve',
    competition: 'Testspiel',
    events: [],
    performances: [],
    homeGoals: 0,
    awayGoals: 0,
  });
  const { id } = await edit({ op: 'import', book, packet, episode: 8, confirm: true });
  const base =
    '/c/' + handle + '/vereinsheft/training?preview=guest&draft=' + id + '&stand=' + id + '&section=';
  await page.goto(base + 'squad');
  const row = page.locator('.fm-linebook tbody tr').first();
  await expect(row).toContainText('Testspiele');
  await expect(row.locator('[data-name="Einsätze"]')).toHaveText('1');
  await expect(row.locator('[data-name="Minuten"]')).toHaveText('90');
  await expect(row.locator('[data-name="Tore"]')).toHaveText('0');
  await row.getByRole('link').first().click();
  await expect(page.locator('.fm-season-strip')).toContainText('Testspiele');
  await expect(page.locator('.fm-season-strip')).toContainText('7.3');
  await expect(page.locator('.fm-skill-chart')).toBeVisible();
  await expectAccessible(page);
  await page.goto(base + 'matches');
  await expect(page.locator('.fm-fixture-line')).toHaveCount(1);
  await page.locator('.fm-matchday select').first().selectOption('reserve');
  await expect(page.locator('.fm-fixture-line')).toContainText('0 : 0');
  await page.locator('.fm-fixture-line').click();
  await expect(page.locator('.fm-match-ticket')).toContainText('0 : 0');
  await page.goBack();
  await expect(page.locator('.fm-matchday select').first()).toHaveValue('reserve');
  await expectAccessible(page);
});

test('Sammelalbum übernimmt lokale Karten auf Wunsch und synchronisiert zwei angemeldete Geräte', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(90000);
  const handle = await openArea(page);
  await publishPage(page);
  const edit = (x: object) => send(page, 'POST', '/fm/studio', x);
  await edit({ op: 'enable', enabled: true });
  const { id: book } = await edit({ op: 'book', input: { title: 'Heimkurve', slug: 'heimkurve' } });
  const { id: stand } = await edit({ op: 'import', book, episode: 8, packet: season(), confirm: true });
  await edit({ op: 'release', book, stand });
  const url = '/c/' + handle + '/vereinsheft/heimkurve?section=squad&stickers=1';
  const email = newEmail();
  const options = { baseURL, locale: 'de-CH', viewport: page.viewportSize() };
  const context1 = await browser.newContext(options),
    context2 = await browser.newContext(options);
  const first = await context1.newPage(),
    other = await context2.newPage();
  first.setDefaultTimeout(12000);
  other.setDefaultTimeout(12000);
  try {
    await first.goto(url);
    const a = first.locator('.fm-foil').first();
    await a.getByRole('button', { name: /Ins Album/ }).click();
    await expect(a).toHaveAttribute('data-collected', 'true');
    await first.locator('.fm-album-sync a').click();
    await requestLink(first, email);
    await first.goto(await linkFor(email));
    const take = first.getByRole('button', { name: 'Ins Konto übernehmen' });
    await expect(take).toBeEnabled();
    await expect(a).toHaveAttribute('data-collected', 'false');
    await take.click();
    await expect(a).toHaveAttribute('data-collected', 'true');
    await expect(take).toHaveCount(0);
    await expectAccessible(first);
    await other.goto('/anmelden?weiter=%2Fmein-heft');
    await requestLink(other, email);
    await other.goto(await linkFor(email, 2));
    await expect(other).toHaveURL('/mein-heft');
    await expect(other.locator('.fm-album-link')).toHaveCount(1);
    await other.locator('.fm-album-link').filter({ hasText: 'Heimkurve' }).click();
    const b = other.locator('.fm-foil').first();
    await expect(b).toHaveAttribute('data-collected', 'true');
    await other.locator('.fm-album-head').getByRole('button', { name: 'Alle', exact: true }).click();
    const second = other.locator('.fm-foil').nth(1);
    await second.getByRole('button', { name: /Ins Album/ }).click();
    await expect(second).toHaveAttribute('data-collected', 'true');
    await b.getByRole('button', { name: /Im Album/ }).click();
    await expect(b).toHaveAttribute('data-collected', 'false');
    await first.bringToFront();
    await first.getByRole('button', { name: 'Album aktualisieren' }).click();
    await expect(a).toHaveAttribute('data-collected', 'false');
    await expect(first.locator('.fm-foil').nth(1)).toHaveAttribute('data-collected', 'true');
    await page.goto(url);
    await expect(page.getByText('Auf allen Geräten verfügbar')).toBeVisible();
    await expect(page.locator('.fm-foil[data-collected=true]')).toHaveCount(0);
    await first.context().clearCookies();
    await first.reload();
    await expect(first.getByText('Mein Album auf diesem Gerät')).toBeVisible();
    await expect(first.locator('.fm-foil[data-collected=true]')).toHaveCount(0);
  } finally {
    await context1.close();
    await context2.close();
  }
});

test('Profilhintergründe kombinieren Vorlagen, FM-Werte und die Auswahl pro Spieler', async ({
  page,
}, info) => {
  test.setTimeout(90000);
  const handle = await openArea(page);
  await publishPage(page);
  const edit = (x: object) => send(page, 'POST', '/fm/studio', x);
  await edit({ op: 'enable', enabled: true });
  const { id: book } = await edit({ op: 'book', input: { title: 'Meilensteine', slug: 'meilensteine' } });
  const packet = season();
  packet.game = 'FM27';
  packet.build = '27.2.1+2536568';
  Object.assign(packet.players[0]!, { name: 'Christian Mathenia', born: '1992-03-31', identity: '92021439' });
  Object.assign(packet.stats[0]!, {
    appearances: 17,
    cleanSheets: 7,
    distanceKm: 36.7,
    expectedAssists: 0,
    playerOfMatch: 3,
    keyPasses: 4,
  });
  for (const row of packet.stats.slice(0, 4)) row.minutes = 1350;
  Object.assign(packet.stats[1]!, { goals: 12, appearances: 33 });
  Object.assign(packet.stats[2]!, { appearances: 30 });
  Object.assign(packet.stats[4]!, { assists: 10 });
  const studio = '/studio/vereinsheft?book=' + book + '&view=photos';
  await page.goto('/studio/vereinsheft?book=' + book);
  const ui = page.locator('.fm');
  await ui.getByRole('button', { name: 'Spielstände', exact: true }).click();
  // Exercise the Studio → worker → Python contract without a real save.
  const newer = { ...packet, stats: packet.stats.map((row) => ({ ...row, futureCounter: 1 })) };
  await page.route(
    '**/fm-reader/read.py',
    (route) =>
      route.fulfill({
        contentType: 'text/plain',
        body: `assert "keyPasses" in season_fields.split(",")\n${JSON.stringify(JSON.stringify({ packet: newer }))}`,
      }),
    { times: 1 },
  );
  await ui.locator('input[type=file]').setInputFiles({
    name: 'newer.fm',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from('fixture'),
  });
  await expect(ui.getByRole('alert')).toContainText('lade das Studio neu', { timeout: 20000 });
  await ui.locator('input[type=file]').setInputFiles({
    name: 'newer.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(newer)),
  });
  await expect(ui.getByRole('alert')).toContainText('stats.0');
  await ui.locator('input[type=file]').setInputFiles({
    name: 'season.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(packet)),
  });
  const extra = ui.getByRole('checkbox', { name: /Erweiterte Saisonwerte/ });
  await expect(extra).toBeChecked();
  await extra.uncheck();
  await expect(ui.locator('pre')).not.toContainText('keyPasses');
  await extra.check();
  await expect(ui.locator('pre')).toContainText('keyPasses');
  await ui.locator('[name=episode]').fill('8');
  await ui.locator('[name=ok]').check();
  const imported = page.waitForResponse(
    (r) => r.url().endsWith('/v1/fm/studio') && r.request().method() === 'POST',
  );
  await ui.getByRole('button', { name: 'Entwurf speichern' }).click();
  const responseImport = await imported;
  expect(responseImport.status(), await responseImport.text()).toBe(200);
  const { id: stand } = await responseImport.json();
  await page.goto(studio);
  const desk = page.locator('.fm-image-studio');
  await desk.getByRole('button', { name: /Bildvorschläge ·/ }).click();
  await desk.getByRole('button', { name: 'Alle Spielerfotos auswählen' }).click();
  const backgrounds = desk.getByRole('button', { name: 'Profilhintergründe', exact: true });
  await backgrounds.click();
  const panel = desk.locator('.fm-portrait-desk');
  const hero = panel.locator('.fm-look-hero .fm-face');
  async function checkPortrait(frame: Locator) {
    const photo = frame.locator('img');
    await photo.scrollIntoViewIfNeeded();
    await expect
      .poll(() =>
        photo.evaluate(
          (img: HTMLImageElement) =>
            img.naturalWidth > 0 &&
            img.clientHeight >= img.closest('.fm-face')!.clientHeight * 0.75 &&
            img.clientHeight > 0 &&
            img.clientWidth > 0,
        ),
      )
      .toBe(true);
  }
  await checkPortrait(hero);
  await panel.getByRole('button', { name: 'Blau', exact: true }).click();
  await expect(hero).toHaveAttribute('data-finish', 'blue');
  await panel.getByRole('button', { name: /Stufen nach Einsätzen/ }).click();
  await expect(panel.locator('.fm-look-rule')).toHaveCount(4);
  await panel.getByText('Regeln durch eine Vorlage ersetzen').click();
  await panel.getByRole('button', { name: 'Saisonhöhepunkte' }).click();
  await panel.getByText('Regeln durch eine Vorlage ersetzen').click();
  await expect(hero).toHaveAttribute('data-finish', 'silver');
  const rule = panel.locator('.fm-look-rule').first();
  await rule.getByLabel('Kennzahl').selectOption('cleanSheets');
  await rule.getByRole('spinbutton').fill('7');
  await expect(hero).toHaveAttribute('data-finish', 'red');
  await rule.getByRole('button', { name: 'Niedrigere Priorität' }).click();
  await expect(rule.getByLabel('Kennzahl')).toHaveValue('assists');
  const pick = panel.getByLabel('Nur für diesen Spieler', { exact: true });
  await pick.selectOption('gold');
  await expect(hero).toHaveAttribute('data-finish', 'gold');
  await panel.getByLabel('Hintergründe ausblenden').check();
  await expect(hero).toHaveCount(0);
  await panel.getByLabel('Hintergründe ausblenden').uncheck();
  await expect(hero).toHaveAttribute('data-finish', 'gold');
  await checkPortrait(hero);
  const capture = async (selector: string, name: string) => {
    if (!process.env.FM_SCREENSHOTS) return;
    await mkdir(process.env.FM_SCREENSHOTS, { recursive: true });
    await page.locator(selector).screenshot({
      path: join(process.env.FM_SCREENSHOTS, info.project.name + '-' + name + '.png'),
      animations: 'disabled',
    });
  };
  await capture('.fm-portrait-desk', 'finish');
  await expectAccessible(page);
  await panel.getByRole('searchbox').fill('Nico');
  await expect(hero).toHaveAttribute('data-finish', 'gold');
  await pick.selectOption('none');
  await expect(hero).not.toHaveAttribute('data-finish');
  await panel.getByLabel('Eigenes Bild', { exact: true }).setInputFiles({
    name: 'mein-bild.webp',
    mimeType: 'image/webp',
    buffer: await readFile(join(process.cwd(), 'public/avatare/vereinsheft/blue.webp')),
  });
  await expect(panel.getByRole('button', { name: 'Eigenes Bild 1', exact: true })).toBeEnabled({
    timeout: 20000,
  });
  await panel.getByRole('searchbox').fill('Emil');
  await pick.selectOption({ label: 'Eigenes Bild 1' });
  await expect(hero).toHaveAttribute('data-finish', 'custom');
  const pending = page.waitForResponse(
    (r) => r.url().endsWith('/v1/fm/studio') && r.request().method() === 'POST',
  );
  await desk.locator('.fm-desk-save button').click();
  const response = await pending;
  expect(response.status(), await response.text()).toBe(200);
  await page.goto(studio);
  await backgrounds.click();
  await expect(hero).toHaveAttribute('data-finish', 'gold');
  await expect(panel.locator('.fm-look-rule')).toHaveCount(5);
  await edit({ op: 'release', book, stand });
  const path = '/c/' + handle + '/vereinsheft/meilensteine?section=';
  await page.goto(path + 'season');
  const leaders = page.locator('.fm-leaders');
  await expect(leaders.getByRole('article')).toHaveCount(4);
  const minutes = leaders.getByRole('article', { name: 'Minuten' });
  const portrait = minutes.locator('.fm-leader-art .fm-face');
  await expect(portrait).toHaveAttribute('data-finish', 'gold');
  await checkPortrait(portrait);
  expect(await portrait.evaluate((el) => Math.min(el.clientWidth, el.clientHeight))).toBeGreaterThan(92);
  await expect(leaders.getByRole('article', { name: 'Tore' })).toContainText('Nico Blum');
  await expect(leaders.getByRole('article', { name: 'Vorlagen' })).toContainText('Leo Gärtner');
  await expect(minutes.locator('summary')).toContainText('+3');
  await capture('.fm-standouts', 'league-leaders');
  await minutes.locator('summary').focus();
  await page.keyboard.press('Enter');
  await expect(minutes.locator('.fm-leader-peer')).toHaveCount(3);
  await expect(minutes.getByRole('link', { name: 'Emil Wild' })).toBeVisible();
  await expect(minutes.locator('.fm-leader-peer .fm-face[data-finish="custom"]')).toBeVisible();
  expect(await leaders.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await expectAccessible(page);
  await expect(minutes.getByRole('link', { name: /Christian Mathenia/ })).toBeVisible();
  await portrait.click();
  await expect(page).toHaveURL(/section=profiles.*detail=p0/);
  const face = page.locator('.fm-profile .fm-face');
  await expect(face).toHaveAttribute('data-finish', 'gold');
  await expect(face).toHaveCSS('background-image', /\/avatare\/vereinsheft\/gold\.webp/);
  await checkPortrait(face);
  await page.locator('.fm-season-extra summary').click();
  await expect(page.locator('.fm-season-extra')).toContainText('Schlüsselpässe');
  await expect(page.locator('.fm-season-extra')).toContainText('36.7');
  await capture('.fm-profile', 'finish-profile');
  await expectAccessible(page);
  await page.goto(path + 'development');
  await expect(page.locator('.fm-progress-table .fm-face[data-finish="gold"]').first()).toBeVisible();
  await page.goto(path + 'squad&stickers=1');
  await expect(page.locator('.fm-foil[aria-label="Nico Blum"] .fm-face')).not.toHaveAttribute('data-finish');
  await expect(page.locator('.fm-foil[aria-label="Emil Wild"] .fm-face')).toHaveAttribute(
    'data-finish',
    'custom',
  );
  await expect(page.locator('.fm-foil[aria-label="Leo Gärtner"] .fm-face')).toHaveAttribute(
    'data-finish',
    'blue',
  );
  await checkPortrait(page.locator('.fm-foil[aria-label="Christian Mathenia"] .fm-face'));
  await capture('.fm-foil[aria-label="Christian Mathenia"]', 'finish-card');
});
