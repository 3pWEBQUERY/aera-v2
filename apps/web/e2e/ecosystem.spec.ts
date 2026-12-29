import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { once } from 'node:events';
import {
  expect,
  expectAccessible,
  newEmail,
  requestLink,
  linkFor,
  openFan,
  signIn,
  openArea,
  publishPage,
  send,
  setUpPayouts,
  shot,
  test,
} from './helpers';

test('veröffentlicht ein buchbares Media-Kit und widerruft einen Lesezugang', async ({ page, browser }) => {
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
  await page.getByLabel(/Besuche und aktive Mitglieder/).check();
  await page.getByLabel(/Gesponserter Beitrag/).check();
  await page.getByLabel(/Media-Kit auf der Creator-Seite/).check();
  await page.getByRole('button', { name: 'Media-Kit speichern' }).click();
  const kit = page.getByRole('link', { name: /Media-Kit ansehen/ });
  await expect(kit).toBeVisible();
  const embed = await page.getByLabel('Einbettungscode').inputValue();
  expect(embed).not.toContain('ov_ext_');
  const partner = await page.context().newPage();
  // Der Partner braucht eine echte lokale Adresse. Chromium blockiert bei simulierten
  // Seiten die Einbettung aus dem lokalen Netz (Local Network Access).
  const site = createServer((_req, res) => {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end('<!doctype html><html lang="de"><title>Partner</title><body>' + embed + '</body></html>');
  });
  site.listen(0, '127.0.0.1');
  await once(site, 'listening');
  partner.once('close', () => site.close());
  const address = site.address();
  if (!address || typeof address === 'string') throw Error('Testserver nicht verfügbar');
  await partner.goto('http://127.0.0.1:' + address.port + '/');
  const widget = partner.frameLocator('iframe');
  await expect(widget.getByText('Reiseberichte aus dem Tessin')).toBeVisible();
  await expect(widget.getByText('Gesponserter Beitrag')).toBeVisible();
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
  await expect(page.getByText(/Auf Ovateo gemessen/)).toBeVisible();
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
  await page.getByRole('button', { name: 'Merken @' + handle }).click();
  await page.reload();
  await page.getByText('Merkliste · 1').click();
  await expect(page.getByRole('link', { name: '@' + handle + ' ↗', exact: true })).toBeVisible();
  await page
    .getByRole('button', { name: 'Gemerkt @' + handle })
    .first()
    .click();
  await expect(page.getByText('Merkliste · 1')).toHaveCount(0);
  await page.getByRole('link', { name: '+ Vergleichen @' + handle }).click();
  const selection = page.locator('#vergleich');
  await expect(selection.getByText(/CHF\s*250/)).toBeVisible();
  await page.reload();
  await expect(selection.getByText(/Gesponserter Beitrag/)).toBeVisible();
  await expectAccessible(page);
  await selection.getByRole('link', { name: 'Entfernen @' + handle }).click();
  await expect(selection).toHaveCount(0);
  await page.getByRole('link', { name: 'Pakete', exact: true }).click();
  await expect(page).toHaveURL(/sponsoring.localhost:3100\/pakete/);
  await page.getByRole('searchbox').fill('@' + handle);
  await page.getByLabel('Höchstpreis').fill('249,99');
  await page.getByRole('button', { name: 'Pakete finden' }).click();
  await expect(page.getByText('Keine passenden Pakete')).toBeVisible();
  await page.getByLabel('Höchstpreis').fill('250');
  await page.getByRole('button', { name: 'Pakete finden' }).click();
  await expect(page.getByRole('heading', { name: 'Gesponserter Beitrag' })).toBeVisible();
  await expectAccessible(page);
  await shot(page, 'pakete', true);
  await page.getByRole('link', { name: '+ Zum Plan' }).click();
  await expect(page.getByRole('heading', { name: 'Kampagnenplan' })).toBeVisible();
  const campaign = page.url();
  await page.getByLabel('Gesamtbudget').fill('400,50');
  await page.getByLabel('Weitere Platzierungen').fill('2');
  await expect(page.getByText(/75.25 pro weiterer Platzierung/)).toBeVisible();
  await expect(page.getByRole('link', { name: /Briefing erstellen/ })).toHaveAttribute(
    'href',
    /waehrung=CHF/,
  );
  await expectAccessible(page);
  await shot(page, 'plan', true);
  await page.getByRole('button', { name: 'Budgets im Tab speichern' }).click();
  await page.reload();
  await expect(page.getByLabel('Gesamtbudget')).toHaveValue('400,50');
  expect(page.url()).toBe(campaign);
  await page.getByLabel('Gesamtbudget').fill('200');
  await expect(page.getByText(/50 über Budget/)).toBeVisible();
  const file = page.waitForEvent('download');
  await page.getByRole('button', { name: /Plan laden/ }).click();
  const snapshot = await file;
  expect(snapshot.suggestedFilename()).toBe('Ovateo-Kampagnenplan.txt');
  const exported = await readFile(await snapshot.path(), 'utf8');
  expect(exported).toContain('Gesponserter Beitrag');
  expect(exported).toContain(campaign);
  expect(exported.replace(campaign, '')).not.toMatch(/400[.,]50|CHF\s*200/);
  await page.getByRole('link', { name: /Entfernen Gesponserter/ }).click();
  await expect(page.getByText('Gesponserter Beitrag')).toHaveCount(0);
  await page.goto('/studio/erweiterungen?bereich=api');
  const buyer = await openFan(browser, page, '10.77.21.1');
  try {
    await signIn(buyer, newEmail());
    await buyer.waitForURL(({ pathname }) => !pathname.startsWith('/anmelden'));
    await buyer.goto(campaign);
    await expect(buyer.getByLabel('Gesamtbudget')).toBeEnabled();
    await expect(buyer.getByLabel('Gesamtbudget')).toHaveValue('');
    await buyer.getByRole('link', { name: /Briefing erstellen/ }).click();
    await expect(buyer.getByText(/CHF\s*250/).first()).toBeVisible();
    await expect(buyer.getByText(/Marke oder Unternehmen/).first()).toBeVisible();
  } finally {
    await buyer.context().close();
  }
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
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Schlüssel wechseln' }).click();
  await expect(field).toBeVisible();
  expect((await read()).status()).toBe(401);
  await page.getByRole('button', { name: 'Zugang testen' }).click();
  await expect(page.getByText('Verbindung bestätigt · @' + handle)).toBeVisible();
  await page.getByRole('button', { name: 'Schliessen', exact: true }).click();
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
  await page.goto('/studio/erweiterungen?bereich=sponsoring');
  await page.getByLabel(/Media-Kit auf der Creator-Seite/).uncheck();
  await page.getByRole('button', { name: 'Media-Kit speichern' }).click();
  await expect(page.getByLabel('Einbettungscode')).toHaveCount(0);
  await partner.reload();
  await expect(widget.getByText('Media-Kit derzeit nicht verfügbar.')).toBeVisible();
  await partner.close();
  await page.goto(campaign);
  await expect(page.getByText(/wird nicht mitgerechnet/)).toBeVisible();
  await expect(page.getByText(/CHF\s*250/)).toHaveCount(0);
  const { email } = await (await page.request.get('/v1/me')).json();
  await page.context().clearCookies();
  await page.goto('/sponsoring?sprache=de');
  await page
    .getByRole('link', { name: /Media-Kit erstellen/ })
    .first()
    .click();
  await requestLink(page, email);
  await page.goto(await linkFor(email, 2));
  await page.getByRole('button', { name: 'Mit Passkey bestätigen' }).click();
  await expect(page).toHaveURL(/studio\/erweiterungen\?bereich=sponsoring/);
  await expect(page.getByLabel('Kurzprofil für Marken')).toHaveValue('Reiseberichte aus dem Tessin');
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
  await expect(page.getByRole('search').getByLabel('Branche')).toHaveValue('gaming');
  await page.getByRole('link', { name: 'Filter zurücksetzen' }).click();
  await expect(page).not.toHaveURL(/branche=|q=Basel/);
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
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    /^(Creators for your brand|Looking for creators\?)$/,
  );
  await page.getByRole('link', { name: 'Create media kit' }).click();
  await expect(page).toHaveURL(/localhost:3100\/anmelden/);
});
