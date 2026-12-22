import type { Metadata } from 'next';
import { Gate } from '@/components/gate';
import { GuardianDecision } from '@/components/guardian-decision';
import { creatorHost } from '@/lib/config';
import { getMessages } from '@/lib/server';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).guardian.pageTitle, robots: { index: false } };
}

export default function Page() {
  return (
    <Gate>
      <GuardianDecision host={creatorHost()} />
    </Gate>
  );
}
