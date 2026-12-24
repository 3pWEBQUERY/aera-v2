import { api, ApiError } from './api';
import { OFFLINE_LIST, offlinePost } from './paths';
import type { ReadingItem } from './types';

/** Name des Speichers, den auch public/sw.js liest. */
const CACHE = 'leseliste';
/** Merkt sich, wem die Liste auf diesem Gerät gehört. */
const OWNER = 'leseliste';

/** Entfernt die gespeicherten Beiträge, etwa nach dem Abmelden. */
export async function forgetReadingList() {
  localStorage.removeItem(OWNER);
  if ('caches' in window) await caches.delete(CACHE);
}

async function fetchPage(path: string) {
  const response = await fetch(path);
  if (!response.ok) throw new ApiError(response.status, 'internal_error');
  return response;
}
const images = (html: string) =>
  [...new DOMParser().parseFromString(html, 'text/html').images].flatMap(
    (image) => image.getAttribute('src') ?? [],
  );

async function load(): Promise<boolean | null> {
  // Den Service Worker gibt es nur auf der Hauptdomain. Ohne ihn zeigt später niemand die gespeicherten Seiten.
  if (!('serviceWorker' in navigator) || !(await navigator.serviceWorker.getRegistration('/'))) return null;
  const { items } = await api<{ items: ReadingItem[] }>('GET', '/library/reading-list');
  if (!items.length) {
    await caches.delete(CACHE);
    return true;
  }
  const cache = await caches.open(CACHE);
  const wanted = new Set([OFFLINE_LIST]);
  let complete = true;
  for (const item of items) {
    const path = offlinePost(item);
    try {
      const known = await cache.match(path, { ignoreVary: true });
      const page = known ?? (await fetchPage(path));
      const pictures = images(await page.clone().text());
      for (const picture of pictures) {
        if (!(await cache.match(picture, { ignoreVary: true })))
          await cache.put(picture, await fetchPage(picture));
      }
      // Zuletzt, damit eine gespeicherte Seite immer auch ihre Bilder hat.
      if (!known) await cache.put(path, page);
      for (const used of [path, ...pictures]) wanted.add(used);
    } catch (err) {
      console.error(err);
      complete = false;
    }
  }
  await cache.put(OFFLINE_LIST, await fetchPage(OFFLINE_LIST));
  for (const { url } of await cache.keys()) {
    const { pathname, search } = new URL(url);
    if (!wanted.has(pathname + search)) await cache.delete(url, { ignoreVary: true });
  }
  return complete;
}

let last: Promise<unknown> = Promise.resolve();
/**
 * Gleicht das Gerät mit der Leseliste ab. Ergibt, ob alles gespeichert ist, oder null, wo das Speichern nicht geht.
 * Zwei Abgleiche zugleich kämen sich in die Quere, darum laufen sie nacheinander.
 */
export function syncReadingList(userId?: string): Promise<boolean | null> {
  const next = last.then(async () => {
    if (userId && localStorage.getItem(OWNER) !== userId) {
      await forgetReadingList();
      localStorage.setItem(OWNER, userId);
    }
    return load();
  });
  last = next.catch(() => undefined);
  return next;
}
