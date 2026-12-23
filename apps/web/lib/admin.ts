import 'server-only';
import { notFound, redirect } from 'next/navigation';
import type { SearchParams } from './paths';
import { requireUser, serverApi } from './server';
import type { User } from './types';

/**
 * Zugang zum Admin-Bereich. Wer keine Rolle hat, erfährt nicht, dass es ihn gibt. Ohne zweiten Faktor führt der Weg
 * zur Einrichtung; die eigentliche Prüfung macht die API bei jeder Anfrage.
 */
export async function requireStaff(path: string, role?: 'admin'): Promise<User> {
  const user = await requireUser(path);
  if (!user.roles.length || (role && !user.roles.includes(role))) notFound();
  if (!user.mfa_enabled) redirect('/admin/zugang');
  if (!user.mfa_verified) redirect(`/anmelden/bestaetigen?weiter=${encodeURIComponent(path)}`);
  return user;
}

export async function loadAdmin<T>(path: string, query: Record<string, string | undefined> = {}): Promise<T> {
  const given = Object.entries(query).filter((entry): entry is [string, string] => Boolean(entry[1]));
  return (await serverApi<T>(`/admin${path}?${new URLSearchParams(given)}`)) ?? redirect('/anmelden');
}

export const readCursor = async (params: SearchParams) => {
  const { cursor } = await params;
  return typeof cursor === 'string' ? cursor : undefined;
};
