import { expect, expectAccessible, openArea, publishPage, send, setUpPayouts, test } from './helpers';

test('veröffentlicht ein buchbares Media-Kit und widerruft einen Lesezugang', async ({ page }) => {
  test.setTimeout(180000);
  const handle = await openArea(page);
  await publishPage(page);
  await setUpPayouts(page);
  await send(page, 'PATCH', '/creators/me/features/inbox', { enabled: true });
  await page.goto('/studio/erweiterungen');
  await page.getByLabel('Abschlüsse pro Folge').fill('25');
  await page.getByRole('button', { name: 'Ziel speichern' }).click();
  await expect(page.getByText('Gespeichert', { exact: true })).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Sponsoring', exact: true }).click();
  await page.getByRole('link', { name: 'Paket erstellen' }).click();
  await expect(page.getByLabel('Frage 1', { exact: true })).toHaveValue('Marke oder Unternehmen');
  await page.getByLabel('Preis', { exact: true }).fill('250');
  await page.getByRole('button', { name: 'Speichern' }).click();
  await page.getByLabel('Kurzprofil für Marken').fill('Reiseberichte aus dem Tessin');
  await page.getByLabel(/Anzahl Follower/).check();
  await page.getByLabel(/Gesponserter Beitrag/).check();
  await page.getByLabel(/Media-Kit auf der Creator-Seite/).check();
  await page.getByRole('button', { name: 'Media-Kit speichern' }).click();
  const kit = page.getByRole('link', { name: /Media-Kit ansehen/ });
  await expect(kit).toBeVisible();
  await expectAccessible(page);
  await page.getByLabel('Name des Sponsors').fill('Studio Lago');
  const marked = page.waitForResponse(
    (res) => res.url().endsWith('/v1/ecosystem/disclosure') && res.request().method() === 'PUT',
  );
  await page.getByRole('button', { name: 'Kennzeichnung speichern' }).click();
  expect((await marked).ok()).toBe(true);
  await kit.click();
  await expect(page.getByText('Reiseberichte aus dem Tessin')).toBeVisible();
  await expect(page.getByText(/CHF\s*250/)).toBeVisible();
  await expect(page.getByRole('link', { name: /Briefing erstellen/ })).toHaveAttribute(
    'href',
    new RegExp('/anfragen/neu/' + handle + '/'),
  );
  await expectAccessible(page);
  await page.goto('/c/' + handle + '/beitrag/hallo');
  await expect(page.getByText('Anzeige · Studio Lago', { exact: true }).first()).toBeVisible();
  await page.goto('/c/' + handle);
  await expect(page.getByRole('link', { name: /Media-Kit & Kooperationen/ })).toBeVisible();
  await page.goto('/sponsoring');
  await page.getByRole('searchbox').fill(handle);
  await page.getByRole('button', { name: 'Suchen' }).click();
  await expect(page.getByRole('link', { name: /Reiseberichte aus dem Tessin/ })).toBeVisible();
  await page.goto('/studio/erweiterungen?bereich=api');
  const download = page.getByRole('link', { name: /Erweiterung herunterladen/ });
  const sample = await page.request.get((await download.getAttribute('href'))!);
  expect(sample.ok()).toBe(true);
  expect(await sample.text()).toContain('OVATEO_KEY');
  await page.getByLabel('Name der Anwendung').fill('Studio Test');
  await page.getByLabel('Name, Handle und Link').check();
  await page.getByRole('button', { name: 'Schlüssel erstellen' }).click();
  const field = page.getByLabel('Einmaliger Schlüssel');
  await expect(field).toBeVisible();
  const token = await field.inputValue();
  const read = () =>
    page.request.get('/v1/extensions/feed', { headers: { authorization: 'Bearer ' + token } });
  expect(await (await read()).json()).toEqual({ version: 1, profile: expect.objectContaining({ handle }) });
  await page.getByRole('button', { name: 'Schliessen', exact: true }).click();
  await expect(field).toHaveCount(0);
  await expectAccessible(page);
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Widerrufen' }).click();
  await expect(page.getByText('Noch keine Zugänge erstellt.')).toBeVisible();
  expect((await read()).status()).toBe(401);
});
