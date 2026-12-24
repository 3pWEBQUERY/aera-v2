import type { ReactNode } from 'react';
import { Account } from '@/components/account';
import { stripeKey } from '@/lib/config';
import { getUser, serverApi } from '@/lib/server';
import type {
  Page as ApiPage,
  Export,
  DeletionState,
  NotificationSettings,
  Onboarding,
  Passkey,
  PaymentMethod,
  Session,
  Theme,
} from '@/lib/types';
import './account.css';

/** Das Konto liegt im Layout, damit Eingaben beim Wechsel des Bereichs stehen bleiben. */
export default async function Layout({ children }: { children: ReactNode }) {
  const user = await getUser();
  // Die Seite leitet dann zur Anmeldung, denn nur sie kennt den gewählten Bereich.
  if (!user || user.mfa_required) return children;
  const loadTheme = async () =>
    user.creator_id && !user.team && (await serverApi<Onboarding>('/onboarding'))?.completed
      ? serverApi<Theme>('/creators/me/theme')
      : null;
  const [passkeys, sessions, methods, theme, notifications, exports, deletion] = await Promise.all([
    serverApi<ApiPage<Passkey>>('/me/passkeys?limit=100'),
    serverApi<ApiPage<Session>>('/me/sessions?limit=10'),
    serverApi<ApiPage<PaymentMethod>>('/me/payment-methods?limit=100'),
    loadTheme(),
    serverApi<NotificationSettings>('/me/notification-prefs'),
    serverApi<ApiPage<Export>>('/exports?kind=personal_data&limit=1'),
    serverApi<DeletionState>('/me/deletion'),
  ]);
  const empty = { items: [], next_cursor: null };
  return (
    <>
      <Account
        user={user}
        passkeys={(passkeys ?? empty).items}
        sessions={sessions ?? empty}
        methods={(methods ?? empty).items}
        stripeKey={stripeKey()}
        theme={theme}
        notifications={notifications ?? { push_key: null, creators: [], prefs: [] }}
        exports={(exports ?? empty).items}
        deletion={deletion ?? { request: null, blocked_by: null }}
        now={Date.now()}
      />
      {children}
    </>
  );
}
