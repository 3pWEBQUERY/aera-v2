import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Locator, Page } from '@playwright/test';
import { expect, expectAccessible, openArea, openVisitor, publishPage, send, shot, test } from './helpers';

/** Bild direkt über die API; die Oberfläche zum Hochladen prüft area.spec.ts. */
async function upload(page: Page, file: string) {
  const data = readFileSync(join(import.meta.dirname, '../public/beispiele', file));
  const { media_id, upload_url, headers } = await send(page, 'POST', '/media', {
    kind: 'image',
    purpose: 'content',
    file_name: file,
    mime_type: 'image/jpeg',
    size_bytes: data.length,
  });
  await page.request.put(upload_url, { headers, data });
  await send(page, 'POST', `/media/${media_id}/complete`, {});
  await expect
    .poll(async () => (await (await page.request.get(`/v1/media/${media_id}`)).json()).status)
    .toBe('ready');
  return media_id as string;
}
const boxes = (tiles: Locator) =>
  tiles.evaluateAll((list) =>
    list.map((tile) => {
      const { x, y, width, height } = tile.getBoundingClientRect();
      const art = tile.querySelector('.art')!.getBoundingClientRect();
      return { x, y, width, height, ratio: art.width / art.height };
    }),
  );
const columns = (list: { y: number }[]) => list.filter((tile) => Math.abs(tile.y - list[0]!.y) < 2).length;

