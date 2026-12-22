import type { ReactNode } from 'react';
import { Account } from '@/components/account';
import { getUser, serverApi } from '@/lib/server';
import type { Page as ApiPage, Onboarding, Passkey, Session, Theme } from '@/lib/types';
import './account.css';

/** Das Konto liegt im Layout, damit Eingaben beim Wechsel des Bereichs stehen bleiben. */
export default async function Layout({ children }: { children: ReactNode }) {
  const user = await getUser();
  // Die Seite leitet dann zur Anmeldung, denn nur sie kennt den gewählten Bereich.
  if (!user || user.mfa_required) return children;
  const loadTheme = async () =>
    user.creator_id && (await serverApi<Onboarding>('/onboarding'))?.completed
      ? serverApi<Theme>('/creators/me/theme')
      : null;
  const [passkeys, sessions, theme] = await Promise.all([
    serverApi<ApiPage<Passkey>>('/me/passkeys?limit=100'),
    serverApi<ApiPage<Session>>('/me/sessions?limit=10'),
    loadTheme(),
  ]);
  const empty = { items: [], next_cursor: null };
  return (
    <>
      <Account
        user={user}
        passkeys={(passkeys ?? empty).items}
        sessions={sessions ?? empty}
        theme={theme}
        now={Date.now()}
      />
      {children}
    </>
  );
}
