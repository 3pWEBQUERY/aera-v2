import { expect, expectAccessible, fillAddress, newHandle, newEmail, signIn, test } from './helpers';
import { create } from 'qrcode';
import type { Page } from '@playwright/test';
import { openShop, visitor } from './shop';

test('startet die Beauty-Vorlage mit Live Shopping und lässt die Seite im Entwurf', async ({ page }) => {
  test.setTimeout(90000);
  await signIn(page, newEmail());
  await expect(page).toHaveURL('/uebersicht');
  await page.goto('/start');
  await fillAddress(page, newHandle());
  await page.getByRole('button', { name: 'Weiter', exact: true }).click();
  await page.getByRole('radio', { name: 'Beauty', exact: true }).check();
  await page.getByLabel('Was möchtest du zuerst tun?').selectOption('stream');
  await page.getByRole('button', { name: 'Direkt zum Angebot' }).click();
  await expect(page.getByRole('heading', { name: 'Womit startest du?' })).toBeVisible();
  await page.getByRole('button', { name: /Überspringen|Später einrichten|Jetzt überspringen/ }).click();
  await expect(page.getByText('Deine Vorlage ist eingerichtet.')).toBeVisible();
  await expectAccessible(page);
});

// Die Mitte jedes Moduls im ausgelieferten PNG mit dem Link der Regie vergleichen.
// So fällt auch ein veralteter QR-Code auf, wenn das Overlay selbst sichtbar bleibt.
async function checkQr(obs: Page, handle: string) {
  const response = await obs.request.get('/v1/episodes/signal?handle=' + handle);
  expect(response.ok()).toBe(true);
  const url: string = (await response.json()).signal.url;
  const { modules } = create(url, { errorCorrectionLevel: 'M' });
  const rendered = await obs.getByAltText('QR-Code').evaluate(async (element, size) => {
    const img = element as HTMLImageElement;
    await img.decode();
    const canvas = document.createElement('canvas');
    const width = img.naturalWidth;
    canvas.width = canvas.height = width;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(img, 0, 0);
    const rgba = ctx.getImageData(0, 0, width, width).data;
    const center = (n: number) => Math.floor(((n + 4.5) * width) / (size + 8));
    return Array.from({ length: size * size }, (_, i) => {
      const offset = 4 * (center(Math.floor(i / size)) * width + center(i % size));
      return rgba[offset]! < 128 ? 1 : 0;
    });
  }, modules.size);
  expect(rendered).toEqual(Array.from(modules.data));
  return url;
}

