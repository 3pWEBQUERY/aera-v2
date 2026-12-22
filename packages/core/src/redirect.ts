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
