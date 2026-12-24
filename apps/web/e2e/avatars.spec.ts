import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  clickUntil,
  expect,
  expectAccessible,
  expectRound,
  newEmail,
  openArea,
  openFan,
  publishPage,
  send,
  shot,
  signIn,
  test,
} from './helpers';

test('gibt Mitgliedern ohne Profilbild einen Avatar aus dem gewählten Paket', async ({ page, browser }) => {
  test.setTimeout(120_000);
  const handle = await openArea(page);
  await publishPage(page);
  const post = `/c/${handle}/beitrag/hallo`;
  const lea = await openFan(browser, page, '10.71.0.1');
  await signIn(lea, newEmail());
  await expect(lea).toHaveURL('/uebersicht');
  await send(lea, 'PATCH', '/me', { display_name: 'Lea Brunner' });
  await lea.goto(post);
  await lea.getByLabel('Schreib einen Kommentar').fill('Endlich!');
  await lea.getByRole('button', { name: 'Kommentieren' }).click();
  const face = lea.locator('.comment .face').first();
  await expect(face).toHaveText('LB');

  await page.goto('/studio/avatare');
  await expect(page.getByRole('radio', { name: /Kein Paket/ })).toBeChecked();
  const choose = async (name: RegExp) => {
    const saved = page.waitForResponse(
      (r) => r.url().endsWith('/creators/me') && r.request().method() === 'PATCH',
    );
    await page.getByRole('radio', { name }).check();
    expect((await saved).status()).toBe(200);
    await expect(page.locator('.save-note')).toHaveText('Gespeichert');
  };
  await choose(/Leuchtwesen/);
  await expect(page.locator('.pack', { hasText: 'Leuchtwesen' }).getByText('Aktiv')).toBeVisible();
  // Bilder laden erst, wenn sie ins Blickfeld kommen.
  for (const pack of await page.locator('.pack').all()) await pack.scrollIntoViewIfNeeded();
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => scrollTo(0, 0));
  await expectAccessible(page);
  await shot(page, '140-avatare', true);

  await lea.reload();
  const image = face.locator('img');
  await expect(image).toHaveAttribute('src', /^\/avatare\/glow\/\d\d\.webp$/);
  await expect
    .poll(() => image.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth))
    .toBe(256);
  await expectRound(lea, 1);
  await shot(lea, '141-avatar-kommentar');
  const source = await image.getAttribute('src');
  await page.goto('/studio/kommentare');
  await expect(page.locator('.comment .face img')).toHaveAttribute('src', source!);

  // Die Wahl bleibt, und ohne Paket stehen wieder die Anfangsbuchstaben da.
  await page.goto('/studio/avatare');
  await expect(page.getByRole('radio', { name: /Leuchtwesen/ })).toBeChecked();
  await choose(/Kein Paket/);
  await lea.reload();
  await expect(face).toHaveText('LB');
});

test('lädt ein eigenes Paket hoch und gibt es den Mitgliedern', async ({ page, browser }) => {
  test.setTimeout(150_000);
  const handle = await openArea(page);
  await publishPage(page);
  const lea = await openFan(browser, page, '10.71.0.2');
  await signIn(lea, newEmail());
  await expect(lea).toHaveURL('/uebersicht');
  await send(lea, 'PATCH', '/me', { display_name: 'Lea Brunner' });
  await lea.goto(`/c/${handle}/beitrag/hallo`);
  await lea.getByLabel('Schreib einen Kommentar').fill('Endlich!');
  await lea.getByRole('button', { name: 'Kommentieren' }).click();
  const face = lea.locator('.comment .face').first();
  await expect(face).toHaveText('LB');

  await page.goto('/studio/avatare');
  await expect(page.getByText('Am besten 512 × 512 Pixel')).toBeVisible();
  const editor = page.getByRole('dialog', { name: 'Eigenes Paket' });
  await clickUntil(page.getByRole('button', { name: 'Eigenes Paket' }), () =>
    expect(editor).toBeVisible({ timeout: 1000 }),
  );
  await editor.getByRole('button', { name: 'Paket speichern' }).click();
  await expect(editor.getByText('Gib dem Paket einen Namen.')).toBeVisible();
  await editor.getByLabel('Name des Pakets').fill('Meine Tiere');
  await editor.getByRole('button', { name: 'Paket speichern' }).click();
  await expect(editor.getByText('Lade mindestens ein Bild hoch.')).toBeVisible();

  const folder = resolve(import.meta.dirname, '../public/avatare/heroes');
  const files = editor.getByTestId('pack-files');
  await files.setInputFiles(
    readdirSync(folder)
      .slice(0, 6)
      .map((name) => `${folder}/${name}`),
  );
  await expect(editor.getByText('6 von höchstens 64')).toBeVisible({ timeout: 60_000 });
  const pixel =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  await files.setInputFiles([
    { name: 'winzig.png', mimeType: 'image/png', buffer: Buffer.from(pixel, 'base64') },
    { name: 'film.gif', mimeType: 'image/gif', buffer: Buffer.from('GIF89a') },
  ]);
  await expect(editor.getByText('winzig.png: Das Bild ist zu klein.')).toBeVisible();
  await expect(editor.getByText('film.gif: Wähle ein Bild als JPG, PNG oder WebP.')).toBeVisible();
  await expect(editor.getByText('6 von höchstens 64')).toBeVisible();
  await editor.getByRole('button', { name: 'Motiv 6 entfernen' }).click();
  await expect(editor.getByText('5 von höchstens 64')).toBeVisible();
  await expect
    .poll(() =>
      editor
        .locator('.pack-tiles img')
        .evaluateAll((all) => all.every((img) => (img as HTMLImageElement).naturalWidth > 0)),
    )
    .toBe(true);
  await expectAccessible(page);
  await shot(page, '142-eigenes-paket');
  await editor.getByRole('button', { name: 'Paket speichern' }).click();
  await expect(editor).toBeHidden();

  const choice = page.getByRole('radio', { name: /Meine Tiere/ });
  const saved = page.waitForResponse(
    (r) => r.url().endsWith('/creators/me') && r.request().method() === 'PATCH',
  );
  await choice.check();
  expect((await saved).status()).toBe(200);
  await expect(page.locator('.save-note')).toHaveText('Gespeichert');
  for (const pack of await page.locator('.pack').all()) await pack.scrollIntoViewIfNeeded();
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => scrollTo(0, 0));
  await expectAccessible(page);
  await shot(page, '143-avatare-eigenes', true);
  await lea.reload();
  await expect(face.locator('img')).toHaveAttribute('src', /^\/v1\/images\/.+\/display$/);
  await expect
    .poll(() => face.locator('img').evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth))
    .toBe(256);

  // Gelöscht: Es stehen wieder die Anfangsbuchstaben da.
  await page.getByRole('button', { name: 'Meine Tiere bearbeiten' }).click();
  const change = page.getByRole('dialog', { name: 'Meine Tiere bearbeiten' });
  await change.getByRole('button', { name: 'Paket löschen' }).click();
  const ask = page.getByRole('dialog', { name: 'Meine Tiere löschen?' });
  await expect(ask.getByText('Das Paket ist gerade aktiv.')).toBeVisible();
  await ask.getByRole('button', { name: 'Paket löschen' }).click();
  await expect(change).toBeHidden();
  await expect(choice).toBeHidden();
  await expect(page.getByRole('radio', { name: /Kein Paket/ })).toBeChecked();
  await lea.reload();
  await expect(face).toHaveText('LB');
});
