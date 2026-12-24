import type { Locator } from '@playwright/test';
import {
  expect,
  expectAccessible,
  film,
  newEmail,
  openArea,
  publishPage,
  shot,
  signIn,
  test,
} from './helpers';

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

  await dialog.getByText('Kapitel, Untertitel und Ausschnitt').click();
  await dialog.getByLabel('Kostenloser Ausschnitt').selectOption('Die ersten 15 Sekunden');
  const chapters = dialog.getByRole('textbox', { name: 'Kapitel', exact: true });
  await chapters.fill('0:00 Anfang\n0:45 Zu spät');
  const subtitles = '1\n00:00:00,000 --> 00:00:20,000\nHallo aus dem Atelier\n';
  const caption = { name: 'untertitel.srt', mimeType: '', buffer: Buffer.from('Nur Text') };
  await dialog.getByTestId('post-caption-file').setInputFiles(caption);
  await expect(dialog.getByText(/^In dieser Datei stehen keine/)).toBeVisible();
  await dialog.getByTestId('post-caption-file').setInputFiles({ ...caption, buffer: Buffer.from(subtitles) });
  await expect(dialog.getByRole('button', { name: 'Untertitel Deutsch entfernen' })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Datei ersetzen' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Veröffentlichen' }).click();
  await expect(chapters).toBeFocused();
  await expect(dialog.getByText(/^Schreib je Zeile eine Stelle/)).toBeVisible();
  await expectAccessible(page);
  await shot(page, '96-video-einzelheiten');
  await chapters.fill('0:00 Anfang\n0:12 Die Skizze');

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
  // Nur der Ausschnitt, nie das ganze Video.
  const clip = visitor.getByLabel('Kostenloser Ausschnitt');
  await expect(async () => {
    await visitor.reload();
    await expect(clip).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 60_000 });
  await expect(visitor.locator('video')).toHaveCount(1);
  await expect.poll(() => clip.evaluate((v: HTMLVideoElement) => v.duration || 0)).toBeCloseTo(15, 0);
  await expect(visitor.getByText('Die Skizze')).toHaveCount(0);
  await expectAccessible(visitor);
  await shot(visitor, '95-video-gesperrt', true);

  await signIn(visitor, newEmail());
  await expect(visitor).toHaveURL('/uebersicht');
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
  const list = visitor.getByRole('list', { name: 'Kapitel' });
  await expect(list.getByRole('button', { name: /Die Skizze/ })).toHaveAttribute('aria-current', 'true');
  await player.hover();
  await player.getByRole('button', { name: 'CC, Untertitel: aus' }).click();
  await expect(player.getByRole('button', { name: 'DE, Untertitel: Deutsch' })).toBeVisible();
  await expect
    .poll(() =>
      video.evaluate((v: HTMLVideoElement) => (v.textTracks[0]?.activeCues?.[0] as VTTCue | undefined)?.text),
    )
    .toBe('Hallo aus dem Atelier');
  await expect(player.getByRole('button', { name: 'Vollbild' })).toBeInViewport({ ratio: 1 });
  // Nicht hinter der Steuerung.
  await expect
    .poll(() => video.evaluate((v: HTMLVideoElement) => (v.textTracks[0]?.cues?.[0] as VTTCue).line))
    .toBe(0);
  await shot(visitor, '96-video-untertitel', true);
  await list.getByRole('button', { name: /Anfang/ }).click();
  await expect.poll(() => time(video)).toBeLessThan(6);
  await list.getByRole('button', { name: /Die Skizze/ }).click();
  await expect.poll(() => time(video)).toBeGreaterThan(12);
  await expect(player).toHaveClass(/idle/);
  await player.hover();
  await expect(player).not.toHaveClass(/idle/);
  const counted = visitor.waitForResponse((r) => r.url().endsWith('/playback'));
  // Die Stelle wird beim Anhalten gesichert. Ein zu frühes Neuladen bricht das ab.
  const saved = visitor.waitForResponse(
    (r) => r.url().includes('/library/progress/') && r.request().method() === 'PUT',
  );
  await player.getByRole('button', { name: /^Pause/ }).click();
  expect((await counted).status()).toBe(204);
  expect((await saved).ok()).toBe(true);
  await visitor.reload();
  await expect(player.getByText(/^0:1\d \/ 0:20$/)).toBeVisible();

  await page.goto('/studio/beitraege');
  await page.getByRole('button', { name: /^Im Studio/ }).first().click(); // prettier-ignore
  await expect(dialog.getByText(/0:20 · /)).toBeVisible();
  await dialog.getByText('Kapitel, Untertitel und Ausschnitt').click();
  await expect(chapters).toHaveValue('0:00 Anfang\n0:12 Die Skizze');
  await expectAccessible(page);
  await shot(page, '95-video-im-editor');

  await page.goto('/studio/einstellungen#settings-videos');
  await expect(page.getByRole('img', { name: /^Gespeicherte Videos: 1 von / })).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('region', { name: 'Videos' }).scrollIntoViewIfNeeded();
  await shot(page, '96-video-verbrauch');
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

test('zeigt, wie lange das Umwandeln noch dauert', async ({ page }) => {
  await openArea(page);
  await page.goto('/studio');
  await page.getByRole('button', { name: 'Erstellen', exact: true }).click();
  await page.getByRole('button', { name: /^Beitrag Text, Bilder/ }).click();
  const dialog = page.getByRole('dialog');
  // Der Worker ist hier zu schnell, um jeden Stand zu sehen. Darum antwortet die Prüfung an seiner Stelle.
  let conversion = { state: 'waiting', percent: 0, seconds_left: null as number | null };
  let done = false;
  await page.route(/\/media\/[0-9a-f-]{36}$/, async (route) => {
    const response = await route.fetch();
    const media = await response.json();
    await route.fulfill({ response, json: done ? media : { ...media, status: 'processing', conversion } });
  });
  await dialog.getByTestId('post-video-file').setInputFiles(film('kurz.mp4', 2));
  await expect(dialog.getByText('Wartet, bis die Umwandlung beginnt.')).toBeVisible();
  conversion = { state: 'running', percent: 1, seconds_left: null };
  await expect(dialog.getByText('1 % · Die Dauer wird berechnet.')).toBeVisible();
  conversion = { state: 'running', percent: 35, seconds_left: 230 };
  await expect(dialog.getByText('35 % · Noch etwa 4 Minuten.')).toBeVisible();
  await expect(dialog.getByRole('progressbar', { name: 'Umwandeln' })).toHaveJSProperty('value', 35);
  await expectAccessible(page);
  await shot(page, '97-video-restzeit');
  conversion = { state: 'paused', percent: 35, seconds_left: 4000 };
  await expect(dialog.getByText('35 % · Pause, ein kürzeres Video kommt zuerst dran.')).toBeVisible();
  conversion = { state: 'running', percent: 36, seconds_left: 4000 };
  await expect(dialog.getByText('36 % · Noch etwa 1 Std. 15 Min.')).toBeVisible();
  done = true;
  await expect(dialog.getByText(/^Wird umgewandelt/)).toBeHidden({ timeout: 30_000 });
  await expect(dialog.getByRole('progressbar')).toHaveCount(0);
});
