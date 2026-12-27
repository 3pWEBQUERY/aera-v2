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
  expect(new URL(page.url()).hostname).toBe('sponsoring.localhost');
  expect(new URL(page.url()).pathname).toBe('/kit/' + handle);
  const pdf = page.waitForEvent('download');
  await page.getByRole('link', { name: /Media-Kit als PDF/ }).click();
  expect((await pdf).suggestedFilename()).toBe('Ovateo-Media-Kit.pdf');
  await page.goto('/sponsoring?creator=' + handle);
  expect(new URL(page.url()).pathname).toBe('/kit/' + handle);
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
  await page.getByRole('link', { name: '+ Vergleichen @' + handle }).click();
  const selection = page.locator('#vergleich');
  await expect(selection.getByText(/CHF\s*250/)).toBeVisible();
  await page.reload();
  await expect(selection.getByText(/Gesponserter Beitrag/)).toBeVisible();
  await expectAccessible(page);
  await selection.getByRole('link', { name: 'Entfernen @' + handle }).click();
  await expect(selection).toHaveCount(0);
  await page.goto('/studio/erweiterungen?bereich=api');
  const checker = page.getByRole('link', { name: /Prüfprogramm herunterladen/ });
  const check = await page.request.get((await checker.getAttribute('href'))!);
  expect(check.ok()).toBe(true);
  expect(await check.text()).toContain('OVATEO_KEY');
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
  await page.getByRole('button', { name: 'Zugang testen' }).click();
  await expect(page.getByText('Verbindung bestätigt · @' + handle)).toBeVisible();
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
  await page.getByLabel('Name der Anwendung').fill('Partnerdaten');
  await page.getByLabel('Öffentliches Media-Kit und buchbare Pakete').check();
  await page.getByRole('button', { name: 'Schlüssel erstellen' }).click();
  await page.getByRole('button', { name: 'Zugang testen' }).click();
  await expect(page.getByText(/Verbindung bestätigt .*1 Paket/)).toBeVisible();
  const response = await page.request.get('/v1/extensions/feed', {
    headers: { authorization: 'Bearer ' + (await field.inputValue()) },
  });
  expect(await response.json()).toMatchObject({
    sponsoring: { packages: [{ title: 'Gesponserter Beitrag' }] },
  });
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Widerrufen' }).click();
  await expect(field).toHaveCount(0);
});

test('Sponsoring-Subdomain behält Filter und ein optional im Tab gespeichertes Briefing', async ({
  page,
}) => {
  await page.goto('/sponsoring?q=Basel&branche=gaming');
  expect(new URL(page.url()).hostname).toBe('sponsoring.localhost');
  const origin = new URL(page.url()).origin;
  await page.goto(origin + '/robots.txt');
  await expect(page.locator('body')).toContainText('Sitemap: ' + origin + '/sitemap.xml');
  const map = await page.goto(origin + '/sitemap.xml');
  expect(await map!.text()).toContain('<loc>' + origin + '/</loc>');
  await page.goto('/sponsoring?q=Basel&branche=gaming');
  await expect(page.getByRole('searchbox')).toHaveValue('Basel');
  await expect(page.getByLabel('Branche')).toHaveValue('gaming');
  await page.getByRole('link', { name: 'Filter zurücksetzen' }).click();
  await expect(page.getByRole('searchbox')).toHaveValue('');
  await page.locator('#briefing summary').click();
  const field = page.getByLabel('Marke oder Produkt');
  await field.fill('Lokale Testmarke');
  await page.getByLabel('Ziel der Kampagne').fill('Kampagne im Mai');
  await page.getByRole('button', { name: 'Im Tab speichern' }).click();
  await expect(page.getByText('In diesem Tab gespeichert.')).toBeVisible();
  await expectAccessible(page);
  await page.reload();
  await page.locator('#briefing summary').click();
  await expect(field).toHaveValue('Lokale Testmarke');
  expect(page.url()).not.toContain('Testmarke');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: /Als Text laden/ }).click();
  expect((await download).suggestedFilename()).toBe('Ovateo-Briefing.txt');
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Löschen', exact: true }).click();
  await expect(field).toHaveValue('');
  await page.getByRole('link', { name: 'English' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Creators for your brand');
  await page.getByRole('link', { name: 'Create media kit' }).click();
  await expect(page).toHaveURL(/localhost:3100\/anmelden/);
});
