import type { FanPass } from '@aera/core/ecosystem';
import { FanShell } from '@/components/fan-shell';
import { PersonalPass } from '@/components/ecosystem/pass';
import { requireUser, serverApi } from '@/lib/server';
import { notFound } from 'next/navigation';

export const metadata = { title: 'Fan-Pass' };
export default async function Page() {
  const user = await requireUser('/fan-pass');
  const initial = await serverApi<FanPass>('/me/fan-pass');
  if (!initial) notFound();
  return (
    <FanShell view="pass" user={user}>
      <PersonalPass initial={initial} name={user.display_name} timeZone={user.time_zone} />
    </FanShell>
  );
}