test('stellt ein, wie die Beiträge auf der Seite stehen', async ({ page, browser, baseURL }, info) => {
  test.setTimeout(180_000);
  const phone = info.project.name === 'handy';
  const handle = await openArea(page);
  await publishPage(page);
  const files = [
    'weg-beitrag.jpg',
    'fan-tram.jpg',
    'atelier-kobalt.jpg',
    'mira-vale-hoch.jpg',
    'yuna-park.jpg',
  ];
  for (const [i, file] of files.entries()) {
    const media_id = await upload(page, file);
    const post = await send(page, 'POST', '/posts', {
      type: 'image',
      title: `Blatt ${i + 1}`,
      blocks: [{ kind: 'paragraph', content: { text: 'Ein paar Worte zum Bild.' } }],
      media: [{ media_id, is_locked: i === 1 }],
      access: [{ kind: i === 1 ? 'follower' : 'public' }],
      tags: ['skizze'],
    });
    await send(page, 'POST', `/posts/${post.id}/publish`, {});
  }

  await page.goto('/seite');
  await page.getByRole('link', { name: 'Ansicht der Beiträge' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Beitragsansicht' })).toBeVisible();
  const save = async (change: () => Promise<unknown>) => {
    const done = page.waitForResponse((r) => r.url().endsWith('/theme') && r.request().method() === 'PATCH');
    await change();
    expect((await done).status()).toBe(200);
    await expect(page.locator('.save-note')).toHaveText('Gespeichert');
  };
  const preview = page.locator('.post-preview .post');
  await expect(preview).toHaveCount(6);
  await expectAccessible(page);
  await shot(page, '95-beitragsansicht', true);

  const visitor = await openVisitor(browser, baseURL);
  const tiles = visitor.locator('#abschnitt-posts .post');
  const visit = async (name: string) => {
    await visitor.goto(`/c/${handle}`);
    await expect(tiles.first()).toBeVisible();
    // Bilder laden erst, wenn sie ins Blickfeld kommen.
    for (const tile of await tiles.all()) await tile.scrollIntoViewIfNeeded();
    await visitor.waitForLoadState('networkidle');
    await expectAccessible(visitor);
    await shot(visitor, name, true);
    return boxes(tiles);
  };
  const start = await visit('96-raster');
  expect(start).toHaveLength(6);
  expect(columns(start)).toBe(2);
  expect(start[0]!.ratio).toBeCloseTo(4 / 3, 1);

  // Raster nach eigener Wahl
  await save(() => page.getByRole('radio', { name: 'Quadrat' }).check());
  await save(() => page.getByRole('group', { name: 'Spalten am Computer' }).getByLabel('4').check());
  await save(() => page.getByRole('group', { name: 'Spalten auf dem Handy' }).getByLabel('1').check());
  await save(() => page.getByRole('radio', { name: 'Auf dem Bild' }).check());
  for (const name of [/^Datum/, /^Preis/, /^Art/])
    await save(() => page.getByRole('switch', { name }).check());
  const grid = await visit('97-raster-eigen');
  expect(columns(grid)).toBe(phone ? 1 : 4);
  expect(grid[0]!.ratio).toBeCloseTo(1, 1);
  await expect(tiles.first().locator('time')).toBeVisible();
  // Gesperrtes bleibt in jeder Ansicht unkenntlich und trägt sein Schloss.
  const locked = tiles.filter({ hasText: 'Blatt 2' });
  const glass = async () => {
    await expect(locked.locator('.lock')).toContainText('Für Follower');
    await expect(locked.locator('img')).toHaveAttribute('src', /\/blur$/);
  };
  await glass();

  // Die Vorschau zeigt jedes Gerät, unabhängig vom eigenen.
  await page.getByRole('button', { name: 'Computer', exact: true }).click();
  await expect.poll(async () => columns(await boxes(preview))).toBe(4);
  await page.getByRole('button', { name: 'Handy', exact: true }).click();
  await expect.poll(async () => columns(await boxes(preview))).toBe(1);

  // Galerie: jedes Bild in seiner Form, eine Reihe gleich hoch
  await save(() => page.getByRole('radio', { name: 'Galerie' }).check());
  await expect(page.getByRole('group', { name: 'Form der Bilder' })).toHaveCount(0);
  await expectAccessible(page);
  await shot(page, '95b-einstellen');
  const gallery = await visit('98-galerie');
  await glass();
  const row = gallery.filter((tile) => Math.abs(tile.y - gallery[0]!.y) < 2);
  for (const tile of row) expect(Math.abs(tile.height - row[0]!.height)).toBeLessThan(2);
  expect(new Set(gallery.map((tile) => tile.ratio.toFixed(1))).size).toBeGreaterThan(2);

  await save(() => page.getByRole('radio', { name: 'Magazin' }).check());
  await save(() => page.getByRole('radio', { name: 'Unter dem Bild' }).check());
  await save(() => page.getByRole('switch', { name: /^Textanfang/ }).check());
  const magazine = await visit('99-magazin');
  expect(columns(magazine)).toBe(1);
  if (!phone) expect(magazine[0]!.width).toBeGreaterThan(magazine[1]!.width * 1.8);
  await glass();

  await save(() => page.getByRole('radio', { name: 'Liste' }).check());
  await save(() => page.getByRole('radio', { name: 'Mit Rahmen' }).check());
  await save(() => page.getByRole('switch', { name: /^Schlagworte/ }).check());
  await save(() => page.getByRole('radio', { name: 'Älteste zuerst' }).check());
  await expect(preview.first()).toContainText('Hallo');
  await save(() => page.getByRole('group', { name: 'Beiträge je Seite' }).getByLabel('6').check());
  const list = await visit('100-liste');
  expect(columns(list)).toBe(1);
  await expect(tiles.first()).toContainText('Hallo');
  await expect(tiles.nth(1)).toContainText('#skizze');
  await glass();
  await visitor.goto(`/c/${handle}?schlagwort=skizze`);
  await expect(visitor.locator('.view-list .post')).toHaveCount(5);

  await save(() => page.getByRole('radio', { name: 'Feed' }).check());
  await visit('101-feed');
  await expect(visitor.getByRole('search')).toBeVisible();
  await save(() => page.getByRole('switch', { name: /^Suche zeigen/ }).uncheck());
  await visitor.reload();
  await expect(visitor.getByRole('search')).toHaveCount(0);

  // Dieselbe Anordnung beim breiten Titelbild und auf der eigenen Seite
  await send(page, 'PATCH', '/creators/me/theme', { layout: 'banner' });
  await visit('102-feed-banner');
  await save(() => page.getByRole('radio', { name: 'Galerie' }).check());
  await visit('103-galerie-banner');
  await page.goto('/seite');
  await expect(page.locator('.view-gallery .post')).toHaveCount(6);
  await expectAccessible(page);
  await shot(page, '104-seite', true);

  // Zurück auf Anfang, mit Weg zurück
  await page.goto('/studio/beitragsansicht');
  // Mit den Kacheln der Vorschau reagiert die Seite auch auf Eingaben.
  await expect(preview).toHaveCount(6);
  await page.getByRole('button', { name: 'Zurücksetzen' }).click();
  await expect(page.getByRole('radio', { name: /^Raster/ })).toBeChecked();
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(page.getByRole('radio', { name: 'Galerie' })).toBeChecked();
});
