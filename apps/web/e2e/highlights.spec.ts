import {
  clickUntil,
  expect,
  expectAccessible,
  expectFullScreen,
  film,
  givePlan,
  openArea,
  shot,
  test,
} from './helpers';

test('macht aus einem langen Video Clips, die sich ändern und herunterladen lassen', async ({ page }) => {
  test.setTimeout(360_000);
  const handle = await openArea(page);
  await page.goto('/studio/highlights');
  await expect(page.getByRole('heading', { name: 'Aus einem langen Video bis zu zehn Clips' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Tarife ansehen' })).toHaveAttribute('href', '/studio/tarif');
  await expectAccessible(page);
  await shot(page, '130-highlights-ohne-tarif', true);

  await givePlan(handle, 'pro');
  await page.reload();
  await expect(page.getByRole('meter', { name: 'Freie Minuten' })).toHaveAttribute(
    'aria-valuetext',
    'Noch 300 von 300 Minuten diesen Monat',
  );
  await expectAccessible(page);
  await shot(page, '130-highlights-minuten', true);
  const pick = page.getByRole('dialog', { name: 'Video wählen' });
  await clickUntil(page.getByRole('button', { name: 'Video wählen' }), () =>
    expect(pick).toBeVisible({ timeout: 500 }),
  );
  await expect(pick.getByText(/^Du hast noch kein Video/)).toBeVisible();
  await page.keyboard.press('Escape');

  const upload = page.locator('input[type=file][accept*="video"]');
  await upload.setInputFiles(film('kurz.mp4', 3));
  await expect(page.getByText('Das Video muss mindestens eine Minute dauern.')).toBeVisible();
  await upload.setInputFiles(film('atelier.mp4', 62));
  // Die Suche beginnt von selbst, sobald das Video umgewandelt ist.
  await expect(page.getByText('Dein Video wird umgewandelt, danach beginnt die Suche.')).toBeVisible();
  await shot(page, '131-highlights-laeuft');
  await expectAccessible(page);

  await page.getByRole('link', { name: /atelier/ }).click({ timeout: 240_000 });
  await expect(page).toHaveURL(/\/studio\/highlights\/[\w-]+$/);
  const clips = page.locator('.hl-clip');
  await expect(clips).toHaveCount(2);
  await expect(page.locator('.hl-clip video')).toHaveCount(2, { timeout: 60_000 });
  const video = clips.first().locator('video');
  await expect
    .poll(() => video.evaluate((v: HTMLVideoElement) => [v.videoWidth, v.videoHeight]))
    .toEqual([1080, 1920]);
  await expectAccessible(page);
  await shot(page, '132-highlights-clips', true);

  await page.getByRole('button', { name: 'Warum ich jeden Morgen zeichne bearbeiten' }).click();
  const form = page.getByRole('dialog', { name: 'Clip bearbeiten' });
  await expectFullScreen(form);
  await form.getByLabel('Ende im Video').fill('0:02');
  await form.getByRole('button', { name: 'Speichern' }).click();
  await expect(form.getByText('Ein Clip dauert mindestens 5 und höchstens 90 Sekunden.')).toBeVisible();
  await expect(form.getByLabel('Beginn im Video')).toBeFocused();
  await form.getByLabel('Ende im Video').fill('0:12.5');
  await form.getByLabel('Titel', { exact: true }).fill('Mein Morgen im Atelier');
  await form.getByLabel('Sichtbarer Teil').fill('20');
  await form.getByLabel('Zeile 1', { exact: true }).fill('Jeden Tag setze ich');
  await expectAccessible(page);
  await shot(page, '133-highlights-bearbeiten');
  await form.getByText('Ganzes Bild').click();
  await expect(form.getByLabel('Sichtbarer Teil')).toBeHidden();
  await form.getByRole('button', { name: 'Speichern' }).click();
  await expect(form).toBeHidden();
  await expect(page.getByText('Wird geschnitten …')).toBeVisible();
  await expect(page.locator('.hl-clip video')).toHaveCount(2, { timeout: 60_000 });
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.duration || 0)).toBeCloseTo(12.5, 0);
  await shot(page, '134-highlights-ganzes-bild', true);

  const saved = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Herunterladen: Mein Morgen im Atelier' }).click();
  expect((await saved).suggestedFilename()).toMatch(/\.mp4$/);

  await page.getByRole('button', { name: 'Der beste Rat meiner Lehrerin löschen' }).click();
  await page.getByRole('button', { name: 'Clip löschen' }).click();
  await expect(clips).toHaveCount(1);
  await page.goto('/studio/highlights');
  await expect(page.getByRole('meter', { name: 'Freie Minuten' })).toHaveAttribute(
    'aria-valuetext',
    'Noch 298 von 300 Minuten diesen Monat',
  );
  // Dasselbe Video steht jetzt zur Auswahl.
  await clickUntil(page.getByRole('button', { name: 'Video wählen' }), () =>
    expect(pick).toBeVisible({ timeout: 500 }),
  );
  await expect(pick.getByRole('radio', { name: /atelier/ })).toBeVisible();
  await expectAccessible(page);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'atelier löschen' }).click();
  await page.getByRole('button', { name: 'Highlights löschen' }).click();
  await expect(page.getByRole('link', { name: /atelier/ })).toHaveCount(0);
});
