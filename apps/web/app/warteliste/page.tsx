import type { Metadata } from 'next';
import { Gate } from '@/components/gate';
import { WaitlistAnswer } from '@/components/waitlist-answer';
import { webOrigin } from '@/lib/config';
import { getMessages } from '@/lib/server';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).waitlist.pageTitle, robots: { index: false } };
}

export default function Page() {
  return (
    <Gate>
      <WaitlistAnswer origin={webOrigin()} />
    </Gate>
  );
}
