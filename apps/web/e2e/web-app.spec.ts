import type { Page } from '@playwright/test';
import {
  clickUntil,
  expect,
  expectAccessible,
  newEmail,
  openArea,
  PHOTO,
  publishPage,
  shot,
  signIn,
  test,
} from './helpers';

test.use({ serviceWorkers: 'allow' });

/** Der echte Dienst des Browsers ist hier nicht erreichbar. */
const fakePush = (page: Page) =>
  page.addInitScript(() => {
    const fake = {
      toJSON: () => ({
        endpoint: `https://fcm.googleapis.com/fcm/send/${localStorage.getItem('test-geraet')}`,
        keys: { p256dh: 'A'.repeat(87), auth: 'A'.repeat(22) },
      }),
      unsubscribe: async () => {
        localStorage.removeItem('test-geraet');
        return true;
      },
    } as unknown as PushSubscription;
    PushManager.prototype.subscribe = async () => {
      localStorage.setItem('test-geraet', crypto.randomUUID());
      return fake;
    };
    PushManager.prototype.getSubscription = async () => (localStorage.getItem('test-geraet') ? fake : null);
    Object.defineProperty(Notification, 'permission', { get: () => 'granted' });
    Notification.requestPermission = async () => 'granted';
  });

test('schaltet Mitteilungen auf dem Gerät ein und aus', async ({ page }) => {
  await fakePush(page);
  await signIn(page, newEmail());
  await expect(page).toHaveURL('/uebersicht');
  await page.goto('/konto/benachrichtigungen');
  const toggle = page.getByRole('switch', { name: 'Mitteilungen auf diesem Gerät' });
  await expect(toggle).toBeEnabled();
  await expectAccessible(page);
  const saved = page.waitForResponse((r) => r.url().endsWith('/me/push-subscription'));
  await toggle.click();
  expect((await saved).status()).toBe(204);
  await expect(page.getByText('erscheinen auch, wenn Ovateo geschlossen ist')).toBeVisible();
  await shot(page, '95-mitteilungen');
  await page.reload();
  await expect(toggle).toBeChecked();
  await toggle.click();
  await expect(page.getByText('Erfahre sofort von neuen Beiträgen')).toBeVisible();
});

test('zeigt eine Mitteilung und ohne Verbindung eine eigene Seite', async ({ page, context, baseURL }) => {
  await context.grantPermissions(['notifications'], { origin: baseURL });
  await signIn(page, newEmail());
  await expect(page).toHaveURL('/uebersicht');
  const cdp = await context.newCDPSession(page);
  const registered = new Promise<string>((resolve) =>
    cdp.on('ServiceWorker.workerRegistrationUpdated', ({ registrations }) => {
      if (registrations[0]) resolve(registrations[0].registrationId);
    }),
  );
  await cdp.send('ServiceWorker.enable');
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  // Chromium ohne Oberfläche führt keine Liste der Mitteilungen, darum zählt, was der Service Worker anzeigen lässt.
  interface Shown {
    shown: object[];
    registration: ServiceWorkerRegistration;
  }
  const worker = context.serviceWorkers()[0]!;
  await worker.evaluate(() => {
    const scope = self as unknown as Shown;
    scope.shown = [];
    const show = scope.registration.showNotification.bind(scope.registration);
    scope.registration.showNotification = (title, options) => {
      const { body, tag, data } = options!;
      scope.shown.push({ title, body, path: data.path, tag });
      return show(title, options);
    };
  });
  const text = { title: 'Mira Vale', body: 'Nachtfahrt', path: '/c/mira/beitrag/nachtfahrt', tag: 'post-1' };
  await cdp.send('ServiceWorker.deliverPushMessage', {
    origin: baseURL!,
    registrationId: await registered,
    data: JSON.stringify(text),
  });
  await expect.poll(() => worker.evaluate(() => (self as unknown as Shown).shown)).toEqual([text]);

  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await context.setOffline(true);
  await page.goto('/bibliothek');
  await expect(page.getByRole('heading', { name: 'Keine Verbindung' })).toBeVisible();
  await expectAccessible(page);
  await context.setOffline(false);
  await page.getByRole('link', { name: 'Noch einmal versuchen' }).click();
  await expect(page).toHaveURL('/uebersicht');
});

