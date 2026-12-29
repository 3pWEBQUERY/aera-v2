import { preferredLocale } from '@aera/core/translation';
import 'server-only';
import { cookies, headers } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { cache } from 'react';
import { loadMessages, type Locale } from '@/messages';
import { API_URL, LOCALE_HEADER } from './config';
import type { ColorMode, User } from './types';

/** So lange darf die API fehlen, etwa beim Ausrollen, bevor die Seite einen Fehler zeigt. */
const PATIENCE_MS = 15_000;
const PAUSE_MS = 500;

/** Fragt nochmals, solange die API nicht erreichbar ist. Nur zum Lesen: Eine Anfrage kann doppelt ankommen. */
async function patientFetch(url: string, init: RequestInit) {
  const deadline = Date.now() + PATIENCE_MS;
  for (let again = false; ; again = true) {
    const late = Date.now() > deadline;
    try {
      // React merkt sich gleiche Anfragen je Seite, auch gescheiterte. Mit einem Signal fragt es wirklich nochmals.
      const response = await fetch(url, again ? { ...init, signal: new AbortController().signal } : init);
      if (late || ![502, 503, 504].includes(response.status)) return response;
    } catch (err) {
      if (late) throw err;
    }
    await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
  }
}

/** Anfrage vom Server an die API im Namen des Besuchers. Ohne Anmeldung ergibt sie null. */
export async function serverApi<T>(
  path: string,
  missing: 'notFound' | 'null' = 'notFound',
  viewer: 'session' | 'public' = 'session',
): Promise<T | null> {
  const incoming = await headers();
  const forwarded: Record<string, string> = {};
  for (const name of ['cookie', 'user-agent', 'x-forwarded-for', 'accept-language']) {
    if (viewer === 'public' && name === 'cookie') continue;
    const value = incoming.get(name);
    if (value)
      forwarded[name] =
        name === 'cookie'
          ? value
              .split(/;\s*/)
              .filter((x) => !x.startsWith('ovateo-brief='))
              .join('; ')
          : value;
  }
  const response = await patientFetch(`${API_URL}/v1${path}`, { headers: forwarded, cache: 'no-store' });
  if (response.status === 401 || (response.status === 404 && missing === 'null')) return null;
  if (response.status === 404) notFound();
  if (!response.ok) throw new Error(`API antwortet auf ${path} mit ${response.status}`);
  return (await response.json()) as T;
}

export const marketActivity = cache(() =>
  serverApi<import('@aera/core/market').MarketActivity>('/me/partnerships/activity', 'null'),
);
export const getUser = cache(() => serverApi<User>('/me'));

/** Farben, die das Konto gewählt hat. Ohne Anmeldung, oder wenn die API nicht antwortet, gilt das Gerät. */
export const getColorMode = cache(async (): Promise<ColorMode> => {
  if (!(await cookies()).has('session')) return 'auto';
  return (await getUser().catch(() => null))?.color_mode ?? 'auto';
});

/** Angemeldetes Konto; führt sonst zur Anmeldung oder zum zweiten Faktor und danach zurück. */
export async function requireUser(path: string): Promise<User> {
  const user = await getUser();
  const language = /^\/(?:kooperationen|studio\/erweiterungen|anfragen\/neu\/)/.test(path)
    ? (await headers()).get(LOCALE_HEADER)
    : null;
  const target = language ? path + (path.includes('?') ? '&' : '?') + 'sprache=' + language : path;
  const next = `?weiter=${encodeURIComponent(target)}` + (language ? '&sprache=' + language : '');
  if (!user) redirect(`/anmelden${next}`);
  if (user.mfa_required) redirect(`/anmelden/bestaetigen${next}`);
  return user;
}

export const getLocale = cache(async (): Promise<Locale> => {
  const incoming = await headers();
  const choice = incoming.get(LOCALE_HEADER) ?? (await cookies()).get('locale')?.value;
  return preferredLocale(choice, incoming.get('accept-language'));
});
export const getMessages = async () => loadMessages(await getLocale());
