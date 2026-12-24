import 'server-only';
import { cookies, headers } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { cache } from 'react';
import { messages, type Locale } from '@/messages';
import { API_URL, LOCALE_HEADER } from './config';
import type { ColorMode, User } from './types';

/** Anfrage vom Server an die API im Namen des Besuchers. Ohne Anmeldung ergibt sie null. */
export async function serverApi<T>(path: string): Promise<T | null> {
  const incoming = await headers();
  const forwarded: Record<string, string> = {};
  for (const name of ['cookie', 'user-agent', 'x-forwarded-for']) {
    const value = incoming.get(name);
    if (value) forwarded[name] = value;
  }
  const response = await fetch(`${API_URL}/v1${path}`, { headers: forwarded, cache: 'no-store' });
  if (response.status === 401) return null;
  if (response.status === 404) notFound();
  if (!response.ok) throw new Error(`API antwortet auf ${path} mit ${response.status}`);
  return (await response.json()) as T;
}

export const getUser = cache(() => serverApi<User>('/me'));

/** Farben, die das Konto gewählt hat. Ohne Anmeldung, oder wenn die API nicht antwortet, gilt das Gerät. */
export const getColorMode = cache(async (): Promise<ColorMode> => {
  if (!(await cookies()).has('session')) return 'auto';
  return (await getUser().catch(() => null))?.color_mode ?? 'auto';
});

/** Angemeldetes Konto; führt sonst zur Anmeldung oder zum zweiten Faktor und danach zurück. */
export async function requireUser(path: string): Promise<User> {
  const user = await getUser();
  const next = `?weiter=${encodeURIComponent(path)}`;
  if (!user) redirect(`/anmelden${next}`);
  if (user.mfa_required) redirect(`/anmelden/bestaetigen${next}`);
  return user;
}

export async function getLocale(): Promise<Locale> {
  const chosen = (await headers()).get(LOCALE_HEADER) ?? (await cookies()).get('locale')?.value;
  if (chosen === 'de' || chosen === 'en') return chosen;
  for (const part of ((await headers()).get('accept-language') ?? '').split(',')) {
    const language = part.trim().slice(0, 2).toLowerCase();
    if (language === 'de' || language === 'en') return language;
  }
  return 'de';
}
export const getMessages = async () => messages[await getLocale()];
