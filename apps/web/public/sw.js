/* Service Worker der Web-App (F-8). Er zeigt Mitteilungen und ohne Verbindung eine eigene Seite. */
const CACHE = 'aera-1';
const OFFLINE = '/offline';
/* Leseliste: Die Seiten legt lib/reading-list.ts ab. Ihre Adressen stehen auch in lib/paths.ts. */
const READING = { cacheName: 'leseliste', ignoreVary: true };
const LIST = '/leseliste/offline';
/** Ob der Zugang noch gilt, lässt sich ohne Verbindung nicht prüfen. Nach dieser Zeit verschwindet alles. */
const KEEP_MS = 30 * 86_400_000;

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(caches.open(CACHE).then((cache) => cache.add(new Request(OFFLINE, { cache: 'reload' }))));
});
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const old = (await caches.keys()).filter((name) => /^aera-\d+$/.test(name) && name !== CACHE);
      await Promise.all(old.map((name) => caches.delete(name)));
      // Der Browser fragt den Server schon, während der Service Worker startet.
      await self.registration.navigationPreload?.enable();
      await self.clients.claim();
    })(),
  );
});

/** Gemerkter Beitrag, sonst die ganze Liste. Ohne Leseliste ergibt sich nichts. */
async function fromReadingList(url) {
  const list = await caches.match(LIST, READING);
  if (!list) return;
  if (Date.now() - Date.parse(list.headers.get('date')) > KEEP_MS) {
    await caches.delete(READING.cacheName);
    return;
  }
  return (await caches.match(url, READING)) ?? list;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.destination === 'image' && new URL(request.referrer || self.origin).pathname.startsWith(LIST)) {
    event.respondWith(
      fetch(request).catch(async () => (await caches.match(request.url, READING)) ?? Response.error()),
    );
    return;
  }
  if (request.mode !== 'navigate') return;
  event.respondWith(
    (async () => {
      try {
        return (await event.preloadResponse) || (await fetch(request));
      } catch {
        return (await fromReadingList(request.url)) ?? (await caches.match(OFFLINE)) ?? Response.error();
      }
    })(),
  );
});

self.addEventListener('push', (event) => {
  const { title, body, path, tag } = event.data.json();
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      tag,
      renotify: true,
      icon: '/app/icon-192.png',
      badge: '/app/badge-96.png',
      data: { path },
    }),
  );
});
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const { href } = new URL(event.notification.data.path, self.location.origin);
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window' });
      // Ein anderes Fenster umzuleiten, könnte eine angefangene Eingabe kosten.
      const open = windows.find((client) => client.url === href);
      await (open ? open.focus() : self.clients.openWindow(href));
    })(),
  );
});
