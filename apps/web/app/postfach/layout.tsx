import Link from 'next/link';
import type { ReactNode } from 'react';
import { Brand } from '@/components/brand';
import { Inbox } from '@/components/inbox/inbox';
import { loadTalks } from '@/lib/inbox-server';
import { getMessages, getUser } from '@/lib/server';

/** Postfach eines Fans. */
export default async function Layout({ children }: { children: ReactNode }) {
  const user = await getUser();
  if (!user || user.mfa_required) return children;
  const [talks, t] = await Promise.all([loadTalks('fan'), getMessages()]);
  return (
    <>
      <header className="mast">
        <Brand />
        <Link className="btn small" href="/konto">
          {t.studio.account}
        </Link>
      </header>
      <main id="inhalt" className="fan-inbox">
        <h1>{t.inbox.title}</h1>
        <Inbox side="fan" initial={talks} zone={user.time_zone}>
          {children}
        </Inbox>
      </main>
    </>
  );
}
