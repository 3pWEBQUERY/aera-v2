/* Service Worker der Web-App (F-8). Er zeigt Mitteilungen und ohne Verbindung eine eigene Seite. */
const CACHE = 'aera-1';
const OFFLINE = '/offline';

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

self.addEventListener('fetch', (event) => {
  if (event.request.mode !== 'navigate') return;
  event.respondWith(
    (async () => {
      try {
        return (await event.preloadResponse) || (await fetch(event.request));
      } catch {
        return (await caches.match(OFFLINE)) ?? Response.error();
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
