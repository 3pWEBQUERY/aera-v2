import type { ReactNode } from 'react';
import { FanShell } from '@/components/fan-shell';
import { Inbox } from '@/components/inbox/inbox';
import { loadTalks } from '@/lib/inbox-server';
import { getUser } from '@/lib/server';

/** Postfach eines Fans. */
export default async function Layout({ children }: { children: ReactNode }) {
  const user = await getUser();
  if (!user || user.mfa_required) return children;
  return (
    <FanShell view="inbox" user={user}>
      <Inbox side="fan" initial={await loadTalks('fan')} zone={user.time_zone}>
        {children}
      </Inbox>
    </FanShell>
  );
}
