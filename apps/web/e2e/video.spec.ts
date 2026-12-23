import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Locator } from '@playwright/test';
import { expect, expectAccessible, newEmail, openArea, publishPage, shot, signIn, test } from './helpers';

/** Testbild mit Ton, gross genug für zwei Fassungen. */
function film(name: string, seconds: number) {
  const file = join(mkdtempSync(join(tmpdir(), 'aera-film-')), name);
  execFileSync('ffmpeg', [
    ...['-v', 'error', '-y', '-f', 'lavfi', '-i', `testsrc2=s=1280x720:r=25:d=${seconds}`],
    ...['-f', 'lavfi', '-i', `sine=330:d=${seconds}`, '-c:v', 'libx264', '-preset', 'ultrafast'],
    ...['-pix_fmt', 'yuv420p', '-c:a', 'aac', file],
  ]);
  return file;
}
const time = (video: Locator) => video.evaluate((v: HTMLVideoElement) => v.currentTime);

test('zeigt ein Video hinter Milchglas und spielt es für Follower in passender Qualität', async ({
  page,
  browser,
}) => {
  test.setTimeout(180_000);
  const handle = await openArea(page);
  await publishPage(page);
  await page.goto('/studio');
  await page.getByRole('button', { name: 'Erstellen', exact: true }).click();
  await page.getByRole('button', { name: /^Beitrag Text, Bilder/ }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('textbox', { name: 'Titel', exact: true }).fill('Im Studio');
  await dialog.getByTestId('post-video-file').setInputFiles(film('atelier.mp4', 20));
  await expect(dialog.getByText(/^Wird umgewandelt/)).toBeVisible();
  await shot(page, '95-video-wird-umgewandelt');
  await dialog.getByText('Follower, kostenlos').click();
  // Nicht warten müssen: Der Beitrag erscheint, sobald das Video bereit ist.
  await dialog.getByRole('button', { name: 'Veröffentlichen' }).click();
  await expect(dialog).toBeHidden();

  const visitor = await (
    await browser.newContext({
      locale: 'de-CH',
      baseURL: 'http://localhost:3100',
      viewport: page.viewportSize(),
    })
  ).newPage();
  const post = `/c/${handle}/beitrag/im-studio`;
  await expect(async () => {
    expect((await visitor.goto(post))!.status()).toBe(200);
  }).toPass({ timeout: 120_000 });
  await expect(visitor.getByText('Video, 0:20')).toBeVisible();
  await expect(visitor.locator('video')).toHaveCount(0);
  await expectAccessible(visitor);
  await shot(visitor, '95-video-gesperrt', true);

  await signIn(visitor, newEmail());
  await expect(visitor).toHaveURL('/konto');
  await visitor.goto(`/folgen/${handle}`);
  await visitor.getByRole('button', { name: 'Kostenlos folgen' }).click();
  await expect(visitor.getByRole('button', { name: 'Nicht mehr folgen' })).toBeVisible();
  await visitor.goto(post);
  const player = visitor.getByRole('region', { name: 'Video: atelier' });
  await expect(player.getByText('0:00 / 0:20')).toBeVisible();
  await expectAccessible(visitor);
  await shot(visitor, '95-video-bereit');
  const video = player.locator('video');
  // Die Abschnitte kommen direkt aus dem Bucket, nicht über die API.
  const part = visitor.waitForResponse((r) => r.url().includes('.mp4?') && r.status() === 206);
  await player.getByRole('button', { name: /^Abspielen/ }).click();
  expect(new URL((await part).url()).port).toBe('7070');
  await expect.poll(() => time(video)).toBeGreaterThan(0.5);
  await shot(visitor, '95-video-laeuft');
  await player.getByRole('slider', { name: 'Stelle im Video' }).fill('13');
  await expect.poll(() => time(video)).toBeGreaterThan(13);
  await expect(player).toHaveClass(/idle/);
  await player.hover();
  await expect(player).not.toHaveClass(/idle/);
  const counted = visitor.waitForResponse((r) => r.url().endsWith('/playback'));
  await player.getByRole('button', { name: /^Pause/ }).click();
  expect((await counted).status()).toBe(204);
  await visitor.reload();
  await expect(player.getByText(/^0:1\d \/ 0:20$/)).toBeVisible();

  await page.goto('/studio/beitraege');
  await page.getByRole('button', { name: /^Im Studio/ }).first().click(); // prettier-ignore
  await expect(dialog.getByText(/0:20 · /)).toBeVisible();
  await expectAccessible(page);
  await shot(page, '95-video-im-editor');
});

test('sagt, wenn sich ein Video nicht umwandeln lässt', async ({ page }) => {
  await openArea(page);
  await page.goto('/studio');
  await page.getByRole('button', { name: 'Erstellen', exact: true }).click();
  await page.getByRole('button', { name: /^Beitrag Text, Bilder/ }).click();
  const dialog = page.getByRole('dialog');
  const broken = { name: 'kaputt.mp4', mimeType: 'video/mp4', buffer: Buffer.from('kein Video') };
  await dialog.getByTestId('post-video-file').setInputFiles(broken);
  const problem = dialog.getByText(/lässt sich nicht umwandeln/);
  await expect(problem).toBeVisible({ timeout: 30_000 });
  await dialog.getByRole('textbox', { name: 'Titel', exact: true }).fill('Kaputt');
  await dialog.getByRole('button', { name: 'Veröffentlichen' }).click();
  await expect(problem).toHaveCount(2);
  await dialog.getByRole('button', { name: 'kaputt entfernen' }).click();
  await expect(problem).toHaveCount(0);
});