test('lässt sich installieren und bleibt dann auf der Hauptdomain', async ({ page, browser, baseURL }) => {
  test.setTimeout(90_000);
  const handle = await openArea(page);
  await publishPage(page);
  const app = await (await browser.newContext({ baseURL, viewport: page.viewportSize() })).newPage();
  // So meldet sich die installierte App.
  await app.addInitScript(() => {
    const original = window.matchMedia.bind(window);
    window.matchMedia = (query) =>
      query === '(display-mode: standalone)' ? original('all') : original(query);
  });
  await signIn(app, newEmail());
  await expect(app).toHaveURL('/uebersicht');
  const manifest = await app.locator('link[rel=manifest]').getAttribute('href');
  const response = await app.request.get(manifest!);
  expect(response.headers()['content-type']).toContain('application/manifest+json');
  const { icons, start_url } = await response.json();
  expect(start_url).toBe('/uebersicht');
  for (const { src } of icons) expect((await app.request.get(src)).ok(), src).toBe(true);

  await app.goto(`/entdecken?suche=${handle}`);
  await app.goto(`/c/${handle}`);
  await app.getByRole('link', { name: /hallo/i }).first().click();
  await expect(app).toHaveURL(new RegExp(`^${baseURL}/c/${handle}/beitrag/`));
  // Auf der eigenen Adresse des Creators ist sie nicht dabei.
  await app.goto(new URL(`http://${handle}.${new URL(baseURL!).host}`).href);
  await expect(app.locator('link[rel=manifest]')).toHaveCount(0);
  await app.context().close();
});

test('hält die Leseliste auch ohne Verbindung bereit', async ({ page, browser, baseURL }) => {
  test.setTimeout(80_000);
  const handle = await openArea(page);
  await publishPage(page);
  const dialog = page.getByRole('dialog');
  await page.goto('/studio');
  await page.getByRole('button', { name: 'Erstellen', exact: true }).click();
  await page.getByRole('button', { name: /^Beitrag Text, Bilder/ }).click();
  await dialog.getByRole('textbox', { name: 'Titel' }).fill('Nachtfahrt');
  await dialog.getByTestId('post-file').setInputFiles(PHOTO);
  await expect(dialog.locator('img').first()).toBeVisible();
  await dialog.getByText('Alle', { exact: true }).click();
  await dialog.getByRole('button', { name: 'Veröffentlichen' }).click();
  await expect(dialog).toBeHidden();

  const context = await browser.newContext({ locale: 'de-CH', baseURL, viewport: page.viewportSize() });
  const fan = await context.newPage();
  await signIn(fan, newEmail());
  await expect(fan).toHaveURL('/uebersicht');
  await fan.goto('/leseliste');
  await expect(fan.getByText('Merk dir Beiträge für später')).toBeVisible();
  await expectAccessible(fan);
  for (const slug of ['hallo', 'nachtfahrt']) {
    await fan.goto(`/c/${handle}/beitrag/${slug}`);
    const drop = fan.getByRole('button', { name: 'Von der Leseliste nehmen' });
    await clickUntil(fan.getByRole('button', { name: 'Auf die Leseliste' }), () =>
      expect(drop).toBeVisible({ timeout: 2000 }),
    );
  }
  await shot(fan, '96-beitrag-merken', true);
  await fan.getByRole('link', { name: 'Leseliste ansehen' }).click();
  await expect(fan.getByRole('listitem').filter({ hasText: 'Nachtfahrt' })).toBeVisible();
  await expect(fan.getByText('sind auf diesem Gerät gespeichert')).toBeVisible();
  await expectAccessible(fan);
  await shot(fan, '97-leseliste');

  await context.setOffline(true);
  await fan.goto('/bibliothek');
  await expect(fan.getByText('Diese Beiträge aus deiner Leseliste')).toBeVisible();
  await expectAccessible(fan);
  await shot(fan, '98-ohne-verbindung');
  await fan.getByRole('link', { name: /Nachtfahrt/ }).click();
  await expect(fan.getByRole('heading', { name: 'Nachtfahrt' })).toBeVisible();
  const picture = fan.locator('main img');
  await expect.poll(() => picture.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  await expectAccessible(fan);
  await shot(fan, '99-beitrag-ohne-verbindung');
  await fan.getByRole('link', { name: 'Zur Leseliste' }).click();
  await fan.getByRole('link', { name: /Hallo/ }).click();
  await expect(fan.getByText('Hallo zusammen')).toBeVisible();
  await context.setOffline(false);

  // Was von der Liste geht, verschwindet auch vom Gerät, und nach dem Abmelden bleibt nichts.
  const stored = () =>
    fan.evaluate(async () =>
      (await caches.has('leseliste')) ? (await (await caches.open('leseliste')).keys()).length : 0,
    );
  await fan.goto('/leseliste');
  expect(await stored()).toBe(4);
  await fan.getByRole('button', { name: '«Nachtfahrt» von der Leseliste nehmen' }).click();
  await expect(fan.getByRole('listitem').filter({ hasText: 'Nachtfahrt' })).toBeHidden();
  await expect.poll(stored).toBe(2);
  await context.clearCookies();
  await fan.goto('/entdecken');
  await expect.poll(stored).toBe(0);
  await context.close();
});
