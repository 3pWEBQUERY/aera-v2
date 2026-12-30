import { socialTabs } from './social-tabs';

const BASE = 'http://intern.invalid';

/** Lässt nur Pfade der eigenen Seite zu. Alles andere, etwa «//fremd.ch», ergibt null. */
export function safeRedirectPath(value: unknown): string | null {
  if (typeof value !== 'string' || !value.startsWith('/') || value.length > 512) return null;
  let url: URL;
  try {
    url = new URL(value, BASE);
  } catch {
    return null;
  }
  const path = url.pathname + url.search + url.hash;
  // «/.//fremd.ch» wird beim Auflösen zu «//fremd.ch», darum zählt das Ergebnis und nicht die Eingabe.
  if (url.origin !== BASE || path.startsWith('//')) return null;
  return path;
}

/** Weg zurück zu einer Creator-Seite auf der Hauptdomain, egal auf welcher Adresse sie gerade offen ist. */
export function pagePath(handle: string, pathname: string) {
  const root = '/c/' + handle;
  const path = pathname === root || pathname.startsWith(root + '/') ? pathname.slice(root.length) : pathname;
  return root + (path === '/' ? '' : path);
}

/** Für Anmeldung und Kasse nur die öffentliche Ansicht mitnehmen. Einmalparameter bleiben zurück. */
export function creatorReturn(handle: string, url: URL) {
  const root = '/c/' + handle;
  const path = pagePath(handle, url.pathname);
  const params = new URLSearchParams();
  for (const key of ['ansicht', 'sammlung', 'schlagwort', 'suche', 'cursor']) {
    const value = url.searchParams.get(key);
    if (!value || url.searchParams.getAll(key).length !== 1 || value.length > (key === 'cursor' ? 240 : 100))
      continue;
    if (key === 'ansicht' && !socialTabs.some((tab) => tab === value)) continue;
    params.set(key, value);
  }
  const hash = /^#(?:kommentare|kommentar-[a-f0-9-]{36}|stufe-[a-f0-9-]{36})$/.test(url.hash) ? url.hash : '';
  const result = safeRedirectPath(path + (params.size ? '?' + params : '') + hash);
  return result && (result === root || ['/', '?', '#'].some((s) => result.startsWith(root + s)))
    ? result
    : root;
}
