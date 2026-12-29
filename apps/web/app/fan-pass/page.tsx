import type { FanPass } from '@aera/core/ecosystem';
import { FanShell } from '@/components/fan-shell';
import { PersonalPass } from '@/components/ecosystem/pass';
import { passCopy } from '@/messages/fan-pass';
import { getLocale, requireUser, serverApi } from '@/lib/server';
import { notFound } from 'next/navigation';

export const metadata = { title: 'Fan-Pass' };
export default async function Page() {
  const user = await requireUser('/fan-pass');
  const [initial, locale] = await Promise.all([serverApi<FanPass>('/me/fan-pass'), getLocale()]);
  if (!initial) notFound();
  return (
    <FanShell view="pass" user={user}>
      <PersonalPass
        copy={passCopy(locale)}
        initial={initial}
        name={user.display_name}
        timeZone={user.time_zone}
      />
    </FanShell>
  );
}
