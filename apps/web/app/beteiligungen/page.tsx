import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { FanShell } from '@/components/fan-shell';
import { Invitee } from '@/components/splits';
import { getMessages, requireUser, serverApi } from '@/lib/server';
import type { MySplits } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).splits.title };
}

/** Wohin eine Einladung zum geteilten Umsatz führt. Wer schon eine Seite hat, antwortet im Studio (P-1, P-3). */
export default async function Page() {
  const user = await requireUser('/beteiligungen');
  if (user.creator_id && !user.team) redirect('/studio/kooperationen');
  const [t, mine] = await Promise.all([getMessages(), serverApi<MySplits>('/me/splits')]);
  if (!mine) redirect('/anmelden');
  return (
    <FanShell view="account" user={user} title={t.splits.title}>
      <Invitee mine={mine} user={user} />
    </FanShell>
  );
}
