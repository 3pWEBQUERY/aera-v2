import type { Page } from '@playwright/test';
import { expect, expectAccessible, newEmail, openArea, publishPage, shot, signIn, test } from './helpers';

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
  await expect(page.getByText('erscheinen auch, wenn aera geschlossen ist')).toBeVisible();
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
