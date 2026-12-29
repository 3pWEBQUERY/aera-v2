import { expect, openArea, send, test } from './helpers';

test('behält die Schliesswarnung während des Versands und stellt die letzte Eingabe nach einem Abbruch wieder her', async ({
  page,
}) => {
  await openArea(page);
  const path = '**/v1/creators/me';
  const bio = page.getByRole('textbox', { name: 'Kurzbeschreibung' });
  let release!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const request = page.waitForRequest((r) => r.method() === 'PATCH' && r.url().endsWith('/v1/creators/me'));
  await page.route(path, async (route) => {
    if (route.request().method() !== 'PATCH') return route.fallback();
    await held;
    await route.abort();
  });
  await bio.fill('Ein erster Stand');
  await request;
  try {
    expect(
      await page.evaluate(() => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }))),
    ).toBe(true);
    await bio.fill('Der letzte Stand');
  } finally {
    release();
  }
  await expect(page.locator('.save-note')).toHaveText('Nicht gespeichert');
  await page.unroute(path);
  page.once('dialog', (dialog) => dialog.accept());
  await page.reload();
  const recovery = page.getByRole('dialog', { name: 'Lokale Änderungen wiederherstellen?' });
  await expect(recovery).toBeVisible();
  await expect(bio).not.toHaveValue('Der letzte Stand');
  await recovery.getByRole('button', { name: 'Wiederherstellen' }).click();
  await expect(bio).toHaveValue('Der letzte Stand');
  await page.reload();
  await expect(bio).toHaveValue('Der letzte Stand');
  await expect(recovery).toHaveCount(0);
});

test('behält bei einem Versionskonflikt die neuere Startseite und bietet die lokale Kopie zum Download an', async ({
  page,
}) => {
  await openArea(page);
  await send(page, 'PATCH', '/pages/home', { seo_title: 'Anderes Fenster' });
  await page.getByRole('button', { name: 'Text schreiben' }).click();
  await page.getByRole('textbox', { name: 'Text zu «Über mich»' }).fill('Lokal geschrieben');
  const conflict = page.getByRole('dialog', { name: 'Auf dem Server gibt es einen anderen Stand' });
  await expect(conflict).toBeVisible();
  await expect(conflict.getByRole('button', { name: 'Wiederherstellen' })).toHaveCount(0);
  await expect(conflict.getByRole('button', { name: 'Herunterladen' })).toBeVisible();
  await conflict.getByRole('button', { name: 'Verwerfen' }).click();
  await expect(conflict).toHaveCount(0);
  const server = await (await page.request.get('/v1/pages/home')).json();
  expect(server.seo_title).toBe('Anderes Fenster');
  expect(JSON.stringify(server.sections)).not.toContain('Lokal geschrieben');
});
