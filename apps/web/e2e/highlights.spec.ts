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
  await expect(page).toHaveURL('/studio/tarif');
  await expect(page.getByRole('link', { name: 'Highlights', exact: true })).toHaveCount(0);
  await givePlan(handle, 'pro');
  await page.goto('/studio/highlights');
  await expect(page.getByRole('meter', { name: 'Freie Minuten' })).toHaveAttribute(
    'aria-valuetext',
    'Noch 300 von 300 Minuten frei',
  );
  const renewal = new Date();
  renewal.setUTCDate(renewal.getUTCDate() + 20);
  const day = renewal.toLocaleDateString('de-CH', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Europe/Zurich',
  });
  await expect(page.getByText(`Am ${day} wieder voll`)).toBeVisible();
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
  await expect(page.getByText('Dein Video wird vorbereitet. Die Suche beginnt von selbst.')).toBeVisible();
  await shot(page, '131-highlights-laeuft');
  await expectAccessible(page);

  await page.getByRole('link', { name: /atelier/ }).click({ timeout: 240_000 });
  await expect(page).toHaveURL(/\/studio\/highlights\/[\w-]+$/);
  const clips = page.locator('.hl-clip');
  await expect(clips).toHaveCount(2);
  // Der Worker schneidet die Clips nacheinander. Für jeden Schnitt gilt dasselbe Zeitfenster.
  const videos = clips.locator('video');
  await expect(videos.first()).toBeAttached({ timeout: 60_000 });
  await expect(videos).toHaveCount(2, { timeout: 60_000 });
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
  await form
    .getByLabel('Text für den Beitrag')
    .fill(`${'Ein ganzer Morgen im Atelier, von Anfang an. '.repeat(20)}#atelier`);
  await expect(form.getByText(/^Der Ausschnitt bewegt sich mit der Person/)).toBeVisible();
  await form.getByText('Fester Ausschnitt').click();
  await form.getByLabel('Sichtbarer Teil').fill('20');
  await form.getByLabel('Zeile 1', { exact: true }).fill('Jeden Tag setze ich');
  await expectAccessible(page);
  await shot(page, '133-highlights-bearbeiten');
  await form.getByText('Ganzes Bild').click();
  await expect(form.getByLabel('Sichtbarer Teil')).toBeHidden();
  await form.getByRole('button', { name: 'Speichern' }).click();
  await expect(form).toBeHidden();
  await expect(page.getByText('Wird geschnitten …')).toBeVisible();
  await expect(videos).toHaveCount(2, { timeout: 60_000 });
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.duration || 0)).toBeCloseTo(12.5, 0);
  await shot(page, '134-highlights-ganzes-bild', true);

  // Ein langer Text macht seine Karte nicht höher, und die Knöpfe stehen überall gleich weit unten.
  const sizes = await clips.evaluateAll((cards) =>
    cards.map((card) => {
      const { bottom, height } = card.getBoundingClientRect();
      const actions = card.querySelector('.refer-actions')!.getBoundingClientRect();
      return [height, bottom - actions.bottom].map(Math.round);
    }),
  );
  expect(sizes[1]).toEqual(sizes[0]);
  const long = page.getByText('Ein ganzer Morgen im Atelier');
  await long.focus();
  await page.keyboard.press('End');
  await expect.poll(() => long.evaluate((text) => text.scrollTop)).toBeGreaterThan(0);
  await expectAccessible(page);

  const saved = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Herunterladen: Mein Morgen im Atelier' }).click();
  expect((await saved).suggestedFilename()).toMatch(/\.mp4$/);

  // Clips mit festem Ausschnitt lassen sich auf einmal umstellen.
  const follow = page.getByRole('button', { name: 'Ausschnitt der Person folgen lassen' });
  await expect(follow).toBeHidden();
  await page.getByRole('button', { name: 'Der beste Rat meiner Lehrerin bearbeiten' }).click();
  await form.getByText('Fester Ausschnitt').click();
  await form.getByRole('button', { name: 'Speichern' }).click();
  await expect(form).toBeHidden();
  await expect(follow).toBeVisible({ timeout: 60_000 });
  await shot(page, '135-highlights-folgen');
  await follow.click();
  await expect(page.getByText('Es kostet dich keine Minuten.')).toBeVisible();
  await expect(follow).toBeHidden();
  await expect(videos).toHaveCount(2, { timeout: 60_000 });

  await page.getByRole('button', { name: 'Der beste Rat meiner Lehrerin löschen' }).click();
  await page.getByRole('button', { name: 'Clip löschen' }).click();
  await expect(clips).toHaveCount(1);
  await page.getByRole('button', { name: 'Erstellen', exact: true }).click();
  await expect(page.getByRole('button', { name: /^Beitrag / })).toHaveCount(0);
  await page.getByRole('button', { name: /^Highlight / }).click();
  const custom = page.getByRole('dialog', { name: 'Highlight erstellen' });
  await expectFullScreen(custom);
  await custom.getByLabel('Titel', { exact: true }).fill('Eigener Ausschnitt');
  await custom.getByLabel('Beginn im Video').fill('0:03');
  await custom.getByLabel('Ende im Video').fill('0:09');
  await custom.getByRole('button', { name: 'Highlight erstellen' }).click();
  await expect(custom).toBeHidden();
  await expect(clips).toHaveCount(2);
  await expect(clips.getByRole('heading', { name: 'Eigener Ausschnitt' })).toBeVisible();
  await expect(videos).toHaveCount(2, { timeout: 60_000 });
  await page.goto('/studio/highlights');
  await expect(page.getByRole('meter', { name: 'Freie Minuten' })).toHaveAttribute(
    'aria-valuetext',
    'Noch 298 von 300 Minuten frei',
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

test('lädt ein Video auch dann fertig hoch, wenn Speicher und Server zwischendurch fehlen', async ({
  page,
}) => {
  const handle = await openArea(page);
  await givePlan(handle, 'pro');
  await page.goto('/studio/highlights');
  // Nichts davon erreicht den Server: Umzuwandeln gibt es hier nichts, und die anderen Tests brauchen den Worker.
  const headers = { 'access-control-allow-origin': '*' };
  const failOnce = async (url: string | RegExp, method: string, status: number, json: object = {}) => {
    const seen = { count: 0 };
    await page.route(url, (route) => {
      if (route.request().method() !== method) return route.fallback();
      return route.fulfill(seen.count++ ? { headers, json } : { status, headers, body: 'weg' });
    });
    return seen;
  };
  const media = { id: '00000000-0000-7000-8000-000000000000', status: 'processing', duration_ms: 62_000 };
  const seen = [
    await failOnce(/\/uploads\//, 'PUT', 400),
    await failOnce('**/v1/media/*/complete', 'POST', 502, media),
    await failOnce('**/v1/creators/me/highlights', 'POST', 500),
  ];
  await page.locator('input[type=file][accept*="video"]').setInputFiles(film('unterbruch.mp4', 2));
  await expect(page.getByText('Die Suche läuft. Du kannst die Seite verlassen.')).toBeVisible();
  expect(seen.map(({ count }) => count)).toEqual([2, 2, 2]);
});