test('verkauft eine Mitgliedschaft über die OBS-Einblendung und verlinkt die Aufzeichnung', async ({
  page,
  context,
}) => {
  test.setTimeout(150000);
  const { home, handle } = await openShop(page);
  await page.goto('/studio/serien');
  await expect(page.getByRole('link', { name: /Anleitung für OBS/ })).toHaveAttribute(
    'href',
    '/hilfe/artikel/live-shopping',
  );
  await page.getByText('Seitenvorlage anwenden').click();

  await page.getByRole('combobox', { name: 'Branche' }).selectOption({ label: 'Kochen' });
  await expect(page.getByText('Zitronenrisotto mit Salbei')).toBeVisible({ timeout: 6000 });

  await page.getByRole('combobox', { name: 'Ziel' }).selectOption('stream');
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Vorlage übernehmen' }).click();
  await expect(page.getByRole('button', { name: /Kochen.*Rezepte/ })).toHaveAttribute(
    'aria-pressed',
    'true',
    { timeout: 10000 },
  );
  await page.getByRole('button', { name: /Kochen.*Rezepte/ }).click();
  await page.getByLabel('Titel', { exact: true }).fill('Zitronenrisotto');
  await page.getByRole('button', { name: '+ Zutat' }).click();
  await page.getByLabel('Zutat', { exact: true }).fill('Reis');
  await page.getByLabel('Menge', { exact: true }).fill('180');
  await page.getByLabel('Einheit', { exact: true }).fill('g');
  await page.getByRole('button', { name: 'Frage hinzufügen' }).click();
  await page.getByLabel('Frage', { exact: true }).fill('Welches Topping?');
  await page.getByLabel('Antwort 1').fill('Salbei');
  await page.getByLabel('Antwort 2').fill('Petersilie');
  await page.getByRole('checkbox', { name: /Backstage/ }).check();
  await page.getByRole('checkbox', { name: 'Auf meiner öffentlichen Seite zeigen' }).check();
  await page.getByRole('button', { name: 'Veröffentlichen', exact: true }).click();
  await page.getByRole('button', { name: 'Einblendung testen' }).click();
  const preview = page.getByRole('dialog', { name: 'Einblendung testen' });
  await expect(preview.getByText('VORSCHAU', { exact: true })).toBeVisible();
  await expect(preview.getByAltText('QR-Code')).toBeVisible();
  await expect(preview.getByText(/CHF\s*8 \/ Monat/)).toBeVisible();
  const address = await preview.getByRole('link', { name: /Angebot prüfen/ }).getAttribute('href');
  expect(address).toMatch(/\/kaufen\/tier\.[\da-f-]+$/);
  const signal = await page.request.get('/v1/episodes/signal?handle=' + handle);
  expect(await signal.json()).toEqual({ signal: null });
  await expectAccessible(page);
  await preview.getByRole('button', { name: 'Schliessen' }).click();
  await page.getByRole('button', { name: 'Live-Regie starten' }).click();
  await page.getByLabel('Temporärer Rabatt').selectOption('20');
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Einblenden', exact: true }).click();
  const obs = await context.newPage();
  await obs.setViewportSize({ width: 960, height: 260 });
  await obs.goto('/stream-shop/' + handle);
  await expect(obs.getByAltText('QR-Code')).toBeVisible({ timeout: 15000 });
  await expect(obs.getByText('Backstage')).toBeVisible();
  await expect(obs.getByText(/6[.,]40.*danach.*8/)).toBeVisible();
  await expectAccessible(obs);
  const qr = await checkQr(obs, handle);
  expect(new URL(qr).origin).toBe(new URL(home).origin);
  expect(qr.split('?')[0]).toBe(address);
  expect(new URL(qr).pathname).toMatch(/^\/kaufen\/tier\./);
  expect(new URL(qr).searchParams.get('utm_source')).toBe('ovateo-live');
  const guest = await visitor(page);
  try {
    await guest.page.goto(qr);
    const join = guest.page.getByRole('dialog');
    await expect(join).toBeVisible();
    await join.getByLabel('E-Mail').fill(newEmail());
    await join.getByLabel('Ich bin mindestens 16 Jahre alt.').check();
    await join.getByLabel(/Ich möchte sofort Zugang/).check();
    const created = guest.page.waitForRequest(
      (r) => r.method() === 'POST' && r.url().endsWith('/v1/checkout'),
    );
    await join.getByRole('button', { name: 'Weiter zur Zahlung' }).click();
    expect((await created).postDataJSON().utm).toMatchObject(Object.fromEntries(new URL(qr).searchParams));
    await join.getByRole('button', { name: /CHF\s*6[.,]40 bezahlen/ }).click({ timeout: 9000 });
    await expect(join.getByRole('heading', { name: 'Willkommen!' })).toBeVisible({ timeout: 12000 });
  } finally {
    await guest.context.close();
  }
  const fan = await context.newPage();
  await fan.goto(home);
  await fan.getByRole('link', { name: /Zitronenrisotto/ }).click();
  await fan.getByLabel('Portionen').selectOption('4');
  await expect(fan.getByText('360 g')).toBeVisible();
  await fan.getByRole('checkbox', { name: 'Reis' }).check();
  await expect(fan.getByText('1 / 1')).toBeVisible();
  // Das Session-Cookie für localhost gehört im Test nicht zur öffentlichen Creator-Subdomain.
  await fan.getByRole('link', { name: /Anmelden und im Fan-Pass speichern/ }).click({ timeout: 9000 });
  await expect(fan.getByLabel('Private Notiz')).toBeVisible();
  await expect(fan.getByLabel('Portionen')).toHaveValue('4');
  await expect(fan.getByRole('checkbox', { name: 'Reis' })).toBeChecked();
  await fan.getByLabel('Private Notiz').fill('Salbei im Garten');
  await fan.getByLabel('Geplant für').fill('2028-04-10');
  await fan.getByRole('button', { name: 'Im Fan-Pass speichern' }).click();
  await expect(fan.getByText('Gespeichert', { exact: true })).toBeVisible();
  const pass = await context.newPage();
  await pass.goto('/fan-pass');
  await expect(pass.getByText('Salbei im Garten')).toBeVisible();
  await expectAccessible(pass);
  await pass.getByRole('button', { name: 'Erfolge' }).click();
  await expect(pass.getByRole('heading', { name: 'Abgeschlossene Folgen' })).toBeVisible();
  await pass.getByRole('button', { name: 'Mein Plan' }).click();
  await pass.getByRole('link', { name: 'Zitronenrisotto', exact: true }).click();
  await expect(pass.getByLabel('Private Notiz')).toHaveValue('Salbei im Garten');
  await pass.close();
  await expect(fan.getByRole('link', { name: /Backstage/ }).first()).toHaveAttribute(
    'href',
    /utm_source=ovateo-live/,
  );
  await expectAccessible(fan);
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Regie beenden' }).click();
  await expect(obs.getByAltText('QR-Code')).toHaveCount(0, { timeout: 12000 });
  await fan.reload();
  await expect(fan.getByRole('link', { name: /Backstage/ })).toHaveAttribute(
    'href',
    /utm_source=ovateo-replay/,
  );
  await expect(fan.getByRole('checkbox', { name: 'Reis' })).toBeChecked();
  await expect(fan.getByLabel('Private Notiz')).toHaveValue('Salbei im Garten');
  await expect(fan.getByLabel('Portionen')).toHaveValue('4');
  await expect(fan.getByRole('link', { name: /Backstage/ })).toContainText(/CHF\s*8 \/ Monat/);
  await expect(fan.getByText(/6[.,]40/)).toHaveCount(0);
  await expect(page.getByText(/Live · Backstage/)).toBeVisible();
  await expect(page.getByText(/1 Kauf · CHF\s*6[.,]40/)).toBeVisible();
  await page.getByRole('button', { name: 'Bearbeiten', exact: true }).click();
  await page.getByLabel(/Aufzeichnung · YouTube/).fill('https://youtu.be/example');
  await page.getByRole('button', { name: 'Veröffentlichen', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Bearbeiten', exact: true })).toBeVisible();
  await fan.reload();
  await expect(fan.getByRole('link', { name: /00:\d\d · Backstage/ })).toHaveAttribute(
    'href',
    /youtu\.be\/example\?t=\d+s/,
  );
});
