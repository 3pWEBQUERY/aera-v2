import { preferredLocale } from '@aera/core/translation';
import 'server-only';
import { cookies, headers } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { cache } from 'react';
import { loadMessages, type Locale } from '@/messages';
import { readApi } from './api-read';
import { API_URL, LOCALE_HEADER } from './config';
import type { ColorMode, User } from './types';

/** Nur innerhalb desselben Renderdurchlaufs teilen. Mit einem AbortSignal entfällt die Fetch-Deduplizierung. */
const request = cache(async (path: string, viewer: 'session' | 'public', optional: boolean) => {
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
              .filter((x) => !x.startsWith('ovateo-brief=') && !x.startsWith('ovateo-plan='))
              .join('; ')
          : value;
  }
  return readApi(`${API_URL}/v1${path}`, forwarded, optional);
});

/** Anfrage vom Server an die API im Namen des Besuchers. Ohne Anmeldung ergibt sie null. */
export async function serverApi<T>(
  path: string,
  missing: 'notFound' | 'null' = 'notFound',
  viewer: 'session' | 'public' = 'session',
): Promise<T | null> {
  const response = await request(path, viewer, false);
  if (response.status === 401 || (response.status === 404 && missing === 'null')) return null;
  if (response.status === 404) notFound();
  if (!('data' in response)) throw new Error(`API antwortet auf ${path} mit ${response.status}`);
  return response.data as T;
}

/** Nur für ergänzende Anzeigen. Berechtigungen und editierbare Daten immer mit serverApi laden. */
export async function optionalApi<T>(path: string): Promise<T | null> {
  const result = await request(path, 'session', true).catch(() => null);
  return (result?.data as T | undefined) ?? null;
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
